import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SessionBoundaryDraft } from "@earendil-works/pi-coding-agent";

export interface SettleEnforcementResult {
	entries: SessionBoundaryDraft[];
	continue: boolean;
}

export interface SettleEnforcement {
	readonly mechanism: string;
	reset(): void;
	continuationsUsed(): number;
	check(
		cwd: string,
		violations: string[],
		extra?: string[],
	): SettleEnforcementResult | undefined;
}

export interface SettleEnforcementOptions {
	mechanism: string;
	customType?: string;
	maxContinuations: number;
	flagPath: string;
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
		} catch {}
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
				content: "",
				display: false,
			};
			const entries: SessionBoundaryDraft[] = [note];

			if (used < options.maxContinuations) {
				used += 1;
				note.content = [
					`[${options.mechanism}] this milestone cannot be declared complete yet:`,
					...violations.map((violation) => `- ${violation}`),
					"",
					...options.remedy,
					`Continuation ${used} of ${options.maxContinuations} — after the limit the harness stops and flags the run.`,
					...(extra ?? []),
				].join("\n");
				return { entries, continue: true };
			}

			writeFlag(cwd, violations);
			note.content = [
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
