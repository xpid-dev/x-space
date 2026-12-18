/**
 * Deterministic-test enforcement — in-run feedback when the test suite picks
 * up timing-based waits.
 *
 * Generic mechanism, configured by the project's `tests` policy section
 * (docs/HARNESS-POLICY.md). After every edit/write of a file inside the
 * policy's test globs, the harness runs the project's declared determinism
 * check command itself and appends only newly reported violations to the tool
 * result. The rule is "deterministic or it does not count": which patterns
 * are forbidden and which synchronization primitive to use instead is project
 * configuration; this file holds no project knowledge.
 *
 * The checker itself (scripts/check-test-determinism.py) is also runnable as
 * a shell gate, so the same mechanism enforces at completion when the project
 * lists it among its `completion.gates`. With no policy file (or no
 * `tests.command`) the in-run feedback stays disabled.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getNumber, getString, getStringArray, getSection, loadPolicy } from "./lib/policy.ts";
import {
	clipLine,
	createCoalescedScheduler,
	diffOutputLines,
	matchesAnyGlob,
	normalizeOutputLines,
	runCommand,
	toRelativePosix,
	writeCheckLog,
	type CoalescedScheduler,
} from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 60;
const DEFAULT_DEBOUNCE_MS = 1000;
const DEFAULT_MAX_VIOLATIONS = 20;
const MAX_LINE_CHARS = 240;

interface TestsConfig {
	command: string;
	include: string[] | undefined;
	timeoutSeconds: number;
	maxViolations: number;
	debounceMs: number;
	logPath: string;
}

interface Verdict {
	kind: "disabled" | "baseline" | "diff" | "timeout" | "error";
	text: string;
}

export default function (pi: ExtensionAPI) {
	let cached: TestsConfig | undefined;
	let disabledReason: string | undefined;
	let baseline: string[] | undefined;
	let scheduler: CoalescedScheduler<Verdict> | undefined;

	function getConfig(cwd: string): TestsConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "tests");
		const command = getString(section, "command");
		if (!command) {
			disabledReason = `no tests.command in ${path}`;
			return undefined;
		}
		cached = {
			command,
			include: getStringArray(section, "include"),
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			maxViolations: getNumber(section, "maxViolations", DEFAULT_MAX_VIOLATIONS),
			debounceMs: getNumber(section, "debounceMs", DEFAULT_DEBOUNCE_MS),
			logPath: getString(section, "logPath") ?? ".harness/test-determinism.log",
		};
		return cached;
	}

	async function runAndDiff(ctx: ExtensionContext): Promise<Verdict> {
		const config = getConfig(ctx.cwd);
		if (!config) return { kind: "disabled", text: "" };
		const run = await runCommand(
			pi,
			ctx.cwd,
			config.command,
			config.timeoutSeconds,
			ctx.signal,
		);
		writeCheckLog(ctx.cwd, config.logPath, run);
		if (run.error) {
			return {
				kind: "error",
				text: `[harness determinism] check could not run: ${run.error}`,
			};
		}
		if (run.timedOut) {
			return {
				kind: "timeout",
				text: `[harness determinism] check timed out after ${config.timeoutSeconds}s; no verdict this round.`,
			};
		}
		const current = normalizeOutputLines(run.output);
		const seconds = (run.durationMs / 1000).toFixed(1);
		if (baseline === undefined) {
			baseline = current;
			return {
				kind: "baseline",
				text:
					`[harness determinism] baseline established (exit ${run.exitCode}, ` +
					`${current.length} violation line(s), ${seconds}s). Later test edits report ` +
					`only newly introduced violations. Full output: ${config.logPath}`,
			};
		}
		const { added, removed } = diffOutputLines(baseline, current);
		baseline = current;
		if (added.length === 0) {
			return {
				kind: "diff",
				text:
					`[harness determinism] no new violations (exit ${run.exitCode}, ${seconds}s)` +
					`${removed.length > 0 ? `; ${removed.length} resolved` : ""}.`,
			};
		}
		const shown = added.slice(0, config.maxViolations);
		const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
		if (added.length > shown.length) {
			lines.push(`  … ${added.length - shown.length} more line(s) in ${config.logPath}`);
		}
		return {
			kind: "diff",
			text:
				[
					`[harness determinism] ${added.length} new violation(s) (exit ${run.exitCode}, ` +
						`${seconds}s)${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
					...lines,
					`Fix these before continuing — timing-based waits do not count. Full output: ${config.logPath}`,
				].join("\n"),
		};
	}

	async function safeRunAndDiff(ctx: ExtensionContext): Promise<Verdict> {
		try {
			return await runAndDiff(ctx);
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			return { kind: "error", text: `[harness determinism] check runner failed: ${detail}` };
		}
	}

	function getScheduler(config: TestsConfig): CoalescedScheduler<Verdict> {
		if (!scheduler) scheduler = createCoalescedScheduler<Verdict>(config.debounceMs);
		return scheduler;
	}

	pi.on("session_start", async (_event, ctx) => {
		baseline = undefined;
		scheduler?.cancel();
		scheduler = undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return;
		getScheduler(config).enqueue(() => safeRunAndDiff(ctx));
	});

	pi.on("session_shutdown", async () => {
		scheduler?.cancel();
		scheduler = undefined;
	});

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName !== "edit" && event.toolName !== "write") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const rawPath = event.input.path;
		if (typeof rawPath !== "string" || rawPath === "") return undefined;
		if (config.include && config.include.length > 0) {
			const relativePath = toRelativePosix(rawPath, ctx.cwd);
			if (!matchesAnyGlob(relativePath, config.include)) return undefined;
		}
		const verdict = await getScheduler(config).schedule(() => safeRunAndDiff(ctx));
		if (verdict.kind === "disabled" || verdict.text === "") return undefined;
		const content = [...event.content, { type: "text" as const, text: `\n${verdict.text}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}