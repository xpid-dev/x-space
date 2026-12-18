/**
 * Boundary guard — flag agent actions that bypass the project's own tooling.
 *
 * Generic mechanism, configured by the project's `boundary` policy section
 * (docs/HARNESS-POLICY.md). Two bypass classes are flagged on the agent's
 * shell commands:
 *
 * - source writes: a command that both carries a write indicator (redirection,
 *   tee, sed -i, cp, mv, touch, rm) and touches a path inside the policy's
 *   source globs. Source edits belong to the edit/write tools so the harness
 *   can verify them; a shell write into the source tree skips that loop.
 * - raw toolchain runs: a command matching one of the policy's bypass
 *   patterns (the project's raw compiler/linter invocations) when the
 *   project's configured check command is not what is being run.
 *
 * Flagging is a warning appended to the tool result plus a line in the
 * policy's boundary log — the guard makes the bypass visible, it does not
 * block (the plan's word is "flag"). Both the protected paths and the
 * bypass patterns are project configuration; this file holds no project
 * knowledge. With no policy file (or no `boundary` section) the mechanism
 * stays disabled.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getNumber, getString, getStringArray, getSection, loadPolicy } from "./lib/policy.ts";
import { clipLine, matchesAnyGlob, toRelativePosix } from "./lib/verification.ts";

const DEFAULT_MAX_FLAGS = 5;
const MAX_LINE_CHARS = 240;
const MAX_LOGGED_COMMAND_CHARS = 300;

/**
 * Shell write indicators. A command must carry one of these AND touch a path
 * inside the source globs to be flagged, so reads (`grep x src/a.ts`) are
 * never flagged and the glob filter makes false positives outside the
 * protected tree impossible.
 */
const WRITE_INDICATORS: RegExp[] = [
	/>{1,2}/, // > >> 2> &> redirection
	/\btee\b/,
	/\bsed\b[^|;&]*\s(?:-[a-zA-Z]+\s+)*-i\b/, // sed -i / --in-place
	/\bcp\b/,
	/\bmv\b/,
	/\btouch\b/,
	/\brm\b/,
];

interface BoundaryConfig {
	sourceGlobs: string[] | undefined;
	checkCommand: string | undefined;
	bypassPatterns: { pattern: RegExp; source: string }[];
	maxFlags: number;
	logPath: string;
}

export default function (pi: ExtensionAPI) {
	let cached: BoundaryConfig | undefined;
	let disabledReason: string | undefined;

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
				// An invalid pattern disables bypass detection for that entry
				// only; write detection keeps working.
			}
		}
		cached = {
			sourceGlobs: getStringArray(section, "sourceGlobs"),
			checkCommand: getString(section, "checkCommand"),
			bypassPatterns,
			maxFlags: getNumber(section, "maxFlags", DEFAULT_MAX_FLAGS),
			logPath: getString(section, "logPath") ?? ".harness/boundary.log",
		};
		return cached;
	}

	/** Path-like tokens of a command, quotes and redirection arrows stripped. */
	function commandTokens(command: string): string[] {
		const normalized = command.replace(/>/g, " ").replace(/["']/g, " ");
		return normalized
			.split(/[\s;|&]+/)
			.map((token) => token.trim())
			.filter((token) => token !== "");
	}

	/** Source-tree paths a command touches (glob-filtered). */
	function sourceTouches(command: string, config: BoundaryConfig, cwd: string): string[] {
		if (!config.sourceGlobs || config.sourceGlobs.length === 0) return [];
		const hits = new Set<string>();
		for (const token of commandTokens(command)) {
			const relativePath = toRelativePosix(token, cwd);
			if (matchesAnyGlob(relativePath, config.sourceGlobs)) hits.add(relativePath);
		}
		return [...hits];
	}

	function hasWriteIndicator(command: string): boolean {
		return WRITE_INDICATORS.some((indicator) => indicator.test(command));
	}

	function bypassHit(command: string, config: BoundaryConfig): string | undefined {
		// Running the project's configured check is the blessed path, not a bypass.
		if (config.checkCommand && command.includes(config.checkCommand)) return undefined;
		for (const { pattern, source } of config.bypassPatterns) {
			if (pattern.test(command)) return source;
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
			// Logging is best-effort; the tool-result flag is the enforcement.
		}
	}

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const command = event.input.command;
		if (typeof command !== "string" || command === "") return undefined;

		const flags: string[] = [];

		const touched = sourceTouches(command, config, ctx.cwd);
		if (touched.length > 0 && hasWriteIndicator(command)) {
			flags.push(
				`[harness boundary] this shell command writes into the protected source tree ` +
					`(${touched.slice(0, 5).join(", ")}${touched.length > 5 ? ", …" : ""}). ` +
					`Edit source files with the edit/write tools so the harness can verify the change.`,
			);
		}

		const bypass = bypassHit(command, config);
		if (bypass !== undefined) {
			const blessed = config.checkCommand
				? `Run the project's configured check (\`${config.checkCommand}\`) instead of the raw toolchain.`
				: "This bypasses the project's configured check.";
			flags.push(`[harness boundary] raw toolchain run detected (\`${bypass}\`). ${blessed}`);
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