import { appendFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getNumber, getSection, getString, getStringArray, loadPolicy } from "./lib/policy.ts";
import {
	appendToolResultText,
	clipLine,
	DEFAULT_IGNORE_DIRS,
	diffSnapshots,
	maskShellQuotedStrings,
	matchesAnyGlob,
	readGitHeadSha,
	splitShellPipelineStages,
	splitShellSegments,
	toRelativePosix,
	walkWorkspaceFiles,
} from "./lib/verification.ts";

const DEFAULT_MAX_FLAGS = 5;
const DEFAULT_MAX_VERIFY_WITHOUT_COMMIT = 3;
const MAX_LOGGED_COMMAND_CHARS = 300;
const FALLBACK_CALL_KEY = "__default__";
const READONLY_IGNORE_DIRS = new Set([...DEFAULT_IGNORE_DIRS].filter((dir) => dir !== ".harness"));

const DEFAULT_ALLOW_MUTATING_PATTERNS: RegExp[] = [
	/\b(?:biome\s+(?:check|format|lint)\s+--write|prettier\s+--write|npm\s+run\s+format|pnpm\s+(?:run\s+)?format|bun\s+run\s+format)\b/,
	/\bgit\s+(?:checkout|restore|reset|stash|revert|apply|cherry-pick|merge|rebase)\b/,
];

const PIPEFAIL_RE = /\bset\b[^\n;]*\bpipefail\b/;

interface BoundaryConfig {
	sourceGlobs: string[] | undefined;
	readOnlyPaths: string[];
	checkCommand: string | undefined;
	verifyCommand: string | undefined;
	maskedPipeCommands: string[];
	bypassPatterns: { pattern: RegExp; source: string }[];
	allowMutatingPatterns: RegExp[];
	maxVerifyWithoutCommit: number;
	maxFlags: number;
	logPath: string;
}

function snapshotBoundaryTargets(
	root: string,
	sourceGlobs: string[],
	readOnlyPaths: string[],
): { source: Map<string, string>; readOnly: Map<string, string> } {
	const source = new Map<string, string>();
	const readOnly = new Map<string, string>();
	const hasSource = sourceGlobs.length > 0;
	const hasReadOnly = readOnlyPaths.length > 0;
	if (!hasSource && !hasReadOnly) return { source, readOnly };

	const ignoreDirs = hasReadOnly ? READONLY_IGNORE_DIRS : DEFAULT_IGNORE_DIRS;
	for (const rel of walkWorkspaceFiles(root, { ignoreDirs, sort: false })) {
		const isHarnessPath = rel === ".harness" || rel.startsWith(".harness/");
		const matchSource = hasSource && !isHarnessPath && matchesAnyGlob(rel, sourceGlobs);
		const matchReadOnly = hasReadOnly && matchesAnyGlob(rel, readOnlyPaths);
		if (!matchSource && !matchReadOnly) continue;
		try {
			const st = statSync(join(root, rel));
			const sig = `${st.mtimeMs}:${st.size}`;
			if (matchSource) source.set(rel, sig);
			if (matchReadOnly) readOnly.set(rel, sig);
		} catch {}
	}
	return { source, readOnly };
}

function diffReadOnlySnapshots(before: Map<string, string>, after: Map<string, string>): string[] {
	const changed = new Set<string>(diffSnapshots(before, after));
	for (const path of before.keys()) {
		if (!after.has(path)) changed.add(path);
	}
	return [...changed].sort();
}

export default function (pi: ExtensionAPI) {
	let cached: BoundaryConfig | undefined;
	let disabledReason: string | undefined;
	const pendingBash = new Map<
		string,
		{
			before: Map<string, string>;
			readOnlyBefore: Map<string, string>;
			touchedByEditTools: Set<string>;
		}
	>();
	const activeEdits = new Map<string, string>();
	let verifyCountSinceCommit = 0;
	let lastHeadSha: string | undefined;

	function getConfig(cwd: string): BoundaryConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "boundary");
		if (!section) {
			disabledReason = `no boundary section in ${path}`;
			return undefined;
		}
		const bypassPatterns: { pattern: RegExp; source: string }[] = [];
		for (const source of getStringArray(section, "bypassPatterns") ?? []) {
			try {
				bypassPatterns.push({ pattern: new RegExp(source), source });
			} catch {}
		}

		const customAllowRaw = getStringArray(section, "allowMutatingPatterns");
		const allowMutatingPatterns: RegExp[] = [];
		if (customAllowRaw) {
			for (const source of customAllowRaw) {
				try {
					allowMutatingPatterns.push(new RegExp(source));
				} catch {}
			}
		} else {
			allowMutatingPatterns.push(...DEFAULT_ALLOW_MUTATING_PATTERNS);
		}

		cached = {
			sourceGlobs: getStringArray(section, "sourceGlobs"),
			readOnlyPaths: getStringArray(section, "readOnlyPaths") ?? [],
			checkCommand: getString(section, "checkCommand"),
			verifyCommand: getString(section, "verifyCommand"),
			maskedPipeCommands: getStringArray(section, "maskedPipeCommands") ?? [],
			bypassPatterns,
			allowMutatingPatterns,
			maxVerifyWithoutCommit: Math.max(
				0,
				Math.floor(getNumber(section, "maxVerifyWithoutCommit", DEFAULT_MAX_VERIFY_WITHOUT_COMMIT)),
			),
			maxFlags: getNumber(section, "maxFlags", DEFAULT_MAX_FLAGS),
			logPath: getString(section, "logPath") ?? ".harness/boundary.log",
		};
		return cached;
	}

	function isAllowedMutation(command: string, config: BoundaryConfig): boolean {
		return config.allowMutatingPatterns.some((re) => re.test(command));
	}

	function findRawBypass(command: string, config: BoundaryConfig): string | undefined {
		if (config.bypassPatterns.length === 0) return undefined;
		for (const segment of splitShellSegments(command)) {
			for (const stage of splitShellPipelineStages(segment)) {
				const masked = maskShellQuotedStrings(stage);
				if (config.checkCommand && masked.includes(config.checkCommand)) continue;
				for (const { pattern, source } of config.bypassPatterns) {
					if (pattern.test(masked)) return source;
				}
			}
		}
		return undefined;
	}

	function findMaskedPipe(command: string, config: BoundaryConfig): string | undefined {
		const watched = [
			...new Set(
				[config.checkCommand, config.verifyCommand, ...config.maskedPipeCommands].filter(
					(cmd): cmd is string => typeof cmd === "string" && cmd !== "",
				),
			),
		].sort((a, b) => b.length - a.length);
		if (watched.length === 0) return undefined;
		if (PIPEFAIL_RE.test(maskShellQuotedStrings(command))) return undefined;
		for (const segment of splitShellSegments(command)) {
			const stages = splitShellPipelineStages(segment);
			if (stages.length < 2) continue;
			for (let i = 0; i < stages.length - 1; i += 1) {
				const masked = maskShellQuotedStrings(stages[i]);
				for (const cmd of watched) {
					if (masked.includes(cmd)) return cmd;
				}
			}
		}
		return undefined;
	}

	function appendFlagLog(cwd: string, config: BoundaryConfig, lines: string[]): void {
		try {
			const full = join(cwd, config.logPath);
			mkdirSync(dirname(full), { recursive: true });
			const entry =
				`# ${new Date().toISOString()}\n` +
				lines.map((line) => `# ${clipLine(line, MAX_LOGGED_COMMAND_CHARS)}`).join("\n") +
				"\n\n";
			appendFileSync(full, entry, "utf8");
		} catch {}
	}

	pi.on("session_start", async (_event, ctx: ExtensionContext) => {
		pendingBash.clear();
		activeEdits.clear();
		verifyCountSinceCommit = 0;
		lastHeadSha = readGitHeadSha(ctx.cwd);
	});

	pi.on("session_shutdown", async () => {
		pendingBash.clear();
		activeEdits.clear();
	});

	pi.on("tool_call", async (event, ctx: ExtensionContext) => {
		const key =
			typeof event.toolCallId === "string" && event.toolCallId !== ""
				? event.toolCallId
				: FALLBACK_CALL_KEY;
		if (event.toolName === "edit" || event.toolName === "write") {
			const rawPath = event.input.path;
			if (typeof rawPath === "string" && rawPath.trim() !== "") {
				const rel = toRelativePosix(rawPath, ctx.cwd);
				const config = getConfig(ctx.cwd);
				if (
					!process.env.HARNESS_ROLE &&
					config &&
					config.readOnlyPaths.length > 0 &&
					matchesAnyGlob(rel, config.readOnlyPaths)
				) {
					return {
						block: true,
						reason:
							`[harness boundary] \`${rel}\` is protected as read-only by policy (boundary.readOnlyPaths). ` +
							`Do not edit or overwrite harness-owned state; fix the underlying code and tests instead.`,
					};
				}
				activeEdits.set(key, rel);
				for (const pending of pendingBash.values()) {
					pending.touchedByEditTools.add(rel);
				}
			}
			return undefined;
		}
		if (event.toolName !== "bash") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;

		const command = typeof event.input.command === "string" ? event.input.command : "";
		if (command !== "") {
			const bypass = findRawBypass(command, config);
			if (bypass !== undefined) {
				const blessed = config.checkCommand
					? `Run the project's configured check (\`${config.checkCommand}\`) instead of the raw toolchain.`
					: "This bypasses the project's configured check.";
				const reason = `[harness boundary] raw toolchain run detected (\`${bypass}\`). ${blessed}`;
				appendFlagLog(ctx.cwd, config, [command, reason]);
				return { block: true, reason };
			}

			const maskedCmd = findMaskedPipe(command, config);
			if (maskedCmd !== undefined) {
				const reason =
					`[harness boundary] \`${maskedCmd}\` was piped without \`set -o pipefail\`, ` +
					`which masks its exit code. Run \`${maskedCmd}\` bare (or prefix \`set -o pipefail; \`) so failures stay visible.`;
				appendFlagLog(ctx.cwd, config, [command, reason]);
				return { block: true, reason };
			}
		}

		const hasSource = Boolean(config.sourceGlobs && config.sourceGlobs.length > 0);
		const hasReadOnly = config.readOnlyPaths.length > 0;
		if (!hasSource && !hasReadOnly) return undefined;
		const { source, readOnly } = snapshotBoundaryTargets(
			ctx.cwd,
			config.sourceGlobs ?? [],
			config.readOnlyPaths,
		);
		pendingBash.set(key, {
			before: source,
			readOnlyBefore: readOnly,
			touchedByEditTools: new Set(activeEdits.values()),
		});
		return undefined;
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		const key =
			typeof event.toolCallId === "string" && event.toolCallId !== ""
				? event.toolCallId
				: FALLBACK_CALL_KEY;
		if (event.toolName === "edit" || event.toolName === "write") {
			const relFromActive = activeEdits.get(key);
			const rawPath = event.input?.path;
			const rel =
				relFromActive ??
				(typeof rawPath === "string" && rawPath.trim() !== ""
					? toRelativePosix(rawPath, ctx.cwd)
					: undefined);
			if (rel !== undefined) {
				for (const pending of pendingBash.values()) {
					pending.touchedByEditTools.add(rel);
				}
			}
			activeEdits.delete(key);
			return undefined;
		}
		if (event.toolName !== "bash") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const pending = pendingBash.get(key);
		pendingBash.delete(key);

		const command = event.input.command;
		if (typeof command !== "string" || command === "") return undefined;

		const flags: string[] = [];

		if (pending && ((config.sourceGlobs && config.sourceGlobs.length > 0) || config.readOnlyPaths.length > 0)) {
			const checkSource =
				Boolean(config.sourceGlobs && config.sourceGlobs.length > 0) &&
				!isAllowedMutation(command, config);
			const after = snapshotBoundaryTargets(
				ctx.cwd,
				checkSource ? (config.sourceGlobs ?? []) : [],
				config.readOnlyPaths,
			);
			if (config.readOnlyPaths.length > 0) {
				const readOnlyMutated = diffReadOnlySnapshots(pending.readOnlyBefore, after.readOnly);
				if (readOnlyMutated.length > 0) {
					flags.push(
						`[harness boundary] this shell command modified or deleted read-only policy path(s) ` +
							`(${readOnlyMutated.slice(0, 5).join(", ")}${readOnlyMutated.length > 5 ? ", …" : ""}). ` +
							`Restore harness-owned state and fix the underlying code/tests instead.`,
					);
				}
			}
			if (checkSource) {
				const mutated = diffSnapshots(pending.before, after.source).filter(
					(p) => !pending.touchedByEditTools.has(p),
				);
				if (mutated.length > 0) {
					flags.push(
						`[harness boundary] this shell command mutated source file(s) directly ` +
							`(${mutated.slice(0, 5).join(", ")}${mutated.length > 5 ? ", …" : ""}). ` +
							`Edit source files with the edit/write tools so the harness can verify the change.`,
					);
				}
			}
		}

		const verifyCmd = config.verifyCommand;
		if (verifyCmd && config.maxVerifyWithoutCommit > 0) {
			const invokesVerify = splitShellSegments(command).some((segment) =>
				splitShellPipelineStages(segment).some((stage) =>
					maskShellQuotedStrings(stage).includes(verifyCmd),
				),
			);
			if (invokesVerify) {
				const headSha = readGitHeadSha(ctx.cwd);
				if (headSha !== lastHeadSha) {
					verifyCountSinceCommit = 0;
					lastHeadSha = headSha;
				}
				verifyCountSinceCommit += 1;
				if (verifyCountSinceCommit >= config.maxVerifyWithoutCommit) {
					flags.push(
						`[harness boundary] \`${verifyCmd}\` has been run ` +
							`${verifyCountSinceCommit} times without a commit. Iterate with targeted ` +
							`tests or fast verification and reserve full verification for one final pass before committing.`,
					);
				}
			}
		}

		if (flags.length === 0) return undefined;

		appendFlagLog(ctx.cwd, config, [command, ...flags]);
		return appendToolResultText(event, flags.slice(0, config.maxFlags).join("\n"));
	});
}
