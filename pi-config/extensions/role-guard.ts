import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { createSettleEnforcement } from "./lib/settle.ts";
import {
	appendToolResultText,
	diffSnapshots,
	maskShellQuotedStrings,
	matchesAnyGlob,
	readGitHeadSha,
	snapshotMatchingFiles,
	splitShellPipelineStages,
	splitShellSegments,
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

const SHA40_RE = /^[0-9a-f]{40}$/;
const REVIEW_VERDICTS = new Set(["approve", "changes_requested", "inconclusive"]);
const REVIEW_SEVERITIES = new Set(["blocking", "suggestion"]);
const REVIEW_CATEGORIES = new Set(["correctness", "architecture", "tests", "resilience", "security"]);
const QA_VERDICTS = new Set(["pass", "fail", "inconclusive"]);
const QA_SEVERITIES = new Set(["blocking", "minor"]);

function splitCsv(raw: string | undefined): string[] {
	if (!raw) return [];
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s !== "");
}

const SHELL_EVAL_RE =
	/^(?:(?:[A-Z_][A-Z0-9_]*=\S+\s+)*)?(?:\S*\/)?(?:ba|z|da)?sh\b[^\n]*\s-[a-zA-Z]*c\s+(?:'([^']*)'|"([^"]*)")/;

function matchesForbiddenCommand(
	cmd: string,
	rules: { source: string; regex: RegExp }[],
	depth = 0,
): string | undefined {
	if (depth > 2) return undefined;
	for (const segment of splitShellSegments(cmd)) {
		for (const stage of splitShellPipelineStages(segment)) {
			const masked = maskShellQuotedStrings(stage);
			for (const rule of rules) {
				if (rule.regex.test(masked)) return rule.source;
			}
			const shellEval = SHELL_EVAL_RE.exec(stage);
			if (shellEval) {
				const inner = shellEval[1] ?? shellEval[2] ?? "";
				if (inner) {
					const innerMatch = matchesForbiddenCommand(inner, rules, depth + 1);
					if (innerMatch) return innerMatch;
				}
			}
		}
	}
	return undefined;
}

function parseForbidCommands(raw: string | undefined): { source: string; regex: RegExp }[] {
	if (!raw || raw.trim() === "") return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const rules: { source: string; regex: RegExp }[] = [];
	for (const item of parsed) {
		if (typeof item !== "string" || item.trim() === "") continue;
		try {
			rules.push({ source: item, regex: new RegExp(item) });
		} catch {}
	}
	return rules;
}

function checkAllowedKeys(
	obj: Record<string, unknown>,
	allowed: Set<string>,
	label: string,
	errors: string[],
): void {
	for (const key of Object.keys(obj)) {
		if (!allowed.has(key)) {
			errors.push(`${label}: unexpected property "${key}"`);
		}
	}
}

function checkNonEmptyString(
	obj: Record<string, unknown>,
	key: string,
	label: string,
	maxLen: number,
	errors: string[],
): string | undefined {
	const val = obj[key];
	if (typeof val !== "string" || val.trim() === "") {
		errors.push(`${label}.${key} must be a non-empty string`);
		return undefined;
	}
	if (val.length > maxLen) {
		errors.push(`${label}.${key} exceeds max length ${maxLen}`);
	}
	return val;
}

function checkStringArray(
	obj: Record<string, unknown>,
	key: string,
	label: string,
	minItems: number,
	maxItems: number,
	errors: string[],
): void {
	const val = obj[key];
	if (!Array.isArray(val)) {
		errors.push(`${label}.${key} must be an array of strings`);
		return;
	}
	if (val.length < minItems) {
		errors.push(`${label}.${key} must contain at least ${minItems} item(s)`);
	}
	if (val.length > maxItems) {
		errors.push(`${label}.${key} exceeds max ${maxItems} item(s)`);
	}
	for (let i = 0; i < val.length; i += 1) {
		if (typeof val[i] !== "string" || (val[i] as string).trim() === "") {
			errors.push(`${label}.${key}[${i}] must be a non-empty string`);
		}
	}
}

function validateCoverage(raw: unknown, label: string, errors: string[]): void {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
		errors.push(`${label}.coverage must be an object with examined and not_examined arrays`);
		return;
	}
	const cov = raw as Record<string, unknown>;
	checkAllowedKeys(cov, new Set(["examined", "not_examined"]), `${label}.coverage`, errors);
	checkStringArray(cov, "examined", `${label}.coverage`, 0, 200, errors);
	checkStringArray(cov, "not_examined", `${label}.coverage`, 0, 200, errors);
}

interface SchemaEnvelopeSpec {
	allowedTop: Set<string>;
	expectedRole: string;
	verdicts: Set<string>;
	verdictList: string;
	passVerdict: string;
	failVerdict: string;
	itemLabel: string;
}

function validateSchemaEnvelope(
	parsed: Record<string, unknown>,
	artifactPath: string,
	cwd: string,
	spec: SchemaEnvelopeSpec,
	errors: string[],
): string {
	const headSha = readGitHeadSha(cwd);
	checkAllowedKeys(parsed, spec.allowedTop, artifactPath, errors);
	if (parsed.schema_version !== 1) errors.push(`${artifactPath}.schema_version must be 1`);
	if (parsed.role !== spec.expectedRole) {
		errors.push(`${artifactPath}.role must be "${spec.expectedRole}"`);
	}
	if (typeof parsed.head_sha !== "string" || !SHA40_RE.test(parsed.head_sha)) {
		errors.push(`${artifactPath}.head_sha must be a 40-char lowercase hex commit SHA`);
	} else if (headSha && parsed.head_sha !== headSha) {
		errors.push(`${artifactPath}.head_sha (${parsed.head_sha}) does not match HEAD (${headSha})`);
	}
	const verdict = typeof parsed.verdict === "string" ? parsed.verdict : "";
	if (!spec.verdicts.has(verdict)) {
		errors.push(`${artifactPath}.verdict must be one of ${spec.verdictList}`);
	}
	checkNonEmptyString(parsed, "summary", artifactPath, 4000, errors);
	validateCoverage(parsed.coverage, artifactPath, errors);
	return verdict;
}

function checkVerdictBlockingConsistency(
	verdict: string,
	blockingCount: number,
	artifactPath: string,
	spec: SchemaEnvelopeSpec,
	errors: string[],
): void {
	if (verdict === spec.passVerdict && blockingCount > 0) {
		errors.push(
			`${artifactPath}: verdict "${spec.passVerdict}" is invalid with ${blockingCount} blocking ${spec.itemLabel}(s)`,
		);
	}
	if (verdict === spec.failVerdict && blockingCount === 0) {
		errors.push(
			`${artifactPath}: verdict "${spec.failVerdict}" requires at least 1 blocking ${spec.itemLabel}`,
		);
	}
}

const REVIEW_ENVELOPE: SchemaEnvelopeSpec = {
	allowedTop: new Set([
		"schema_version",
		"role",
		"head_sha",
		"verdict",
		"summary",
		"findings",
		"coverage",
	]),
	expectedRole: "code_review",
	verdicts: REVIEW_VERDICTS,
	verdictList: "approve, changes_requested, inconclusive",
	passVerdict: "approve",
	failVerdict: "changes_requested",
	itemLabel: "finding",
};

const QA_ENVELOPE: SchemaEnvelopeSpec = {
	allowedTop: new Set([
		"schema_version",
		"role",
		"head_sha",
		"verdict",
		"summary",
		"defects",
		"coverage",
		"artifacts",
	]),
	expectedRole: "exploratory_qa",
	verdicts: QA_VERDICTS,
	verdictList: "pass, fail, inconclusive",
	passVerdict: "pass",
	failVerdict: "fail",
	itemLabel: "defect",
};

function validateArtifactSchema(
	parsed: Record<string, unknown>,
	schema: string,
	artifactPath: string,
	cwd: string,
): string[] {
	const errors: string[] = [];

	if (schema === "code-review-v1") {
		const verdict = validateSchemaEnvelope(parsed, artifactPath, cwd, REVIEW_ENVELOPE, errors);
		let blockingCount = 0;
		if (!Array.isArray(parsed.findings)) {
			errors.push(`${artifactPath}.findings must be an array`);
		} else {
			if (parsed.findings.length > 100) errors.push(`${artifactPath}.findings exceeds max 100 items`);
			const allowedFinding = new Set([
				"id",
				"severity",
				"category",
				"location",
				"description",
				"evidence",
			]);
			for (let i = 0; i < parsed.findings.length; i += 1) {
				const rawF = parsed.findings[i];
				const fLabel = `${artifactPath}.findings[${i}]`;
				if (rawF === null || typeof rawF !== "object" || Array.isArray(rawF)) {
					errors.push(`${fLabel} must be an object`);
					continue;
				}
				const f = rawF as Record<string, unknown>;
				checkAllowedKeys(f, allowedFinding, fLabel, errors);
				checkNonEmptyString(f, "id", fLabel, 100, errors);
				if (typeof f.severity !== "string" || !REVIEW_SEVERITIES.has(f.severity)) {
					errors.push(`${fLabel}.severity must be blocking or suggestion`);
				} else if (f.severity === "blocking") {
					blockingCount += 1;
				}
				if (typeof f.category !== "string" || !REVIEW_CATEGORIES.has(f.category)) {
					errors.push(
						`${fLabel}.category must be one of correctness, architecture, tests, resilience, security`,
					);
				}
				checkNonEmptyString(f, "location", fLabel, 1000, errors);
				checkNonEmptyString(f, "description", fLabel, 4000, errors);
				checkNonEmptyString(f, "evidence", fLabel, 8000, errors);
			}
		}
		checkVerdictBlockingConsistency(verdict, blockingCount, artifactPath, REVIEW_ENVELOPE, errors);
		return errors;
	}

	if (schema === "qa-v1") {
		const verdict = validateSchemaEnvelope(parsed, artifactPath, cwd, QA_ENVELOPE, errors);
		checkStringArray(parsed, "artifacts", artifactPath, 0, 200, errors);
		let blockingCount = 0;
		if (!Array.isArray(parsed.defects)) {
			errors.push(`${artifactPath}.defects must be an array`);
		} else {
			if (parsed.defects.length > 100) errors.push(`${artifactPath}.defects exceeds max 100 items`);
			const allowedDefect = new Set([
				"id",
				"severity",
				"viewport",
				"symptom",
				"steps_to_reproduce",
				"expected",
				"observed",
				"evidence",
			]);
			for (let i = 0; i < parsed.defects.length; i += 1) {
				const rawD = parsed.defects[i];
				const dLabel = `${artifactPath}.defects[${i}]`;
				if (rawD === null || typeof rawD !== "object" || Array.isArray(rawD)) {
					errors.push(`${dLabel} must be an object`);
					continue;
				}
				const d = rawD as Record<string, unknown>;
				checkAllowedKeys(d, allowedDefect, dLabel, errors);
				checkNonEmptyString(d, "id", dLabel, 100, errors);
				if (typeof d.severity !== "string" || !QA_SEVERITIES.has(d.severity)) {
					errors.push(`${dLabel}.severity must be blocking or minor`);
				} else if (d.severity === "blocking") {
					blockingCount += 1;
				}
				if (
					d.viewport !== undefined &&
					(typeof d.viewport !== "string" || d.viewport.length > 100)
				) {
					errors.push(`${dLabel}.viewport must be a string <= 100 chars`);
				}
				checkNonEmptyString(d, "symptom", dLabel, 2000, errors);
				checkStringArray(d, "steps_to_reproduce", dLabel, 1, 50, errors);
				checkNonEmptyString(d, "expected", dLabel, 4000, errors);
				checkNonEmptyString(d, "observed", dLabel, 4000, errors);
				checkNonEmptyString(d, "evidence", dLabel, 4000, errors);
			}
		}
		checkVerdictBlockingConsistency(verdict, blockingCount, artifactPath, QA_ENVELOPE, errors);
		return errors;
	}

	return [`unknown HARNESS_ROLE_ARTIFACT_SCHEMA: ${schema}`];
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
		const artifactSchema = (process.env.HARNESS_ROLE_ARTIFACT_SCHEMA ?? "").trim() || undefined;
		const forbidCommands = parseForbidCommands(process.env.HARNESS_ROLE_FORBID_COMMANDS);
		const maxRaw = Number.parseInt(process.env.HARNESS_ROLE_MAX_CONTINUATIONS ?? "1", 10);
		const maxContinuations = Number.isFinite(maxRaw) && maxRaw >= 0 ? maxRaw : 1;
		return {
			role,
			allowlist,
			protectedGlobs,
			requiredArtifact,
			requiredJsonKeys,
			artifactSchema,
			forbidCommands,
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

		if (event.toolName === "bash") {
			const cmd = typeof event.input.command === "string" ? event.input.command : "";
			if (cmd && cfg.forbidCommands.length > 0) {
				const matchedSource = matchesForbiddenCommand(cmd, cfg.forbidCommands);
				if (matchedSource !== undefined) {
					return {
						block: true,
						reason:
							`Role guard (${cfg.role}): command blocked by role policy (matched \`${matchedSource}\`). ` +
							`Use static diff inspection, LSP tools, and targeted unit tests within this role.`,
					};
				}
			}
			if (cfg.protectedGlobs.length > 0) {
				const key =
					typeof event.toolCallId === "string" && event.toolCallId !== ""
						? event.toolCallId
						: FALLBACK_CALL_KEY;
				preSnapshots.set(key, snapshotMatchingFiles(ctx.cwd, cfg.protectedGlobs));
			}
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
		return appendToolResultText(event, note);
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
				} else if (cfg.artifactSchema || cfg.requiredJsonKeys.length > 0) {
					try {
						const parsed = JSON.parse(raw) as unknown;
						if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
							violations.push(`required artifact ${cfg.requiredArtifact} must be a JSON object`);
						} else {
							const record = parsed as Record<string, unknown>;
							if (cfg.artifactSchema) {
								violations.push(
									...validateArtifactSchema(record, cfg.artifactSchema, cfg.requiredArtifact, ctx.cwd),
								);
							} else {
								const missing = cfg.requiredJsonKeys.filter((k) => !(k in record));
								if (missing.length > 0) {
									violations.push(
										`required artifact ${cfg.requiredArtifact} is missing JSON key(s): ${missing.join(", ")}`,
									);
								}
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
