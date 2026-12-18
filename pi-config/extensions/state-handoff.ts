/**
 * State handoff — every session leaves the next one its state, and every
 * session starts by reading it.
 *
 * Generic mechanism, configured by the project's `handoff` policy section
 * (docs/HARNESS-POLICY.md). The mechanism is "require write on exit, require
 * read on entry":
 *
 * - Read on entry: on the first run of a session, the harness injects the
 *   artifact's content into the conversation as a persistent message. The
 *   model does not have to remember to read it — the harness delivers it.
 * - Write on exit: at the settle boundary (agent_before_settle), a missing,
 *   empty, or stale artifact is a completion violation; the agent is sent
 *   back to write it, with a bounded continuation budget and an operator
 *   flag once exhausted (shared flow in lib/settle.ts).
 *
 * The artifact's path, size cap, and budget are project configuration; this
 * file holds no project knowledge. With no policy file (or no `handoff.path`)
 * the mechanism stays disabled.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	BeforeAgentStartEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { getNumber, getString, getSection, loadPolicy } from "./lib/policy.ts";
import { createSettleEnforcement } from "./lib/settle.ts";

const DEFAULT_MAX_CHARS = 8000;
const DEFAULT_MAX_CONTINUATIONS = 2;
/**
 * Filesystem timestamp granularity varies (up to 2s on coarse filesystems),
 * so an artifact written just after session start can carry an mtime slightly
 * below it. Freshness therefore allows this tolerance; a pre-session artifact
 * from a previous session is still far outside the window.
 */
const STALENESS_TOLERANCE_MS = 2000;

interface HandoffConfig {
	path: string;
	maxChars: number;
	maxContinuations: number;
	flagPath: string;
}

export default function (pi: ExtensionAPI) {
	let cached: HandoffConfig | undefined;
	let disabledReason: string | undefined;
	let enforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	/** When the current session started; the artifact must be newer. */
	let sessionStartedAt = 0;
	/** Read-on-entry happens once per session, on the first run. */
	let injectedThisSession = false;

	function getConfig(cwd: string): HandoffConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "handoff");
		const artifactPath = getString(section, "path");
		if (!artifactPath) {
			disabledReason = `no handoff.path in ${path}`;
			return undefined;
		}
		cached = {
			path: artifactPath,
			maxChars: getNumber(section, "maxChars", DEFAULT_MAX_CHARS),
			maxContinuations: getNumber(section, "maxContinuations", DEFAULT_MAX_CONTINUATIONS),
			flagPath: getString(section, "flagPath") ?? ".harness/handoff-flagged.json",
		};
		return cached;
	}

	function getEnforcement(config: HandoffConfig) {
		if (!enforcement) {
			enforcement = createSettleEnforcement({
				mechanism: "state handoff",
				customType: "state-handoff",
				maxContinuations: config.maxContinuations,
				flagPath: config.flagPath,
				remedy: ["Write the handoff artifact, then finish."],
			});
		}
		return enforcement;
	}

	/** Read the artifact; returns undefined when missing. */
	function readArtifact(cwd: string, config: HandoffConfig): string | undefined {
		try {
			return readFileSync(join(cwd, config.path), "utf8");
		} catch {
			return undefined;
		}
	}

	pi.on("session_start", async (_event, ctx) => {
		sessionStartedAt = Date.now();
		injectedThisSession = false;
		const config = getConfig(ctx.cwd);
		if (config) getEnforcement(config).reset();
	});

	pi.on("before_agent_start", async (_event: BeforeAgentStartEvent, ctx: ExtensionContext) => {
		if (injectedThisSession) return undefined;
		injectedThisSession = true;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;
		const content = readArtifact(ctx.cwd, config);
		if (content === undefined || content.trim() === "") return undefined;
		const clipped =
			content.length > config.maxChars
				? `${content.slice(0, config.maxChars)}\n… [clipped at ${config.maxChars} characters]`
				: content;
		return {
			message: {
				customType: "harness-handoff",
				content:
					`[harness handoff] State artifact from the previous session (workspace path: ` +
					`${config.path}), delivered on entry. Update it with what this session changes ` +
					`before finishing:\n\n${clipped}`,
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

		const violations: string[] = [];
		const fullPath = join(ctx.cwd, config.path);
		if (!existsSync(fullPath)) {
			violations.push(
				`handoff artifact is missing: ${config.path} — write the state the next session needs`,
			);
		} else {
			const content = readArtifact(ctx.cwd, config);
			if (content === undefined) {
				violations.push(`handoff artifact could not be read: ${config.path}`);
			} else if (content.trim() === "") {
				violations.push(`handoff artifact is empty: ${config.path} — record the state the next session needs`);
			} else {
				try {
					const mtime = statSync(fullPath).mtimeMs;
					if (mtime < sessionStartedAt - STALENESS_TOLERANCE_MS) {
						violations.push(
							`handoff artifact is stale: ${config.path} was last written before this ` +
								`session started — update it with what this session changed`,
						);
					}
				} catch {
					// Stat failed between exists and read: treat the read result as the verdict.
				}
			}
		}

		const result = getEnforcement(config).check(ctx.cwd, violations);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}