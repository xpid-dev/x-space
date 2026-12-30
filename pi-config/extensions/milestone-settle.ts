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
import {
	clipTail,
	computeRatchetCeiling,
	runCommand,
	walkWorkspaceFiles,
} from "./lib/verification.ts";

const DEFAULT_GATE_TIMEOUT_SECONDS = 900;
const DEFAULT_DEFECT_TIMEOUT_SECONDS = 300;
const DEFAULT_DEFECT_MAX_CONCURRENCY = 4;
const DEFAULT_MAX_CONTINUATIONS = 2;
const DEFAULT_MAX_HANDOFF_CHARS = 4000;
const DEFAULT_MAX_PRECODE_CHARS = 12000;
const DEFAULT_MAX_INJECT_ENTRIES = 10;
const DEFAULT_FLAG_PATH = ".harness/settle-flagged.json";
const OPEN_BLOCKERS_PATH = ".harness/open-blockers.json";
const OPEN_ADVISORIES_PATH = ".harness/open-advisories.json";
const MAX_TAIL_LINES = 40;
const MAX_LINE_CHARS = 200;
const MAX_DIRTY_PATHS = 20;

const FORBIDDEN_PKILL_PATTERNS = new Set(["", ".", "node", "pi", "bash", "sh"]);
const PROTECTED_PROCESS_RE = /\bpi\b|-mcp\b/;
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
	evidenceWatch: string[] | undefined;
	orphanProcessPatterns: string[] | undefined;
	logPath: string;
}

interface HandoffConfig {
	path: string;
	maxChars: number;
}

interface DefectsConfig {
	registryPath: string;
	timeoutSeconds: number;
	maxInjectEntries: number;
	maxConcurrency: number;
	maxEntries: number;
	forbidCheckPatterns: { pattern: RegExp; source: string }[];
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
	ratchet: RatchetConfig | undefined;
	precodeMaxChars: number;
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

function normalizeBareCommand(command: string, cwd: string): string | undefined {
	let body = command.trim();
	if (!body) return undefined;
	const cdMatch = CD_PREFIX_RE.exec(body);
	if (cdMatch) {
		const target = cdMatch[1] ?? cdMatch[2] ?? cdMatch[3];
		if (!target || resolve(cwd, target) !== resolve(cwd)) return undefined;
		body = cdMatch[4].trim();
	}
	return normalizeCommandWhitespace(body);
}

function matchBareGateCommand(command: string, cwd: string, gates: string[]): string | undefined {
	const normalized = normalizeBareCommand(command, cwd);
	if (!normalized) return undefined;
	return gates.find((gate) => normalizeCommandWhitespace(gate) === normalized);
}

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

function readHandoffState(
	cwd: string,
	relPath: string,
): {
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

function firstSectionNumber(
	sections: Array<Record<string, unknown> | undefined>,
	key: string,
	fallback: number,
): number {
	for (const section of sections) {
		if (!section) continue;
		const val = section[key];
		if (typeof val === "number" && Number.isFinite(val)) return val;
	}
	return fallback;
}

function firstSectionString(
	sections: Array<Record<string, unknown> | undefined>,
	key: string,
	fallback: string,
): string {
	for (const section of sections) {
		const val = getString(section, key);
		if (val !== undefined) return val;
	}
	return fallback;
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
	let defectCheckCacheSig = "";
	let defectCheckCacheSet = new Set<string>();
	const verifiedGateTrees = new Map<string, string>();
	const verifiedCommandTrees = new Map<string, string>();

	function matchesDeclaredDefectCheck(cwd: string, registryPath: string, normalizedCmd: string): boolean {
		const fullPath = join(cwd, registryPath);
		let sig = "";
		try {
			const st = statSync(fullPath);
			sig = `${st.mtimeMs}:${st.size}`;
		} catch {
			defectCheckCacheSig = "";
			defectCheckCacheSet.clear();
			return false;
		}
		if (sig !== defectCheckCacheSig) {
			defectCheckCacheSig = sig;
			const parsed = parseDefectRegistry(cwd, registryPath);
			defectCheckCacheSet = new Set(
				parsed.error ? [] : parsed.entries.map((entry) => normalizeCommandWhitespace(entry.check)),
			);
		}
		return defectCheckCacheSet.has(normalizedCmd);
	}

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
		const cEvidenceWatch = getStringArray(cSection, "evidenceWatch");
		const completion: CompletionConfig | undefined =
			cSection && (cGates || cEvidence || typeof cSection.requireCleanTree === "boolean")
				? {
						gates: cGates ?? [],
						timeoutSeconds: getNumber(cSection, "timeoutSeconds", DEFAULT_GATE_TIMEOUT_SECONDS),
						requireCleanTree: getBoolean(cSection, "requireCleanTree", true),
						reuseVerifiedTree: getBoolean(cSection, "reuseVerifiedTree", true),
						evidence: cEvidence,
						evidenceWatch: cEvidenceWatch,
						orphanProcessPatterns: getStringArray(cSection, "orphanProcessPatterns"),
						logPath: getString(cSection, "logPath") ?? ".harness/completion-gates.log",
					}
				: undefined;

		const hSection = getSection(policy, "handoff");
		const hPath = getString(hSection, "path");
		const handoff: HandoffConfig | undefined = hPath
			? {
					path: hPath,
					maxChars: getNumber(hSection, "maxChars", DEFAULT_MAX_HANDOFF_CHARS),
				}
			: undefined;

		const dSection = getSection(policy, "defects");
		const dRegistry = getString(dSection, "registry");
		const forbidCheckPatterns: { pattern: RegExp; source: string }[] = [];
		for (const source of getStringArray(dSection, "forbidCheckPatterns") ?? []) {
			try {
				forbidCheckPatterns.push({ pattern: new RegExp(source), source });
			} catch {}
		}
		const defects: DefectsConfig | undefined = dRegistry
			? {
					registryPath: dRegistry,
					timeoutSeconds: getNumber(dSection, "timeoutSeconds", DEFAULT_DEFECT_TIMEOUT_SECONDS),
					maxInjectEntries: getNumber(dSection, "maxInjectEntries", DEFAULT_MAX_INJECT_ENTRIES),
					maxConcurrency: Math.max(
						1,
						Math.floor(getNumber(dSection, "maxConcurrency", DEFAULT_DEFECT_MAX_CONCURRENCY)),
					),
					maxEntries: Math.max(0, Math.floor(getNumber(dSection, "maxEntries", 0))),
					forbidCheckPatterns,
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
						baselinePath: getString(rSection, "baselinePath") ?? ".harness/ratchet-baseline.json",
						metrics: ratchetMetrics,
					}
				: undefined;

		if (!completion && !handoff && !defects && !ratchet) {
			disabledReason = `no completion, handoff, defects, or ratchet rules in ${path}`;
			return undefined;
		}

		const activeSections = [
			completion ? cSection : undefined,
			handoff ? hSection : undefined,
			defects ? dSection : undefined,
		];
		const wfSection = getSection(policy, "workflow");
		const rfcSection = wfSection ? getSection(wfSection, "rfcReview") : undefined;
		const precodeMaxChars = Math.max(
			1000,
			Math.floor(getNumber(rfcSection, "maxInjectChars", DEFAULT_MAX_PRECODE_CHARS)),
		);

		cached = {
			completion,
			handoff,
			defects,
			ratchet,
			precodeMaxChars,
			maxContinuations: firstSectionNumber(
				activeSections,
				"maxContinuations",
				DEFAULT_MAX_CONTINUATIONS,
			),
			flagPath: firstSectionString(activeSections, "flagPath", DEFAULT_FLAG_PATH),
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
		defectCheckCacheSig = "";
		defectCheckCacheSet.clear();
		verifiedGateTrees.clear();
		verifiedCommandTrees.clear();
		const config = getConfig(ctx.cwd);
		if (!config) return;
		getEnforcement(config).reset();
		captureBaselines(ctx.cwd, config);
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash" || event.isError === true) return undefined;
		const config = getConfig(ctx.cwd);
		if (!config?.completion?.reuseVerifiedTree) {
			return undefined;
		}
		const command = event.input.command;
		if (typeof command !== "string" || command.trim() === "") return undefined;
		const normalized = normalizeBareCommand(command, ctx.cwd);
		const matchedGate =
			config.completion.gates.length > 0
				? matchBareGateCommand(command, ctx.cwd, config.completion.gates)
				: undefined;
		const matchedDefect =
			normalized !== undefined &&
			config.defects !== undefined &&
			matchesDeclaredDefectCheck(ctx.cwd, config.defects.registryPath, normalized);
		if (!matchedGate && !matchedDefect) return undefined;
		const cacheKey = computeGateCacheKey(ctx.cwd);
		if (cacheKey !== undefined) {
			if (matchedGate) verifiedGateTrees.set(matchedGate, cacheKey);
			if (matchedDefect && normalized) verifiedCommandTrees.set(normalized, cacheKey);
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
				const ceiling = computeRatchetCeiling(m, baselineMetrics[m.id]);
				if (ceiling !== undefined) {
					ceilingLines.push(`- ${m.id} ${m.direction === "gte" ? ">=" : "<="} ${ceiling}`);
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
			const maxPrecodeChars = config.precodeMaxChars;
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
						raw.length > maxPrecodeChars
							? `${raw.slice(0, maxPrecodeChars)}\n… [clipped at ${maxPrecodeChars} characters]`
							: raw;
					precodeSections.push(`### ${item.label}\n\n${clipped}`);
				} catch {}
			}
			if (precodeSections.length > 0) {
				parts.push(
					`[harness pre-code review] Pre-code design plan and skeptical review from this milestone — ` +
						`treat this as your starting plan, incorporate valid blocking critiques (noting any intentional deviations), ` +
						`do not re-derive the full architecture from scratch, and begin implementing the first verifiable unit after reading only the files it touches:\n\n` +
						precodeSections.join("\n\n"),
				);
			}

			const isRemediation =
				process.env.HARNESS_REMEDIATION === "1" ||
				existsSync(join(ctx.cwd, ".harness/remediation-brief.md"));
			const blockersPath = join(ctx.cwd, OPEN_BLOCKERS_PATH);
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
							`[harness open blockers] ${items.length} unresolved blocking finding(s) carried over from the previous milestone (\`${OPEN_BLOCKERS_PATH}\`). ` +
								`Fix these along with this milestone's scope. Do not edit or clear \`${OPEN_BLOCKERS_PATH}\` manually — the harness updates it automatically after independent review and QA:\n\n${lines.join("\n")}`,
						);
					}
				} catch {}
			}

			const advisoriesPath = join(ctx.cwd, OPEN_ADVISORIES_PATH);
			if (!isRemediation && existsSync(advisoriesPath)) {
				try {
					const parsed = JSON.parse(readFileSync(advisoriesPath, "utf8")) as {
						items?: Array<Record<string, unknown>>;
					};
					const items = Array.isArray(parsed?.items) ? parsed.items : [];
					if (items.length > 0) {
						const lines = items.slice(0, 10).map((item) => {
							const ms = typeof item.milestone === "string" ? item.milestone : "prior";
							const id = typeof item.id === "string" ? item.id : "QA";
							const loc = typeof item.location === "string" ? item.location : "all";
							const desc = typeof item.description === "string" ? item.description : "";
							return `- **[${ms}/qa] ${id}** (${loc}): ${desc}`;
						});
						parts.push(
							`[harness open advisories] ${items.length} non-blocking QA polish note(s) from the previous milestone (\`${OPEN_ADVISORIES_PATH}\`, read-only). ` +
								`Address these cleanly while touching related UI/flows (especially during polish/hardening milestones):\n\n${lines.join("\n")}`,
						);
					}
				} catch {}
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

		if (config.completion?.orphanProcessPatterns) {
			for (const pattern of config.completion.orphanProcessPatterns) {
				const trimmed = pattern.trim();
				if (FORBIDDEN_PKILL_PATTERNS.has(trimmed) || PROTECTED_PROCESS_RE.test(trimmed)) {
					continue;
				}
				try {
					await pi.exec("pkill", ["-f", trimmed], {
						cwd: ctx.cwd,
						signal: ctx.signal,
					});
				} catch {}
			}
		}

		const violations: string[] = [];
		const extra: string[] = [];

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
			} catch {}
		}

		if (violations.length > 0) {
			const result = getEnforcement(config).check(ctx.cwd, violations);
			if (!result) return undefined;
			return { entries: [...event.entries, ...result.entries], continue: result.continue };
		}

		if (config.defects) {
			const parsed = parseDefectRegistry(ctx.cwd, config.defects.registryPath);
			if (!parsed.exists && defectsBaseline.length > 0) {
				violations.push(
					`defect registry ${config.defects.registryPath} was removed (${defectsBaseline.length} baseline check(s) missing)`,
				);
			} else if (parsed.error) {
				violations.push(parsed.error);
			} else {
				const baselineIds = new Set(defectsBaseline.map((b) => b.id));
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

				if (
					config.defects.maxEntries > 0 &&
					parsed.entries.length > Math.max(config.defects.maxEntries, defectsBaseline.length)
				) {
					violations.push(
						`defect registry ${config.defects.registryPath} has ${parsed.entries.length} entries ` +
							`(policy limit: ${config.defects.maxEntries}) — consolidate into one fast unit-test command per bug class`,
					);
				}

				if (config.defects.forbidCheckPatterns.length > 0) {
					for (const entry of parsed.entries) {
						if (baselineIds.has(entry.id)) continue;
						const matched = config.defects.forbidCheckPatterns.find(({ pattern }) =>
							pattern.test(entry.check),
						);
						if (matched) {
							violations.push(
								`defect entry \`${entry.id}\` check matches forbidden pattern \`${matched.source}\` — ` +
									`use a fast targeted unit test in ${config.defects.registryPath} (full E2E already runs in completion gates)`,
							);
						}
					}
				}

				if (violations.length === 0) {
					const gateSet = new Set(
						(config.completion?.gates ?? []).map((g) => normalizeCommandWhitespace(g)),
					);
					const defectTree =
						config.completion?.reuseVerifiedTree && verifiedCommandTrees.size > 0
							? computeGateCacheKey(ctx.cwd)
							: undefined;
					const uniqueChecks: Array<{ check: string; ids: string[] }> = [];
					const byNormCheck = new Map<string, { check: string; ids: string[] }>();
					for (const entry of parsed.entries) {
						const norm = normalizeCommandWhitespace(entry.check);
						if (gateSet.has(norm)) continue;
						if (defectTree !== undefined && verifiedCommandTrees.get(norm) === defectTree) {
							continue;
						}
						const existing = byNormCheck.get(norm);
						if (existing) {
							existing.ids.push(entry.id);
						} else {
							const group = { check: entry.check, ids: [entry.id] };
							byNormCheck.set(norm, group);
							uniqueChecks.push(group);
						}
					}

					const results: Array<string | undefined> = new Array(uniqueChecks.length);
					const concurrency = Math.min(config.defects.maxConcurrency, uniqueChecks.length);
					let cursor = 0;
					const worker = async () => {
						while (cursor < uniqueChecks.length) {
							const idx = cursor;
							cursor += 1;
							const group = uniqueChecks[idx];
							const label =
								group.ids.length === 1 ? `\`${group.ids[0]}\`` : `\`${group.ids.join("`, `")}\``;
							const run = await runCommand(
								pi,
								ctx.cwd,
								group.check,
								config.defects.timeoutSeconds,
								ctx.signal,
							);
							if (run.error) {
								results[idx] = `defect check ${label} could not run: ${run.error}`;
							} else if (run.timedOut) {
								results[idx] = `defect check ${label} timed out after ${config.defects.timeoutSeconds}s`;
							} else if (run.exitCode !== 0) {
								results[idx] =
									`defect check ${label} is red (exit ${run.exitCode}):\n` +
									clipTail(run.output, 20, MAX_LINE_CHARS);
							}
						}
					};
					if (concurrency > 0) {
						await Promise.all(Array.from({ length: concurrency }, () => worker()));
					}
					for (const msg of results) {
						if (msg) violations.push(msg);
					}
				}
			}
		}

		if (violations.length > 0) {
			const result = getEnforcement(config).check(ctx.cwd, violations);
			if (!result) return undefined;
			return { entries: [...event.entries, ...result.entries], continue: result.continue };
		}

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
					violations.push(`gate \`${gate}\` timed out after ${config.completion.timeoutSeconds}s`);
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
				let newestWatchedMtime = 0;
				let newestWatchedPath = "";
				const watchGlobs = config.completion.evidenceWatch;
				if (watchGlobs && watchGlobs.length > 0) {
					for (const rel of walkWorkspaceFiles(ctx.cwd, { include: watchGlobs, sort: false })) {
						try {
							const mtime = statSync(join(ctx.cwd, rel)).mtimeMs;
							if (mtime > newestWatchedMtime) {
								newestWatchedMtime = mtime;
								newestWatchedPath = rel;
							}
						} catch {}
					}
				}
				for (const relativePath of config.completion.evidence) {
					const fullEvidencePath = join(ctx.cwd, relativePath);
					if (!existsSync(fullEvidencePath)) {
						violations.push(`required evidence is missing: ${relativePath}`);
						continue;
					}
					if (newestWatchedMtime > 0) {
						try {
							const evidenceMtime = statSync(fullEvidencePath).mtimeMs;
							if (evidenceMtime < newestWatchedMtime - 1000) {
								violations.push(
									`stale evidence ${relativePath}: older than modified watched file ${newestWatchedPath} — regenerate before finishing`,
								);
							}
						} catch {}
					}
				}
			}
		}

		const result = getEnforcement(config).check(ctx.cwd, violations, extra);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}
