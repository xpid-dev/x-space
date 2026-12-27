/**
 * Boundary guard — flag shell actions that bypass project tooling.
 *
 * Generic mechanism for Node/Bun/TS/JS projects, configured by the `boundary`
 * policy section (docs/HARNESS-POLICY.md). Three bypass classes are flagged:
 *
 * 1. Out-of-band source mutations: snapshots files matching `sourceGlobs`
 *    before `bash` execution (`tool_call`) and diffs after (`tool_result`) to
 *    catch created or modified files (from shell redirection, `node -e`,
 *    `python3 -c`, `sed`, etc.) with zero false positives on read commands
 *    (`grep ... 2>/dev/null`, `ls`, `git diff > /tmp/...`) or pure file
 *    deletions (`rm`, since edit/write tools cannot delete files).
 *    Configured formatter/codegen/git-restore commands are exempted.
 * 2. Raw toolchain runs: command segments matching `bypassPatterns` when that
 *    segment is not invoking `checkCommand`.
 * 3. Exit-code-masking pipes: piping `checkCommand` or `verifyCommand` through
 *    another command (e.g. `| head`, `| tail`, `| grep`) without `pipefail`.
 *
 * Flagging appends a warning to the tool result and writes to `logPath`.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getNumber, getSection, getString, getStringArray, loadPolicy } from "./lib/policy.ts";
import { clipLine, snapshotMatchingFiles, toRelativePosix } from "./lib/verification.ts";

const DEFAULT_MAX_FLAGS = 5;
const DEFAULT_MAX_VERIFY_WITHOUT_COMMIT = 3;
const MAX_LOGGED_COMMAND_CHARS = 300;
const FALLBACK_CALL_KEY = "__default__";

const DEFAULT_ALLOW_MUTATING_PATTERNS: RegExp[] = [
	/\b(?:biome\s+check\s+--write|prettier\s+--write|npm\s+run\s+format|pnpm\s+(?:run\s+)?format|bun\s+run\s+format|svelte-kit\s+sync)\b/,
	/\bgit\s+(?:checkout|restore|reset|stash|revert|apply|cherry-pick|merge|rebase)\b/,
];

const PIPEFAIL_RE = /\bset\b[^\n;]*\bpipefail\b/;

interface BoundaryConfig {
	sourceGlobs: string[] | undefined;
	checkCommand: string | undefined;
	verifyCommand: string | undefined;
	maskedPipeCommands: string[];
	bypassPatterns: { pattern: RegExp; source: string }[];
	allowMutatingPatterns: RegExp[];
	maxVerifyWithoutCommit: number;
	maxFlags: number;
	logPath: string;
}

function readHeadSha(cwd: string): string | undefined {
	try {
		const out = execFileSync("git", ["rev-parse", "HEAD"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		return out || undefined;
	} catch {
		return undefined;
	}
}

function splitCommandSegments(command: string): string[] {
	return command
		.split(/&&|\|\||[;\n]+/)
		.map((s) => s.trim())
		.filter((s) => s !== "");
}

function splitPipelineStages(segment: string): string[] {
	const stages: string[] = [];
	let current = "";
	for (let i = 0; i < segment.length; i += 1) {
		const ch = segment[i];
		if (ch === "|" && segment[i - 1] !== "|" && segment[i + 1] !== "|") {
			stages.push(current.trim());
			current = "";
		} else {
			current += ch;
		}
	}
	if (current.trim() !== "") stages.push(current.trim());
	return stages.filter((s) => s !== "");
}

function diffSnapshots(before: Map<string, string>, after: Map<string, string>): string[] {
	const changed: string[] = [];
	for (const [path, sig] of after) {
		if (before.get(path) !== sig) changed.push(path);
	}
	return changed.sort();
}

export default function (pi: ExtensionAPI) {
	let cached: BoundaryConfig | undefined;
	let disabledReason: string | undefined;
	const pendingBash = new Map<
		string,
		{ before: Map<string, string>; touchedByEditTools: Set<string> }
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
			} catch {
				// Invalid regex disables that entry only.
			}
		}

		const customAllowRaw = getStringArray(section, "allowMutatingPatterns");
		const allowMutatingPatterns: RegExp[] = [];
		if (customAllowRaw) {
			for (const source of customAllowRaw) {
				try {
					allowMutatingPatterns.push(new RegExp(source));
				} catch {
					// Ignore invalid entry.
				}
			}
		} else {
			allowMutatingPatterns.push(...DEFAULT_ALLOW_MUTATING_PATTERNS);
		}

		cached = {
			sourceGlobs: getStringArray(section, "sourceGlobs"),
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
		for (const segment of splitCommandSegments(command)) {
			for (const stage of splitPipelineStages(segment)) {
				if (config.checkCommand && stage.includes(config.checkCommand)) continue;
				for (const { pattern, source } of config.bypassPatterns) {
					if (pattern.test(stage)) return source;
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
		if (PIPEFAIL_RE.test(command)) return undefined;
		for (const segment of splitCommandSegments(command)) {
			const stages = splitPipelineStages(segment);
			if (stages.length < 2) continue;
			for (let i = 0; i < stages.length - 1; i += 1) {
				for (const cmd of watched) {
					if (stages[i].includes(cmd)) return cmd;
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
		} catch {
			// Logging is best-effort.
		}
	}

	pi.on("session_start", async (_event, ctx: ExtensionContext) => {
		pendingBash.clear();
		activeEdits.clear();
		verifyCountSinceCommit = 0;
		lastHeadSha = readHeadSha(ctx.cwd);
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
				activeEdits.set(key, rel);
				for (const pending of pendingBash.values()) {
					pending.touchedByEditTools.add(rel);
				}
			}
			return undefined;
		}
		if (event.toolName !== "bash") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config?.sourceGlobs || config.sourceGlobs.length === 0) return undefined;
		pendingBash.set(key, {
			before: snapshotMatchingFiles(ctx.cwd, config.sourceGlobs),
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

		if (pending && config.sourceGlobs && config.sourceGlobs.length > 0) {
			const after = snapshotMatchingFiles(ctx.cwd, config.sourceGlobs);
			const mutated = diffSnapshots(pending.before, after).filter(
				(p) => !pending.touchedByEditTools.has(p),
			);
			if (mutated.length > 0 && !isAllowedMutation(command, config)) {
				flags.push(
					`[harness boundary] this shell command mutated source file(s) directly ` +
						`(${mutated.slice(0, 5).join(", ")}${mutated.length > 5 ? ", …" : ""}). ` +
						`Edit source files with the edit/write tools so the harness can verify the change.`,
				);
			}
		}

		const bypass = findRawBypass(command, config);
		if (bypass !== undefined) {
			const blessed = config.checkCommand
				? `Run the project's configured check (\`${config.checkCommand}\`) instead of the raw toolchain.`
				: "This bypasses the project's configured check.";
			flags.push(`[harness boundary] raw toolchain run detected (\`${bypass}\`). ${blessed}`);
		}

		const maskedCmd = findMaskedPipe(command, config);
		if (maskedCmd !== undefined) {
			flags.push(
				`[harness boundary] \`${maskedCmd}\` was piped without \`set -o pipefail\`, ` +
					`which masks its exit code. Run \`${maskedCmd}\` bare so failures stay visible.`,
			);
		}

		const verifyCmd = config.verifyCommand;
		if (verifyCmd && config.maxVerifyWithoutCommit > 0) {
			const invokesVerify = splitCommandSegments(command).some((segment) =>
				splitPipelineStages(segment).some((stage) => stage.includes(verifyCmd)),
			);
			if (invokesVerify) {
				const headSha = readHeadSha(ctx.cwd);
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
		const shown = flags.slice(0, config.maxFlags);
		const content = [
			...event.content,
			{ type: "text" as const, text: `\n${shown.join("\n")}` },
		];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}
