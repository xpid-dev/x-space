/**
 * Role guard — enforces scoped read-only / artifact-only permissions for
 * fresh-context multi-role sessions (RFC, RFC review, blind code review, QA).
 *
 * Inert unless `process.env.HARNESS_ROLE` is set. Generic across any
 * Node/Bun/TS/JS repository.
 *
 * Env contract:
 *   HARNESS_ROLE                  role label (e.g. rfc, rfc-review, code-review, qa)
 *   HARNESS_ROLE_WRITE_ALLOWLIST  comma-separated workspace-relative globs allowed for edit/write
 *   HARNESS_ROLE_PROTECTED_GLOBS  comma-separated globs guarded against bash mutations
 *   HARNESS_ROLE_REQUIRED_ARTIFACT workspace-relative file that must exist & be non-empty at settle
 *   HARNESS_ROLE_JSON_KEYS        optional comma-separated required top-level JSON keys
 *   HARNESS_ROLE_MAX_CONTINUATIONS max settle continuations (default 1)
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { createSettleEnforcement } from "./lib/settle.ts";
import {
	matchesAnyGlob,
	snapshotMatchingFiles,
	toRelativePosix,
} from "./lib/verification.ts";

const DEFAULT_PROTECTED_GLOBS = [
	"src/**",
	"tests/**",
	"package.json",
	"package-lock.json",
	"harness-policy.json",
	"defects.json",
];
const FALLBACK_CALL_KEY = "__default__";

function splitCsv(raw: string | undefined): string[] {
	if (!raw) return [];
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s !== "");
}

function diffSnapshots(before: Map<string, string>, after: Map<string, string>): string[] {
	const changed: string[] = [];
	for (const [path, sig] of after) {
		if (before.get(path) !== sig) changed.push(path);
	}
	return changed.sort();
}

export default function (pi: ExtensionAPI) {
	const preSnapshots = new Map<string, Map<string, string>>();
	const bashMutations = new Set<string>();
	let enforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	let enforcementKey = "";

	function readRoleConfig() {
		const role = (process.env.HARNESS_ROLE ?? "").trim();
		if (!role) return undefined;
		const allowlist = splitCsv(process.env.HARNESS_ROLE_WRITE_ALLOWLIST);
		const protectedEnv = splitCsv(process.env.HARNESS_ROLE_PROTECTED_GLOBS);
		const protectedGlobs = protectedEnv.length > 0 ? protectedEnv : DEFAULT_PROTECTED_GLOBS;
		const requiredArtifact = (process.env.HARNESS_ROLE_REQUIRED_ARTIFACT ?? "").trim() || undefined;
		const requiredJsonKeys = splitCsv(process.env.HARNESS_ROLE_JSON_KEYS);
		const maxRaw = Number.parseInt(process.env.HARNESS_ROLE_MAX_CONTINUATIONS ?? "1", 10);
		const maxContinuations = Number.isFinite(maxRaw) && maxRaw >= 0 ? maxRaw : 1;
		return {
			role,
			allowlist,
			protectedGlobs,
			requiredArtifact,
			requiredJsonKeys,
			maxContinuations,
		};
	}

	function getEnforcement(role: string, maxContinuations: number) {
		const key = `${role}:${maxContinuations}`;
		if (!enforcement || enforcementKey !== key) {
			enforcementKey = key;
			enforcement = createSettleEnforcement({
				mechanism: `role guard (${role})`,
				customType: "role-guard",
				maxContinuations,
				flagPath: `.harness/role-${role}-flagged.json`,
				remedy: [
					"Produce the required output artifact matching the requested format without modifying protected repository files.",
				],
			});
		}
		return enforcement;
	}

	pi.on("session_start", async () => {
		preSnapshots.clear();
		bashMutations.clear();
		const cfg = readRoleConfig();
		if (cfg) getEnforcement(cfg.role, cfg.maxContinuations).reset();
	});

	pi.on("session_shutdown", async () => {
		preSnapshots.clear();
	});

	pi.on("tool_call", async (event, ctx: ExtensionContext) => {
		const cfg = readRoleConfig();
		if (!cfg) return undefined;

		if (event.toolName === "edit" || event.toolName === "write") {
			const rawPath = event.input.path;
			if (typeof rawPath !== "string" || rawPath.trim() === "") {
				return {
					block: true,
					reason: `Role guard (${cfg.role}): missing target path for ${event.toolName}.`,
				};
			}
			const rel = toRelativePosix(rawPath, ctx.cwd);
			if (cfg.allowlist.length === 0 || !matchesAnyGlob(rel, cfg.allowlist)) {
				const allowedText = cfg.allowlist.length > 0 ? cfg.allowlist.join(", ") : "(none)";
				return {
					block: true,
					reason: `Role guard (${cfg.role}): read-only session may only write to ${allowedText} (blocked ${rel}).`,
				};
			}
			return undefined;
		}

		if (event.toolName === "bash" && cfg.protectedGlobs.length > 0) {
			const key =
				typeof event.toolCallId === "string" && event.toolCallId !== ""
					? event.toolCallId
					: FALLBACK_CALL_KEY;
			preSnapshots.set(key, snapshotMatchingFiles(ctx.cwd, cfg.protectedGlobs));
		}

		return undefined;
	});

	pi.on("tool_result", async (event, ctx: ExtensionContext) => {
		if (event.toolName !== "bash") return undefined;
		const cfg = readRoleConfig();
		if (!cfg) return undefined;

		const key =
			typeof event.toolCallId === "string" && event.toolCallId !== ""
				? event.toolCallId
				: FALLBACK_CALL_KEY;
		const before = preSnapshots.get(key);
		preSnapshots.delete(key);
		if (!before) return undefined;

		const after = snapshotMatchingFiles(ctx.cwd, cfg.protectedGlobs);
		const mutated = diffSnapshots(before, after);
		if (mutated.length === 0) return undefined;

		for (const file of mutated) bashMutations.add(file);
		const note =
			`[role guard] (${cfg.role}) shell command modified protected file(s): ` +
			`${mutated.slice(0, 8).join(", ")}${mutated.length > 8 ? ", …" : ""}. ` +
			`This session is read-only for repository source files — revert any unintended changes.`;
		const content = [...event.content, { type: "text" as const, text: `\n${note}` }];
		return event.structuredContent !== undefined
			? { content, structuredContent: event.structuredContent }
			: { content };
	});

	pi.on("agent_before_settle", async (event: AgentBeforeSettleEvent, ctx: ExtensionContext) => {
		if (event.outcome !== "completed") return undefined;
		const cfg = readRoleConfig();
		if (!cfg) return undefined;

		const violations: string[] = [];

		if (bashMutations.size > 0) {
			const list = [...bashMutations].sort();
			violations.push(
				`protected file(s) mutated via bash during ${cfg.role} role: ${list.slice(0, 10).join(", ")}${list.length > 10 ? ", …" : ""}`,
			);
		}

		if (cfg.requiredArtifact) {
			const full = join(ctx.cwd, cfg.requiredArtifact);
			if (!existsSync(full)) {
				violations.push(`required role artifact is missing: ${cfg.requiredArtifact}`);
			} else {
				let raw = "";
				try {
					raw = readFileSync(full, "utf8");
				} catch {
					violations.push(`required role artifact could not be read: ${cfg.requiredArtifact}`);
				}
				if (raw.trim() === "") {
					violations.push(`required role artifact is empty: ${cfg.requiredArtifact}`);
				} else if (cfg.requiredJsonKeys.length > 0) {
					try {
						const parsed = JSON.parse(raw) as unknown;
						if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
							violations.push(`required artifact ${cfg.requiredArtifact} must be a JSON object`);
						} else {
							const record = parsed as Record<string, unknown>;
							const missing = cfg.requiredJsonKeys.filter((k) => !(k in record));
							if (missing.length > 0) {
								violations.push(
									`required artifact ${cfg.requiredArtifact} is missing JSON key(s): ${missing.join(", ")}`,
								);
							}
						}
					} catch (err) {
						violations.push(
							`required artifact ${cfg.requiredArtifact} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
						);
					}
				}
			}
		}

		if (violations.length === 0) return undefined;
		const result = getEnforcement(cfg.role, cfg.maxContinuations).check(ctx.cwd, violations);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}
