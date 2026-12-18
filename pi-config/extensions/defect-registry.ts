/**
 * Defect registry — corrections become permanent checks.
 *
 * Generic mechanism, configured by the project's `defects` policy section
 * (docs/HARNESS-POLICY.md). The project records every defect worth encoding
 * in a registry file: an id, a short summary, and the check command that
 * catches it (a regression/property test, a lint rule invocation, anything).
 * The harness supplies the workflow, never the test content:
 *
 * - Read on entry: on the first run of a session, the registry's entries are
 *   injected into the conversation — the known defect classes and their
 *   permanent checks — together with the instruction to encode any defect
 *   fixed during the session the same way.
 * - Enforced at completion: every registry check runs at the settle boundary;
 *   a red check is a completion violation, so an encoded defect check can
 *   never silently rot. All entries run (the agent sees every red check at
 *   once, not one per continuation).
 *
 * With no policy file, no `defects.registry`, or a malformed registry the
 * mechanism stays disabled — it never guesses entries.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	BeforeAgentStartEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { getNumber, getString, getSection, loadPolicy } from "./lib/policy.ts";
import { createSettleEnforcement } from "./lib/settle.ts";
import { clipTail, runCommand } from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 300;
const DEFAULT_MAX_CONTINUATIONS = 2;
const DEFAULT_MAX_INJECT_ENTRIES = 10;
const MAX_TAIL_LINES = 20;
const MAX_LINE_CHARS = 200;

interface DefectEntry {
	id: string;
	summary: string | undefined;
	check: string;
	found: string | undefined;
}

interface DefectsConfig {
	registryPath: string;
	timeoutSeconds: number;
	maxContinuations: number;
	maxInjectEntries: number;
	flagPath: string;
}

export default function (pi: ExtensionAPI) {
	let cached: DefectsConfig | undefined;
	let disabledReason: string | undefined;
	let enforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	let injectedThisSession = false;

	function getConfig(cwd: string): DefectsConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "defects");
		const registryPath = getString(section, "registry");
		if (!registryPath) {
			disabledReason = `no defects.registry in ${path}`;
			return undefined;
		}
		cached = {
			registryPath,
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			maxContinuations: getNumber(section, "maxContinuations", DEFAULT_MAX_CONTINUATIONS),
			maxInjectEntries: getNumber(section, "maxInjectEntries", DEFAULT_MAX_INJECT_ENTRIES),
			flagPath: getString(section, "flagPath") ?? ".harness/defects-flagged.json",
		};
		return cached;
	}

	function getEnforcement(config: DefectsConfig) {
		if (!enforcement) {
			enforcement = createSettleEnforcement({
				mechanism: "defect registry",
				customType: "defect-registry",
				maxContinuations: config.maxContinuations,
				flagPath: config.flagPath,
				remedy: ["Make the red defect check(s) pass, then finish."],
			});
		}
		return enforcement;
	}

	/**
	 * Parse the registry file. Returns undefined when the file is missing;
	 * sets `disabledReason` and returns undefined when the file is malformed
	 * (a malformed registry must not half-enforce).
	 */
	function loadRegistry(cwd: string, config: DefectsConfig): DefectEntry[] | undefined {
		const fullPath = join(cwd, config.registryPath);
		if (!existsSync(fullPath)) return undefined;
		let parsed: unknown;
		try {
			parsed = JSON.parse(readFileSync(fullPath, "utf8"));
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			disabledReason = `defect registry ${config.registryPath} is not valid JSON: ${detail}`;
			return undefined;
		}
		if (!Array.isArray(parsed)) {
			disabledReason = `defect registry ${config.registryPath} must be a JSON array of entries`;
			return undefined;
		}
		const entries: DefectEntry[] = [];
		for (const raw of parsed) {
			if (raw === null || typeof raw !== "object") {
				disabledReason = `defect registry ${config.registryPath}: entries must be objects`;
				return undefined;
			}
			const record = raw as Record<string, unknown>;
			const id = typeof record.id === "string" ? record.id : "";
			const check = typeof record.check === "string" ? record.check : "";
			if (!id || !check) {
				disabledReason = `defect registry ${config.registryPath}: every entry needs an id and a check command`;
				return undefined;
			}
			entries.push({
				id,
				summary: typeof record.summary === "string" ? record.summary : undefined,
				check,
				found: typeof record.found === "string" ? record.found : undefined,
			});
		}
		return entries;
	}

	pi.on("session_start", async (_event, ctx) => {
		injectedThisSession = false;
		const config = getConfig(ctx.cwd);
		if (config) getEnforcement(config).reset();
	});

	pi.on("before_agent_start", async (_event: BeforeAgentStartEvent, ctx: ExtensionContext) => {
		if (injectedThisSession) return undefined;
		injectedThisSession = true;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const entries = loadRegistry(ctx.cwd, config);
		if (!entries || entries.length === 0) return undefined;

		const shown = entries.slice(0, config.maxInjectEntries);
		const lines = shown.map((entry) => {
			const summary = entry.summary ? ` — ${entry.summary}` : "";
			return `- ${entry.id}${summary}\n  permanent check: \`${entry.check}\``;
		});
		if (entries.length > shown.length) {
			lines.push(`- … ${entries.length - shown.length} more in ${config.registryPath}`);
		}
		return {
			message: {
				customType: "harness-defects",
				content:
					`[harness defect registry] ${entries.length} defect(s) are encoded for this ` +
					`project; each has a permanent check that runs at every completion. Do not ` +
					`reintroduce these defect classes:\n\n${lines.join("\n")}\n\n` +
					`If you fix a defect during this session, encode it the same way: add an ` +
					`entry to ${config.registryPath} (id, summary, the check command that catches ` +
					`it) so the regression check becomes permanent.`,
				display: true,
			},
		};
	});

	pi.on("agent_before_settle", async (event: AgentBeforeSettleEvent, ctx: ExtensionContext) => {
		// Only a completed run is a completion claim; errored/aborted runs are
		// hard exits and must not burn continuations.
		if (event.outcome !== "completed") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const entries = loadRegistry(ctx.cwd, config);
		if (!entries || entries.length === 0) return undefined;

		const violations: string[] = [];
		for (const entry of entries) {
			const run = await runCommand(pi, ctx.cwd, entry.check, config.timeoutSeconds, ctx.signal);
			if (run.error) {
				violations.push(`defect check \`${entry.id}\` could not run: ${run.error}`);
			} else if (run.timedOut) {
				violations.push(`defect check \`${entry.id}\` timed out after ${config.timeoutSeconds}s`);
			} else if (run.exitCode !== 0) {
				violations.push(
					`defect check \`${entry.id}\` is red (exit ${run.exitCode}) — the permanent ` +
						`check for a known defect is failing:\n${clipTail(run.output, MAX_TAIL_LINES, MAX_LINE_CHARS)}`,
				);
			}
		}

		const result = getEnforcement(config).check(ctx.cwd, violations);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}