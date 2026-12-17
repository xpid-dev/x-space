/**
 * Completion enforcement — the agent cannot declare a milestone done while
 * the project's gates are red, the working tree is dirty, or required
 * evidence is missing.
 *
 * Generic mechanism, configured by the project's `completion` policy section
 * (docs/HARNESS-POLICY.md). At the settle boundary (agent_before_settle —
 * the moment the agent declares itself finished) the harness runs the
 * project's configured gate commands itself, checks the working tree and the
 * declared evidence files, and on any violation sends the agent back to work
 * with the reason. Continuations are bounded: after the limit the harness
 * stops, writes a flag file for the operator/telemetry, and records why in
 * the session.
 *
 * "Gates" and "done" are project configuration; this file holds no project
 * knowledge. With no policy file (or no `completion.gates`) the mechanism
 * stays disabled.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	ExtensionAPI,
	ExtensionContext,
	SessionBoundaryDraft,
} from "@earendil-works/pi-coding-agent";
import { getBoolean, getNumber, getString, getStringArray, getSection, loadPolicy } from "./lib/policy.ts";
import { clipLine, runCommand } from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 900;
const DEFAULT_MAX_CONTINUATIONS = 2;
const MAX_TAIL_LINES = 40;
const MAX_LINE_CHARS = 200;
const MAX_DIRTY_PATHS = 20;

interface CompletionConfig {
	gates: string[];
	timeoutSeconds: number;
	requireCleanTree: boolean;
	evidence: string[] | undefined;
	maxContinuations: number;
	logPath: string;
	flagPath: string;
}

export default function (pi: ExtensionAPI) {
	let cached: CompletionConfig | undefined;
	let disabledReason: string | undefined;
	let continuationsUsed = 0;

	function getConfig(cwd: string): CompletionConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "completion");
		const gates = getStringArray(section, "gates");
		if (!gates) {
			disabledReason = `no completion.gates in ${path}`;
			return undefined;
		}
		cached = {
			gates,
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			requireCleanTree: getBoolean(section, "requireCleanTree", true),
			evidence: getStringArray(section, "evidence"),
			maxContinuations: getNumber(section, "maxContinuations", DEFAULT_MAX_CONTINUATIONS),
			logPath: getString(section, "logPath") ?? ".harness/completion-gates.log",
			flagPath: getString(section, "flagPath") ?? ".harness/completion-flagged.json",
		};
		return cached;
	}

	function tail(output: string): string {
		const lines = output.split("\n").filter((line) => line.trim() !== "");
		const shown = lines.slice(-MAX_TAIL_LINES);
		const clipped = shown.map((line) => clipLine(line.trim(), MAX_LINE_CHARS));
		if (lines.length > shown.length) {
			clipped.unshift(`… ${lines.length - shown.length} earlier line(s) omitted`);
		}
		return clipped.join("\n");
	}

	/** Runs the configured checks; returns one violation string per failure. */
	async function collectViolations(
		ctx: ExtensionContext,
		config: CompletionConfig,
	): Promise<{ violations: string[]; gateLog: string }> {
		const violations: string[] = [];
		const logParts: string[] = [];

		for (const gate of config.gates) {
			const run = await runCommand(pi, ctx.cwd, gate, config.timeoutSeconds, ctx.signal);
			logParts.push(
				`# ${gate} @ ${new Date().toISOString()}\n` +
					`# exit=${run.exitCode} duration=${(run.durationMs / 1000).toFixed(1)}s` +
					`${run.timedOut ? " TIMED-OUT" : ""}${run.error ? ` error=${run.error}` : ""}\n\n` +
					`${run.output}\n`,
			);
			if (run.error) {
				violations.push(`gate \`${gate}\` could not run: ${run.error}`);
				break;
			}
			if (run.timedOut) {
				violations.push(`gate \`${gate}\` timed out after ${config.timeoutSeconds}s`);
				break;
			}
			if (run.exitCode !== 0) {
				violations.push(
					`gate \`${gate}\` failed (exit ${run.exitCode}):\n${tail(run.output)}`,
				);
				break; // stop at the first failure, like the project's own verify pipeline
			}
		}

		if (violations.length === 0 && config.requireCleanTree) {
			try {
				const status = await pi.exec("git", ["status", "--porcelain"], {
					cwd: ctx.cwd,
					signal: ctx.signal,
				});
				if (status.code === 0) {
					const paths = status.stdout.split("\n").map((l) => l.trim()).filter((l) => l !== "");
					if (paths.length > 0) {
						const shown = paths.slice(0, MAX_DIRTY_PATHS).join(", ");
						violations.push(
							`working tree is dirty (${paths.length} path(s)): ${shown}` +
								`${paths.length > MAX_DIRTY_PATHS ? ", …" : ""} — commit the milestone work`,
						);
					}
				}
			} catch {
				// Not a git repository (or git unavailable): the tree check does not apply.
			}
		}

		if (violations.length === 0 && config.evidence) {
			for (const relativePath of config.evidence) {
				if (!existsSync(join(ctx.cwd, relativePath))) {
					violations.push(`required evidence is missing: ${relativePath}`);
				}
			}
		}

		// Best-effort gate log (never fatal).
		let gateLog = config.logPath;
		try {
			const full = join(ctx.cwd, config.logPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(full, logParts.join("\n"), "utf8");
		} catch {
			gateLog = `${config.logPath} (logging failed)`;
		}
		return { violations, gateLog };
	}

	function writeFlag(cwd: string, config: CompletionConfig, violations: string[]): void {
		try {
			const full = join(cwd, config.flagPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(
				full,
				`${JSON.stringify(
					{
						flaggedAt: new Date().toISOString(),
						continuationsUsed,
						maxContinuations: config.maxContinuations,
						violations,
					},
					null,
					2,
				)}\n`,
				"utf8",
			);
		} catch {
			// Flagging is best-effort; the session note still records the stop.
		}
	}

	pi.on("session_start", async () => {
		continuationsUsed = 0;
	});

	pi.on("agent_before_settle", async (event: AgentBeforeSettleEvent, ctx: ExtensionContext) => {
		// Only a completed run is a completion claim; errored/aborted runs are
		// hard exits and must not burn gate time or continuations.
		if (event.outcome !== "completed") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;

		const { violations, gateLog } = await collectViolations(ctx, config);
		if (violations.length === 0) return undefined;

		const note: SessionBoundaryDraft = {
			type: "custom_message",
			customType: "completion-guard",
			content: "", // filled below
			display: false,
		};

		if (continuationsUsed < config.maxContinuations) {
			continuationsUsed += 1;
			note.content =
				[
					"[completion guard] this milestone cannot be declared complete yet:",
					...violations.map((violation) => `- ${violation}`),
					"",
					"Fix the issues above, re-verify, and commit before finishing.",
					`Continuation ${continuationsUsed} of ${config.maxContinuations} — after the limit the harness stops and flags the run.`,
					`Gate output: ${gateLog}`,
				].join("\n");
			return { entries: [...event.entries, note], continue: true };
		}

		// Budget exhausted: stop, flag for the operator/telemetry, and record
		// why in the session. No further continuation is requested.
		writeFlag(ctx.cwd, config, violations);
		note.content =
			[
				"[completion guard] stopping with unresolved completion violations after " +
					`${continuationsUsed} continuation(s) (limit ${config.maxContinuations}):`,
				...violations.map((violation) => `- ${violation}`),
				"",
				`The run is flagged in ${config.flagPath} for the operator.`,
			].join("\n");
		return { entries: [...event.entries, note] };
	});
}