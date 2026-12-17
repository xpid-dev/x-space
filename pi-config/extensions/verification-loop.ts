/**
 * Verification loop — harness-owned check feedback after every edit/write.
 *
 * Generic mechanism, configured by the project's `verification` policy
 * section (docs/HARNESS-POLICY.md). After each edit/write of a watched file
 * the harness runs the project's configured check command itself, diffs the
 * output against the previous run, and appends only the newly introduced
 * lines to the tool result. The agent never has to remember to run the check,
 * cannot mask its exit code (the harness runs the command, not the model),
 * and does not re-discover the same failures in bulk.
 *
 * The check command, watch globs, and output limits are project
 * configuration; this file holds no project knowledge. With no policy file
 * (or no `verification.command`) the mechanism stays disabled.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getNumber, getString, getStringArray, getSection, loadPolicy } from "./lib/policy.ts";
import {
	clipLine,
	diffOutputLines,
	matchesAnyGlob,
	normalizeOutputLines,
	runCommand,
	toRelativePosix,
	writeCheckLog,
} from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 300;
const DEFAULT_DEBOUNCE_MS = 1500;
const DEFAULT_MAX_NEW = 20;
const MAX_LINE_CHARS = 240;

interface VerificationConfig {
	command: string;
	timeoutSeconds: number;
	watch: string[] | undefined;
	maxNew: number;
	debounceMs: number;
	logPath: string;
}

interface Verdict {
	kind: "disabled" | "baseline" | "diff" | "timeout" | "error";
	/** Text appended to the tool result; empty means "say nothing". */
	text: string;
}

export default function (pi: ExtensionAPI) {
	let cached: VerificationConfig | undefined;
	let disabledReason: string | undefined;
	let baseline: string[] | undefined;
	/** Serializes check runs so parallel tool batches never overlap. */
	let queue: Promise<unknown> = Promise.resolve();
	let pending:
		| { promise: Promise<Verdict>; resolve: (verdict: Verdict) => void; timer: ReturnType<typeof setTimeout> }
		| undefined;

	function getConfig(cwd: string): VerificationConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "verification");
		const command = getString(section, "command");
		if (!command) {
			disabledReason = `no verification.command in ${path}`;
			return undefined;
		}
		cached = {
			command,
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			watch: getStringArray(section, "watch"),
			maxNew: getNumber(section, "maxNewErrors", DEFAULT_MAX_NEW),
			debounceMs: getNumber(section, "debounceMs", DEFAULT_DEBOUNCE_MS),
			logPath: getString(section, "logPath") ?? ".harness/verification.log",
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
				text: `[harness verification] \`${config.command}\` could not run: ${run.error}`,
			};
		}
		if (run.timedOut) {
			return {
				kind: "timeout",
				text: `[harness verification] \`${config.command}\` timed out after ${config.timeoutSeconds}s; no verdict this round.`,
			};
		}
		const current = normalizeOutputLines(run.output);
		const seconds = (run.durationMs / 1000).toFixed(1);
		if (baseline === undefined) {
			baseline = current;
			return {
				kind: "baseline",
				text:
					`[harness verification] baseline established for \`${config.command}\` ` +
					`(exit ${run.exitCode}, ${current.length} output line(s), ${seconds}s). ` +
					`Later edits report only newly introduced lines. Full output: ${config.logPath}`,
			};
		}
		const { added, removed } = diffOutputLines(baseline, current);
		baseline = current;
		if (added.length === 0) {
			return {
				kind: "diff",
				text:
					`[harness verification] \`${config.command}\`: no new output lines since the ` +
					`last check (exit ${run.exitCode}, ${seconds}s)` +
					`${removed.length > 0 ? `; ${removed.length} line(s) resolved` : ""}.`,
			};
		}
		const shown = added.slice(0, config.maxNew);
		const lines = shown.map((line) => `  ${clipLine(line, MAX_LINE_CHARS)}`);
		if (added.length > shown.length) {
			lines.push(`  … ${added.length - shown.length} more line(s) in ${config.logPath}`);
		}
		return {
			kind: "diff",
			text:
				[
					`[harness verification] \`${config.command}\`: ${added.length} new output ` +
						`line(s) since the last check (exit ${run.exitCode}, ${seconds}s)` +
						`${removed.length > 0 ? `, ${removed.length} resolved` : ""}:`,
					...lines,
					`Full output: ${config.logPath}`,
				].join("\n"),
		};
	}

	/**
	 * runAndDiff never rejects: a runner bug must not poison the serialized
	 * queue or strand a waiting tool-result handler.
	 */
	async function safeRunAndDiff(ctx: ExtensionContext): Promise<Verdict> {
		try {
			return await runAndDiff(ctx);
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			return { kind: "error", text: `[harness verification] check runner failed: ${detail}` };
		}
	}

	/**
	 * Coalesce a burst of edits into one check run: the first edit schedules,
	 * siblings within the debounce window join the same verdict.
	 */
	function scheduleVerdict(ctx: ExtensionContext): Promise<Verdict> {
		if (pending) return pending.promise;
		let resolve!: (verdict: Verdict) => void;
		const promise = new Promise<Verdict>((resolver) => {
			resolve = resolver;
		});
		const config = getConfig(ctx.cwd);
		const debounceMs = config?.debounceMs ?? DEFAULT_DEBOUNCE_MS;
		const timer = setTimeout(() => {
			const batch = pending;
			pending = undefined;
			if (!batch) return;
			queue = queue.then(async () => {
				batch.resolve(await safeRunAndDiff(ctx));
			});
		}, debounceMs);
		pending = { promise, resolve, timer };
		return promise;
	}

	pi.on("session_start", async (_event, ctx) => {
		// Reset per-session state and warm the baseline in the background so
		// the first edit of the session usually gets a true diff instead of a
		// baseline-establishing run.
		baseline = undefined;
		if (pending) clearTimeout(pending.timer);
		pending = undefined;
		if (!getConfig(ctx.cwd)) return;
		queue = queue.then(() => safeRunAndDiff(ctx));
	});

	pi.on("session_shutdown", async () => {
		if (pending) clearTimeout(pending.timer);
		pending = undefined;
	});

	pi.on("tool_result", async (event, ctx) => {
		if (event.toolName !== "edit" && event.toolName !== "write") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const rawPath = event.input.path;
		if (typeof rawPath !== "string" || rawPath === "") return undefined;
		if (config.watch && config.watch.length > 0) {
			const relativePath = toRelativePosix(rawPath, ctx.cwd);
			if (!matchesAnyGlob(relativePath, config.watch)) return undefined;
		}
		const verdict = await scheduleVerdict(ctx);
		if (verdict.kind === "disabled" || verdict.text === "") return undefined;
		const content = [...event.content, { type: "text" as const, text: `\n${verdict.text}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});
}