/**
 * Milestone settle coordinator — unified completion, handoff, defect ratchet,
 * and blocking-metric enforcement at `agent_before_settle`.
 *
 * Replaces four uncoordinated settle hooks with one ordered pipeline and one
 * shared continuation budget:
 *   Entry (`before_agent_start`):
 *     - Injects prior handoff content (or Session 1 creation requirement) and
 *       any encoded defect-registry checks once per session.
 *   Settle (`agent_before_settle`, `outcome === "completed"` only):
 *     - Phase 0: best-effort cleanup of configured orphan process patterns.
 *     - Phase 1 (instant local invariants): handoff freshness (content hash +
 *       mtime) & non-emptiness, plus clean git working tree. Fails fast before
 *       running expensive gates.
 *     - Phase 2 (defect ratchet): verifies baseline defect entries were not
 *       removed/weakened/corrupted and runs non-duplicate defect checks.
 *     - Phase 3 (heavy gates): runs `completion.gates` in order (stop at first
 *       failure), verifies `completion.evidence` files, and runs blocking
 *       `garden.metrics`.
 *     - Phase 4: single shared bounded-continuation & flag verdict.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type {
	AgentBeforeSettleEvent,
	BeforeAgentStartEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	getBoolean,
	getNumber,
	getSection,
	getString,
	getStringArray,
	loadPolicy,
} from "./lib/policy.ts";
import { createSettleEnforcement } from "./lib/settle.ts";
import { clipTail, runCommand } from "./lib/verification.ts";

const DEFAULT_GATE_TIMEOUT_SECONDS = 900;
const DEFAULT_DEFECT_TIMEOUT_SECONDS = 300;
const DEFAULT_GARDEN_TIMEOUT_SECONDS = 120;
const DEFAULT_MAX_CONTINUATIONS = 2;
const DEFAULT_MAX_HANDOFF_CHARS = 4000;
const DEFAULT_MAX_INJECT_ENTRIES = 10;
const DEFAULT_FLAG_PATH = ".harness/settle-flagged.json";
const MAX_TAIL_LINES = 40;
const MAX_LINE_CHARS = 200;
const MAX_DIRTY_PATHS = 20;

const FORBIDDEN_PKILL_PATTERNS = new Set(["", ".", "node", "pi", "svelte-mcp", "bash", "sh"]);
const CD_PREFIX_RE = /^cd\s+(?:'([^']*)'|"([^"]*)"|(\S+))\s*&&\s*(.+)$/s;
const HANDOFF_FORMAT_GUIDANCE =
	"Keep it under ~30 lines (bullet list, no narrative changelog — `git log` covers history): " +
	"(1) key files/architecture map, (2) non-obvious invariants & gotchas, " +
	"(3) exact test/verification seams, (4) starting points for the next session.";

interface CompletionConfig {
	gates: string[];
	timeoutSeconds: number;
	requireCleanTree: boolean;
	reuseVerifiedTree: boolean;
	evidence: string[] | undefined;
	orphanProcessPatterns: string[] | undefined;
	maxContinuations: number;
	logPath: string;
	flagPath: string;
}

interface HandoffConfig {
	path: string;
	maxChars: number;
	maxContinuations: number;
	flagPath: string;
}

interface DefectsConfig {
	registryPath: string;
	timeoutSeconds: number;
	maxContinuations: number;
	maxInjectEntries: number;
	flagPath: string;
}

interface BlockingMetric {
	name: string;
	command: string;
}

interface GardenBlockingConfig {
	metrics: BlockingMetric[];
	timeoutSeconds: number;
	maxContinuations: number;
	flagPath: string;
}

interface RatchetMetricSummary {
	id: string;
	direction: "lte" | "gte";
	initialMax: number | undefined;
	softFloor: number | undefined;
	hardMax: number | undefined;
	hardMin: number | undefined;
}

interface RatchetConfig {
	baselinePath: string;
	metrics: RatchetMetricSummary[];
}

interface SettleConfig {
	completion: CompletionConfig | undefined;
	handoff: HandoffConfig | undefined;
	defects: DefectsConfig | undefined;
	garden: GardenBlockingConfig | undefined;
	ratchet: RatchetConfig | undefined;
	maxContinuations: number;
	flagPath: string;
}

interface HandoffBaseline {
	exists: boolean;
	mtimeMs: number;
	sha256: string;
}

interface DefectEntry {
	id: string;
	summary: string | undefined;
	check: string;
	found: string | undefined;
}

interface DefectParseResult {
	exists: boolean;
	entries: DefectEntry[];
	error: string | undefined;
}

function sha256Hex(text: string): string {
	return createHash("sha256").update(text, "utf8").digest("hex");
}

function normalizeCommandWhitespace(command: string): string {
	return command.replace(/\s+/g, " ").trim();
}

/**
 * Match a `bash` command against configured completion gates only when run bare
 * (optionally prefixed with a single `cd <cwd> &&`), rejecting pipes or chained
 * commands whose exit code could differ or be masked.
 */
function matchBareGateCommand(command: string, cwd: string, gates: string[]): string | undefined {
	let body = command.trim();
	if (!body) return undefined;
	const cdMatch = CD_PREFIX_RE.exec(body);
	if (cdMatch) {
		const target = cdMatch[1] ?? cdMatch[2] ?? cdMatch[3];
		if (!target || resolve(cwd, target) !== resolve(cwd)) return undefined;
		body = cdMatch[4].trim();
	}
	const normalized = normalizeCommandWhitespace(body);
	return gates.find((gate) => normalizeCommandWhitespace(gate) === normalized);
}

/**
 * Compute a git tree hash representing the current non-ignored workspace files
 * without mutating `.git/index`. Used to skip duplicate gate runs when the
 * agent already ran the identical gate bare against the same workspace state.
 */
function computeWorkspaceTreeHash(cwd: string): string | undefined {
	try {
		const inside = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		if (inside !== "true") return undefined;

		const status = execFileSync("git", ["status", "--porcelain"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		if (status === "") {
			const headTree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], {
				cwd,
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			}).trim();
			return headTree || undefined;
		}

		// Do not pre-create tmpIdx: git rejects a 0-byte index file.
		const tmpIdx = join(
			tmpdir(),
			`harness-idx-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
		);
		const env = { ...process.env, GIT_INDEX_FILE: tmpIdx };
		try {
			try {
				execFileSync("git", ["read-tree", "HEAD"], {
					cwd,
					env,
					stdio: ["ignore", "ignore", "ignore"],
				});
			} catch {
				// Unborn HEAD: fall through to indexing working tree from scratch.
			}
			execFileSync("git", ["add", "-A"], {
				cwd,
				env,
				stdio: ["ignore", "ignore", "ignore"],
			});
			const tree = execFileSync("git", ["write-tree"], {
				cwd,
				env,
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			}).trim();
			return tree || undefined;
		} finally {
			rmSync(tmpIdx, { force: true });
		}
	} catch {
		return undefined;
	}
}

function parseDefectRegistry(cwd: string, registryPath: string): DefectParseResult {
	const fullPath = join(cwd, registryPath);
	if (!existsSync(fullPath)) {
		return { exists: false, entries: [], error: undefined };
	}
	let raw: string;
	try {
		raw = readFileSync(fullPath, "utf8");
	} catch (err) {
		return {
			exists: true,
			entries: [],
			error: `defect registry ${registryPath} could not be read: ${err instanceof Error ? err.message : String(err)}`,
		};
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (err) {
		return {
			exists: true,
			entries: [],
			error: `defect registry ${registryPath} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
		};
	}
	if (!Array.isArray(parsed)) {
		return {
			exists: true,
			entries: [],
			error: `defect registry ${registryPath} must be a JSON array of entries`,
		};
	}
	const entries: DefectEntry[] = [];
	for (const item of parsed) {
		if (item === null || typeof item !== "object" || Array.isArray(item)) {
			return {
				exists: true,
				entries: [],
				error: `defect registry ${registryPath}: entries must be objects`,
			};
		}
		const record = item as Record<string, unknown>;
		const id = typeof record.id === "string" ? record.id.trim() : "";
		const check = typeof record.check === "string" ? record.check.trim() : "";
		if (!id || !check) {
			return {
				exists: true,
				entries: [],
				error: `defect registry ${registryPath}: every entry needs an id and a check command`,
			};
		}
		entries.push({
			id,
			summary: typeof record.summary === "string" ? record.summary : undefined,
			check,
			found: typeof record.found === "string" ? record.found : undefined,
		});
	}
	return { exists: true, entries, error: undefined };
}

function readHandoffState(cwd: string, relPath: string): {
	exists: boolean;
	content: string | undefined;
	mtimeMs: number;
	sha256: string;
} {
	const fullPath = join(cwd, relPath);
	if (!existsSync(fullPath)) {
		return { exists: false, content: undefined, mtimeMs: 0, sha256: "" };
	}
	try {
		const content = readFileSync(fullPath, "utf8");
		const mtimeMs = statSync(fullPath).mtimeMs;
		return { exists: true, content, mtimeMs, sha256: sha256Hex(content) };
	} catch {
		return { exists: true, content: undefined, mtimeMs: 0, sha256: "" };
	}
}

export default function (pi: ExtensionAPI) {
	let cached: SettleConfig | undefined;
	let disabledReason: string | undefined;
	let policyError: string | undefined;
	let policyErrorEnforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	let enforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	let injectedThisSession = false;
	let handoffBaseline: HandoffBaseline = { exists: false, mtimeMs: 0, sha256: "" };
	let defectsBaseline: DefectEntry[] = [];
	const verifiedGateTrees = new Map<string, string>();

	function computeGateCacheKey(cwd: string): string | undefined {
		const tree = computeWorkspaceTreeHash(cwd);
		if (tree === undefined) return undefined;
		const policySha = loadPolicy(cwd).sha256 ?? "none";
		return `${tree}:${policySha}`;
	}

	function getConfig(cwd: string): SettleConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const loaded = loadPolicy(cwd);
		const { policy, error, path } = loaded;
		if (!policy) {
			if (loaded.kind === "malformed" || loaded.kind === "unsupported_version") {
				policyError = `invalid ${path}: ${error ?? loaded.kind}`;
			}
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		policyError = undefined;

		const cSection = getSection(policy, "completion");
		const cGates = getStringArray(cSection, "gates");
		const cEvidence = getStringArray(cSection, "evidence");
		const completion: CompletionConfig | undefined =
			cSection && (cGates || cEvidence || typeof cSection.requireCleanTree === "boolean")
				? {
						gates: cGates ?? [],
						timeoutSeconds: getNumber(
							cSection,
							"timeoutSeconds",
							DEFAULT_GATE_TIMEOUT_SECONDS,
						),
						requireCleanTree: getBoolean(cSection, "requireCleanTree", true),
						reuseVerifiedTree: getBoolean(cSection, "reuseVerifiedTree", true),
						evidence: cEvidence,
						orphanProcessPatterns: getStringArray(cSection, "orphanProcessPatterns"),
						maxContinuations: getNumber(
							cSection,
							"maxContinuations",
							DEFAULT_MAX_CONTINUATIONS,
						),
						logPath: getString(cSection, "logPath") ?? ".harness/completion-gates.log",
						flagPath: getString(cSection, "flagPath") ?? DEFAULT_FLAG_PATH,
					}
				: undefined;

		const hSection = getSection(policy, "handoff");
		const hPath = getString(hSection, "path");
		const handoff: HandoffConfig | undefined = hPath
			? {
					path: hPath,
					maxChars: getNumber(hSection, "maxChars", DEFAULT_MAX_HANDOFF_CHARS),
					maxContinuations: getNumber(
						hSection,
						"maxContinuations",
						DEFAULT_MAX_CONTINUATIONS,
					),
					flagPath: getString(hSection, "flagPath") ?? DEFAULT_FLAG_PATH,
				}
			: undefined;

		const dSection = getSection(policy, "defects");
		const dRegistry = getString(dSection, "registry");
		const defects: DefectsConfig | undefined = dRegistry
			? {
					registryPath: dRegistry,
					timeoutSeconds: getNumber(
						dSection,
						"timeoutSeconds",
						DEFAULT_DEFECT_TIMEOUT_SECONDS,
					),
					maxContinuations: getNumber(
						dSection,
						"maxContinuations",
						DEFAULT_MAX_CONTINUATIONS,
					),
					maxInjectEntries: getNumber(
						dSection,
						"maxInjectEntries",
						DEFAULT_MAX_INJECT_ENTRIES,
					),
					flagPath: getString(dSection, "flagPath") ?? DEFAULT_FLAG_PATH,
				}
			: undefined;

		const gSection = getSection(policy, "garden");
		const blockingMetrics: BlockingMetric[] = [];
		if (gSection && Array.isArray(gSection.metrics)) {
			for (const raw of gSection.metrics) {
				if (raw === null || typeof raw !== "object") continue;
				const rec = raw as Record<string, unknown>;
				const name = typeof rec.name === "string" ? rec.name.trim() : "";
				const command = typeof rec.command === "string" ? rec.command.trim() : "";
				if (name && command && rec.mode === "blocking") {
					blockingMetrics.push({ name, command });
				}
			}
		}
		const garden: GardenBlockingConfig | undefined =
			blockingMetrics.length > 0
				? {
						metrics: blockingMetrics,
						timeoutSeconds: getNumber(
							gSection,
							"timeoutSeconds",
							DEFAULT_GARDEN_TIMEOUT_SECONDS,
						),
						maxContinuations: getNumber(
							gSection,
							"maxContinuations",
							DEFAULT_MAX_CONTINUATIONS,
						),
						flagPath: getString(gSection, "flagPath") ?? DEFAULT_FLAG_PATH,
					}
				: undefined;

		const rSection = getSection(policy, "ratchet");
		const ratchetMetrics: RatchetMetricSummary[] = [];
		if (rSection && Array.isArray(rSection.metrics)) {
			for (const raw of rSection.metrics) {
				if (raw === null || typeof raw !== "object") continue;
				const rec = raw as Record<string, unknown>;
				const id = typeof rec.id === "string" ? rec.id.trim() : "";
				if (!id) continue;
				ratchetMetrics.push({
					id,
					direction: rec.direction === "gte" ? "gte" : "lte",
					initialMax:
						typeof rec.initialMax === "number" && Number.isFinite(rec.initialMax)
							? rec.initialMax
							: undefined,
					softFloor:
						typeof rec.softFloor === "number" && Number.isFinite(rec.softFloor)
							? rec.softFloor
							: undefined,
					hardMax:
						typeof rec.hardMax === "number" && Number.isFinite(rec.hardMax)
							? rec.hardMax
							: undefined,
					hardMin:
						typeof rec.hardMin === "number" && Number.isFinite(rec.hardMin)
							? rec.hardMin
							: undefined,
				});
			}
		}
		const ratchet: RatchetConfig | undefined =
			ratchetMetrics.length > 0
				? {
						baselinePath:
							getString(rSection, "baselinePath") ?? ".harness/ratchet-baseline.json",
						metrics: ratchetMetrics,
					}
				: undefined;

		if (!completion && !handoff && !defects && !garden && !ratchet) {
			disabledReason = `no completion, handoff, defects, blocking garden, or ratchet rules in ${path}`;
			return undefined;
		}

		cached = {
			completion,
			handoff,
			defects,
			garden,
			ratchet,
			maxContinuations:
				completion?.maxContinuations ??
				handoff?.maxContinuations ??
				defects?.maxContinuations ??
				garden?.maxContinuations ??
				DEFAULT_MAX_CONTINUATIONS,
			flagPath:
				completion?.flagPath ??
				handoff?.flagPath ??
				defects?.flagPath ??
				garden?.flagPath ??
				DEFAULT_FLAG_PATH,
		};
		return cached;
	}

	function getEnforcement(config: SettleConfig) {
		if (!enforcement) {
			enforcement = createSettleEnforcement({
				mechanism: "milestone settle",
				customType: "milestone-settle",
				maxContinuations: config.maxContinuations,
				flagPath: config.flagPath,
				remedy: ["Resolve the issues above, re-verify, and commit before finishing."],
			});
		}
		return enforcement;
	}

	function captureBaselines(cwd: string, config: SettleConfig): void {
		if (config.handoff) {
			const state = readHandoffState(cwd, config.handoff.path);
			handoffBaseline = {
				exists: state.exists,
				mtimeMs: state.mtimeMs,
				sha256: state.sha256,
			};
		} else {
			handoffBaseline = { exists: false, mtimeMs: 0, sha256: "" };
		}

		if (config.defects) {
			const parsed = parseDefectRegistry(cwd, config.defects.registryPath);
			defectsBaseline = parsed.error ? [] : parsed.entries;
		} else {
			defectsBaseline = [];
		}
	}

	pi.on("session_start", async (_event, ctx) => {
		cached = undefined;
		disabledReason = undefined;
		policyError = undefined;
		enforcement = undefined;
		policyErrorEnforcement = undefined;
		injectedThisSession = false;
		verifiedGateTrees.clear();
		const config = getConfig(ctx.cwd);
		if (!config) return;
		getEnforcement(config).reset();
		captureBaselines(ctx.cwd, config);
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash" || event.isError === true) return undefined;
		const config = getConfig(ctx.cwd);
		if (!config?.completion?.reuseVerifiedTree || config.completion.gates.length === 0) {
			return undefined;
		}
		const command = event.input.command;
		if (typeof command !== "string" || command.trim() === "") return undefined;
		const matchedGate = matchBareGateCommand(command, ctx.cwd, config.completion.gates);
		if (!matchedGate) return undefined;
		const cacheKey = computeGateCacheKey(ctx.cwd);
		if (cacheKey !== undefined) {
			verifiedGateTrees.set(matchedGate, cacheKey);
		}
		return undefined;
	});

	pi.on("before_agent_start", async (_event: BeforeAgentStartEvent, ctx: ExtensionContext) => {
		if (injectedThisSession) return undefined;
		injectedThisSession = true;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;

		const parts: string[] = [];

		if (config.handoff) {
			const state = readHandoffState(ctx.cwd, config.handoff.path);
			if (state.exists && state.content && state.content.trim() !== "") {
				const clipped =
					state.content.length > config.handoff.maxChars
						? `${state.content.slice(0, config.handoff.maxChars)}\n… [clipped at ${config.handoff.maxChars} characters]`
						: state.content;
				parts.push(
					`[harness handoff] State artifact from the previous session (${config.handoff.path}). ` +
						`Update it with what this session changes before finishing. ${HANDOFF_FORMAT_GUIDANCE}\n\n${clipped}`,
				);
			} else {
				parts.push(
					`[harness handoff] Before finishing this milestone, write a handoff note to ` +
						`${config.handoff.path}. ${HANDOFF_FORMAT_GUIDANCE}`,
				);
			}
		}

		if (config.defects) {
			const parsed = parseDefectRegistry(ctx.cwd, config.defects.registryPath);
			if (parsed.error) {
				parts.push(
					`[harness defect registry] ${parsed.error}. Repair ${config.defects.registryPath} before finishing.`,
				);
			} else if (parsed.entries.length > 0) {
				const shown = parsed.entries.slice(0, config.defects.maxInjectEntries);
				const lines = shown.map((entry) => {
					const summary = entry.summary ? ` — ${entry.summary}` : "";
					return `- ${entry.id}${summary}\n  permanent check: \`${entry.check}\``;
				});
				if (parsed.entries.length > shown.length) {
					lines.push(
						`- … ${parsed.entries.length - shown.length} more in ${config.defects.registryPath}`,
					);
				}
				parts.push(
					`[harness defect registry] ${parsed.entries.length} permanent check(s) run at settle. ` +
						`Do not reintroduce these defect classes:\n\n${lines.join("\n")}\n\n` +
						`If you fix a defect class during this session, encode its permanent check in ${config.defects.registryPath}.`,
				);
			}
		}

		if (config.ratchet) {
			let baselineMetrics: Record<string, number> = {};
			const fullBaseline = join(ctx.cwd, config.ratchet.baselinePath);
			if (existsSync(fullBaseline)) {
				try {
					const parsed = JSON.parse(readFileSync(fullBaseline, "utf8")) as {
						metrics?: Record<string, unknown>;
					};
					if (parsed?.metrics && typeof parsed.metrics === "object") {
						for (const [k, v] of Object.entries(parsed.metrics)) {
							if (typeof v === "number" && Number.isFinite(v)) baselineMetrics[k] = v;
						}
					}
				} catch {
					baselineMetrics = {};
				}
			}
			const ceilingLines: string[] = [];
			for (const m of config.ratchet.metrics) {
				const base = baselineMetrics[m.id];
				let ceiling: number | undefined;
				if (m.direction === "lte") {
					if (base !== undefined) {
						ceiling = m.softFloor !== undefined ? Math.max(base, m.softFloor) : base;
					} else if (m.initialMax !== undefined) {
						ceiling =
							m.softFloor !== undefined ? Math.max(m.initialMax, m.softFloor) : m.initialMax;
					}
					if (m.hardMax !== undefined) {
						ceiling = ceiling === undefined ? m.hardMax : Math.min(ceiling, m.hardMax);
					}
					if (ceiling !== undefined) ceilingLines.push(`- ${m.id} <= ${ceiling}`);
				} else {
					if (base !== undefined) {
						ceiling = m.softFloor !== undefined ? Math.min(base, m.softFloor) : base;
					} else if (m.initialMax !== undefined) {
						ceiling =
							m.softFloor !== undefined ? Math.min(m.initialMax, m.softFloor) : m.initialMax;
					}
					if (m.hardMin !== undefined) {
						ceiling = ceiling === undefined ? m.hardMin : Math.max(ceiling, m.hardMin);
					}
					if (ceiling !== undefined) ceilingLines.push(`- ${m.id} >= ${ceiling}`);
				}
			}
			if (ceilingLines.length > 0) {
				parts.push(
					`[harness ratchet] Active monotonic quality ceilings (${config.ratchet.baselinePath}):\n\n` +
						`${ceilingLines.join("\n")}\n\n` +
						`Keep metrics at or better than these ceilings; improvements tighten the baseline automatically.`,
				);
			}
		}

		if (!process.env.HARNESS_ROLE) {
			const MAX_PRECODE_CHARS = 3000;
			const precodeFiles: { label: string; rel: string }[] = [
				{ label: "Pre-code RFC (.harness/rfc.md)", rel: ".harness/rfc.md" },
				{
					label: "Skeptical RFC review (.harness/rfc-review.md)",
					rel: ".harness/rfc-review.md",
				},
			];
			const precodeSections: string[] = [];
			for (const item of precodeFiles) {
				const full = join(ctx.cwd, item.rel);
				if (!existsSync(full)) continue;
				try {
					const raw = readFileSync(full, "utf8").trim();
					if (!raw) continue;
					const clipped =
						raw.length > MAX_PRECODE_CHARS
							? `${raw.slice(0, MAX_PRECODE_CHARS)}\n… [clipped at ${MAX_PRECODE_CHARS} characters]`
							: raw;
					precodeSections.push(`### ${item.label}\n\n${clipped}`);
				} catch {
					// ignore unreadable precode note
				}
			}
			if (precodeSections.length > 0) {
				parts.push(
					`[harness pre-code review] Pre-code design plan and skeptical review from this milestone — ` +
						`incorporate valid blocking critiques and note any intentional deviations:\n\n` +
						precodeSections.join("\n\n"),
				);
			}

			// Carried-over unresolved blockers from a previous milestone (skip during
			// remediation, which reads .harness/remediation-brief.md directly).
			const isRemediation =
				process.env.HARNESS_REMEDIATION === "1" ||
				existsSync(join(ctx.cwd, ".harness/remediation-brief.md"));
			const blockersPath = join(ctx.cwd, ".harness/open-blockers.json");
			if (!isRemediation && existsSync(blockersPath)) {
				try {
					const parsed = JSON.parse(readFileSync(blockersPath, "utf8")) as {
						items?: Array<Record<string, unknown>>;
					};
					const items = Array.isArray(parsed?.items) ? parsed.items : [];
					if (items.length > 0) {
						const lines = items.slice(0, 20).map((item) => {
							const ms = typeof item.milestone === "string" ? item.milestone : "prior";
							const src = typeof item.source === "string" ? item.source : "review";
							const id = typeof item.id === "string" ? item.id : "BLOCKER";
							const loc = typeof item.location === "string" ? item.location : "unknown";
							const desc = typeof item.description === "string" ? item.description : "";
							return `- **[${ms}/${src}] ${id}** (\`${loc}\`): ${desc}`;
						});
						parts.push(
							`[harness open blockers] ${items.length} unresolved blocking finding(s) carried over from the previous milestone (\`.harness/open-blockers.json\`). Fix these along with this milestone's scope:\n\n${lines.join("\n")}`,
						);
					}
				} catch {
					// Ignore malformed open-blockers file during entry injection.
				}
			}
		}

		if (parts.length === 0) return undefined;
		return {
			message: {
				customType: "harness-entry",
				content: parts.join("\n\n---\n\n"),
				display: true,
			},
		};
	});

	pi.on("agent_before_settle", async (event: AgentBeforeSettleEvent, ctx: ExtensionContext) => {
		if (event.outcome !== "completed") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) {
			if (policyError) {
				if (!policyErrorEnforcement) {
					policyErrorEnforcement = createSettleEnforcement({
						mechanism: "milestone settle",
						customType: "milestone-settle",
						maxContinuations: 1,
						flagPath: DEFAULT_FLAG_PATH,
						remedy: ["Fix harness-policy.json so completion gates can run (VCRAFT-POLICY-001)."],
					});
				}
				const result = policyErrorEnforcement.check(ctx.cwd, [policyError]);
				if (!result) return undefined;
				return { entries: [...event.entries, ...result.entries], continue: result.continue };
			}
			return undefined;
		}

		// Phase 0: best-effort cleanup of explicit orphan process patterns.
		if (config.completion?.orphanProcessPatterns) {
			for (const pattern of config.completion.orphanProcessPatterns) {
				const trimmed = pattern.trim();
				if (FORBIDDEN_PKILL_PATTERNS.has(trimmed) || /\b(?:pi|svelte-mcp)\b/.test(trimmed)) {
					continue;
				}
				try {
					await pi.exec("pkill", ["-f", trimmed], {
						cwd: ctx.cwd,
						signal: ctx.signal,
					});
				} catch {
					// pkill missing or no matching process: safe to ignore.
				}
			}
		}

		const violations: string[] = [];
		const extra: string[] = [];

		// Phase 1: Instant local invariants (fail-fast before running heavy gates).
		if (config.handoff) {
			const state = readHandoffState(ctx.cwd, config.handoff.path);
			if (!state.exists) {
				violations.push(
					`handoff artifact is missing: ${config.handoff.path} — write the state the next session needs`,
				);
			} else if (state.content === undefined) {
				violations.push(`handoff artifact could not be read: ${config.handoff.path}`);
			} else if (state.content.trim() === "") {
				violations.push(
					`handoff artifact is empty: ${config.handoff.path} — record the state the next session needs`,
				);
			} else if (
				handoffBaseline.exists &&
				state.sha256 === handoffBaseline.sha256 &&
				state.mtimeMs === handoffBaseline.mtimeMs
			) {
				violations.push(
					`handoff artifact is stale: ${config.handoff.path} has not been updated since this session started`,
				);
			}
		}

		if (config.completion?.requireCleanTree) {
			try {
				const status = await pi.exec("git", ["status", "--porcelain"], {
					cwd: ctx.cwd,
					signal: ctx.signal,
				});
				if (status.code === 0) {
					const paths = status.stdout
						.split("\n")
						.map((l) => l.trim())
						.filter((l) => l !== "");
					if (paths.length > 0) {
						const shown = paths.slice(0, MAX_DIRTY_PATHS).join(", ");
						violations.push(
							`working tree is dirty (${paths.length} path(s)): ${shown}` +
								`${paths.length > MAX_DIRTY_PATHS ? ", …" : ""} — commit the milestone work`,
						);
					}
				}
			} catch {
				// Not a git repository or git unavailable.
			}
		}

		if (violations.length > 0) {
			const result = getEnforcement(config).check(ctx.cwd, violations);
			if (!result) return undefined;
			return { entries: [...event.entries, ...result.entries], continue: result.continue };
		}

		// Phase 2: Defect registry ratchet & non-duplicate permanent checks.
		if (config.defects) {
			const parsed = parseDefectRegistry(ctx.cwd, config.defects.registryPath);
			if (!parsed.exists && defectsBaseline.length > 0) {
				violations.push(
					`defect registry ${config.defects.registryPath} was removed (${defectsBaseline.length} baseline check(s) missing)`,
				);
			} else if (parsed.error) {
				violations.push(parsed.error);
			} else {
				const currentById = new Map(parsed.entries.map((e) => [e.id, e]));
				for (const base of defectsBaseline) {
					const current = currentById.get(base.id);
					if (!current) {
						violations.push(
							`defect registry ratchet: baseline entry \`${base.id}\` was deleted from ${config.defects.registryPath}`,
						);
					} else if (current.check !== base.check) {
						violations.push(
							`defect registry ratchet: baseline entry \`${base.id}\` check command was altered`,
						);
					}
				}

				if (violations.length === 0) {
					const gateSet = new Set(config.completion?.gates ?? []);
					for (const entry of parsed.entries) {
						if (gateSet.has(entry.check)) continue;
						const run = await runCommand(
							pi,
							ctx.cwd,
							entry.check,
							config.defects.timeoutSeconds,
							ctx.signal,
						);
						if (run.error) {
							violations.push(`defect check \`${entry.id}\` could not run: ${run.error}`);
						} else if (run.timedOut) {
							violations.push(
								`defect check \`${entry.id}\` timed out after ${config.defects.timeoutSeconds}s`,
							);
						} else if (run.exitCode !== 0) {
							violations.push(
								`defect check \`${entry.id}\` is red (exit ${run.exitCode}):\n` +
									clipTail(run.output, 20, MAX_LINE_CHARS),
							);
						}
					}
				}
			}
		}

		if (violations.length > 0) {
			const result = getEnforcement(config).check(ctx.cwd, violations);
			if (!result) return undefined;
			return { entries: [...event.entries, ...result.entries], continue: result.continue };
		}

		// Phase 3: Heavy completion gates, evidence files, & blocking garden metrics.
		if (config.completion) {
			const logParts: string[] = [];
			const currentTree =
				config.completion.reuseVerifiedTree && verifiedGateTrees.size > 0
					? computeGateCacheKey(ctx.cwd)
					: undefined;
			for (const gate of config.completion.gates) {
				if (currentTree !== undefined && verifiedGateTrees.get(gate) === currentTree) {
					const [treeHash, policyHash] = currentTree.split(":");
					logParts.push(
						`# ${gate} @ ${new Date().toISOString()}\n` +
							`# reused verified bash run (tree ${treeHash}) [policy ${policyHash ?? "none"}]\n\n`,
					);
					continue;
				}
				const run = await runCommand(
					pi,
					ctx.cwd,
					gate,
					config.completion.timeoutSeconds,
					ctx.signal,
				);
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
					violations.push(
						`gate \`${gate}\` timed out after ${config.completion.timeoutSeconds}s`,
					);
					break;
				}
				if (run.exitCode !== 0) {
					violations.push(
						`gate \`${gate}\` failed (exit ${run.exitCode}):\n` +
							clipTail(run.output, MAX_TAIL_LINES, MAX_LINE_CHARS),
					);
					break;
				}
			}

			if (config.completion.gates.length > 0) {
				let gateLog = config.completion.logPath;
				try {
					const full = join(ctx.cwd, config.completion.logPath);
					mkdirSync(dirname(full), { recursive: true });
					writeFileSync(full, logParts.join("\n"), "utf8");
				} catch {
					gateLog = `${config.completion.logPath} (logging failed)`;
				}
				extra.push(`Gate output: ${gateLog}`);
			}

			if (violations.length === 0 && config.completion.evidence) {
				for (const relativePath of config.completion.evidence) {
					if (!existsSync(join(ctx.cwd, relativePath))) {
						violations.push(`required evidence is missing: ${relativePath}`);
					}
				}
			}
		}

		if (violations.length === 0 && config.garden) {
			for (const metric of config.garden.metrics) {
				const run = await runCommand(
					pi,
					ctx.cwd,
					metric.command,
					config.garden.timeoutSeconds,
					ctx.signal,
				);
				if (run.error) {
					violations.push(`garden metric \`${metric.name}\` could not run: ${run.error}`);
				} else if (run.timedOut) {
					violations.push(
						`garden metric \`${metric.name}\` timed out after ${config.garden.timeoutSeconds}s`,
					);
				} else if (run.exitCode !== 0) {
					violations.push(
						`garden metric \`${metric.name}\` failed (blocking mode, exit ${run.exitCode}):\n` +
							clipTail(run.output, 20, MAX_LINE_CHARS),
					);
				}
			}
		}

		// Phase 4: Single shared settle verdict.
		const result = getEnforcement(config).check(ctx.cwd, violations, extra);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}
