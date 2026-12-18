/**
 * Settle-boundary enforcement — the shared violation → continuation → flag
 * flow used by completion-time mechanisms (docs/HARNESS-POLICY.md).
 *
 * At the settle boundary (agent_before_settle) a mechanism collects
 * violations of its own checks and hands them here. This lib turns them into
 * a session note and a bounded continuation request; when the continuation
 * budget is exhausted it writes an operator flag and stops requesting
 * continuations. Which checks run, and what "done" means, is never decided
 * here — that is policy and mechanism configuration.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SessionBoundaryDraft } from "@earendil-works/pi-coding-agent";

export interface SettleEnforcementResult {
	entries: SessionBoundaryDraft[];
	continue: boolean;
}

export interface SettleEnforcement {
	/** Mechanism label used in session notes. */
	readonly mechanism: string;
	/** Reset the continuation budget (new session). */
	reset(): void;
	/** Continuations used so far this session. */
	continuationsUsed(): number;
	/**
	 * Returns undefined when there are no violations. Otherwise, while budget
	 * remains: a note entry and `continue: true`. Once exhausted: an operator
	 * flag is written at `flagPath` (workspace-relative), a final note entry
	 * is returned, and no continuation is requested.
	 */
	check(
		cwd: string,
		violations: string[],
		/** Extra context lines appended to the continuation note (e.g. a log path). */
		extra?: string[],
	): SettleEnforcementResult | undefined;
}

export interface SettleEnforcementOptions {
	/** Label used in session notes, e.g. "completion guard". */
	mechanism: string;
	/** Session-entry customType identifying the mechanism (default "harness-settle"). */
	customType?: string;
	/** How many times the agent may be sent back before the run is flagged. */
	maxContinuations: number;
	/** Workspace-relative path of the operator flag written when exhausted. */
	flagPath: string;
	/** Action lines appended to the continuation note (mechanism guidance). */
	remedy: string[];
}

export function createSettleEnforcement(options: SettleEnforcementOptions): SettleEnforcement {
	let used = 0;

	function writeFlag(cwd: string, violations: string[]): void {
		try {
			const full = join(cwd, options.flagPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(
				full,
				`${JSON.stringify(
					{
						flaggedAt: new Date().toISOString(),
						mechanism: options.mechanism,
						continuationsUsed: used,
						maxContinuations: options.maxContinuations,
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

	return {
		mechanism: options.mechanism,
		reset() {
			used = 0;
		},
		continuationsUsed() {
			return used;
		},
		check(cwd, violations, extra) {
			if (violations.length === 0) return undefined;

			const note: SessionBoundaryDraft = {
				type: "custom_message",
				customType: options.customType ?? "harness-settle",
				content: "", // filled below
				display: false,
			};
			const entries: SessionBoundaryDraft[] = [note];

			if (used < options.maxContinuations) {
				used += 1;
				note.content =
					[
						`[${options.mechanism}] this milestone cannot be declared complete yet:`,
						...violations.map((violation) => `- ${violation}`),
						"",
						...options.remedy,
						`Continuation ${used} of ${options.maxContinuations} — after the limit the harness stops and flags the run.`,
						...(extra ?? []),
					].join("\n");
				return { entries, continue: true };
			}

			// Budget exhausted: stop, flag for the operator/telemetry, and record
			// why in the session. No further continuation is requested.
			writeFlag(cwd, violations);
			note.content =
				[
					`[${options.mechanism}] stopping with unresolved completion violations after ` +
						`${used} continuation(s) (limit ${options.maxContinuations}):`,
					...violations.map((violation) => `- ${violation}`),
					"",
					`The run is flagged in ${options.flagPath} for the operator.`,
				].join("\n");
			return { entries, continue: false };
		},
	};
}