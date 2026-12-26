#!/usr/bin/env node
/**
 * check-ratchet.mjs — monotonic quality ratchet for Node/Bun/TS/JS repos.
 *
 * Generic mechanism, project configuration (docs/HARNESS-POLICY.md, `ratchet`
 * section). Measures declared metrics and prevents regressions past the
 * stored baseline (or `initialMax`), tightening the baseline whenever a
 * milestone improves a metric.
 *
 * Usage:
 *   check-ratchet.mjs <check|update> <workspace> [--policy <path>] [--json]
 *
 * Exit code: 0 when passing or disabled, 1 on ratchet regression, 2 on error.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	DEFAULT_IGNORE_DIRS,
	matchesAnyGlob,
	stripAnsi,
	toRelativePosix,
} from "../pi-config/extensions/lib/verification.ts";
import { stripJsCommentsOnly } from "./check-arch-boundaries.mjs";

const DEFAULT_BASELINE_PATH = ".harness/ratchet-baseline.json";
const DEFAULT_TIMEOUT_SECONDS = 120;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

function collectMatchingFiles(workspace, include, exclude) {
	const out = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!DEFAULT_IGNORE_DIRS.has(entry.name)) walk(join(dir, entry.name));
			} else if (entry.isFile()) {
				const rel = toRelativePosix(join(dir, entry.name), workspace);
				if (include.length > 0 && !matchesAnyGlob(rel, include)) continue;
				if (exclude.length > 0 && matchesAnyGlob(rel, exclude)) continue;
				out.push(rel);
			}
		}
	};
	walk(workspace);
	out.sort();
	return out;
}

function countMatches(text, regexes) {
	let total = 0;
	for (const re of regexes) {
		re.lastIndex = 0;
		const matches = text.match(re);
		if (matches) total += matches.length;
	}
	return total;
}

function toGlobalRegex(pattern) {
	return new RegExp(pattern, "g");
}

function measureCodePatternCount(workspace, metric) {
	const include = Array.isArray(metric.include) ? metric.include : ["**"];
	const exclude = Array.isArray(metric.exclude) ? metric.exclude : [];
	const codePatterns = (Array.isArray(metric.codePatterns) ? metric.codePatterns : []).map(toGlobalRegex);
	const rawPatterns = (Array.isArray(metric.rawPatterns) ? metric.rawPatterns : []).map(toGlobalRegex);
	if (Array.isArray(metric.patterns)) {
		const target = metric.stripComments === true ? codePatterns : rawPatterns;
		for (const p of metric.patterns) target.push(toGlobalRegex(p));
	}

	const files = collectMatchingFiles(workspace, include, exclude);
	let total = 0;
	const topFiles = [];

	for (const rel of files) {
		let text;
		try {
			text = readFileSync(join(workspace, rel), "utf8");
		} catch {
			continue;
		}
		let fileCount = 0;
		if (rawPatterns.length > 0) fileCount += countMatches(text, rawPatterns);
		if (codePatterns.length > 0) {
			const stripped = stripJsCommentsOnly(text);
			fileCount += countMatches(stripped, codePatterns);
		}
		if (fileCount > 0) {
			total += fileCount;
			topFiles.push({ file: rel, count: fileCount });
		}
	}

	topFiles.sort((a, b) => b.count - a.count);
	const detail =
		topFiles.length > 0
			? `top: ${topFiles
					.slice(0, 3)
					.map((f) => `${f.file}(${f.count})`)
					.join(", ")}`
			: "clean";
	return { value: total, detail };
}

function measureMaxFileLines(workspace, metric) {
	const include = Array.isArray(metric.include) ? metric.include : ["**"];
	const exclude = Array.isArray(metric.exclude) ? metric.exclude : [];
	const files = collectMatchingFiles(workspace, include, exclude);

	let maxLines = 0;
	let worstFile = "";
	for (const rel of files) {
		let text;
		try {
			text = readFileSync(join(workspace, rel), "utf8");
		} catch {
			continue;
		}
		if (text.length === 0) continue;
		const lines = text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
		if (lines > maxLines) {
			maxLines = lines;
			worstFile = rel;
		}
	}
	return { value: maxLines, detail: worstFile ? `worst: ${worstFile}` : "no files matched" };
}

function measureCommandNumber(workspace, metric) {
	const command = typeof metric.command === "string" ? metric.command.trim() : "";
	const regexSource = typeof metric.regex === "string" ? metric.regex : "";
	const group = typeof metric.group === "number" && Number.isInteger(metric.group) ? metric.group : 1;
	const missingValue =
		typeof metric.missingValue === "number" && Number.isFinite(metric.missingValue)
			? metric.missingValue
			: 0;
	const timeoutSeconds =
		typeof metric.timeoutSeconds === "number" && Number.isFinite(metric.timeoutSeconds)
			? metric.timeoutSeconds
			: DEFAULT_TIMEOUT_SECONDS;

	if (!command || !regexSource) {
		return { error: `metric '${metric.id}' requires command and regex` };
	}

	let regex;
	try {
		regex = new RegExp(regexSource, "m");
	} catch (err) {
		return { error: `metric '${metric.id}' has invalid regex: ${err.message}` };
	}

	const res = spawnSync("bash", ["-lc", command], {
		cwd: workspace,
		timeout: Math.max(1, Math.floor(timeoutSeconds)) * 1000,
		maxBuffer: MAX_OUTPUT_BYTES,
		encoding: "utf8",
	});
	if (res.error) {
		const reason =
			res.error.code === "ETIMEDOUT" ? `timed out after ${timeoutSeconds}s` : res.error.message;
		return { error: `metric '${metric.id}' command failed: ${reason}` };
	}
	if (res.signal === "SIGTERM") {
		return { error: `metric '${metric.id}' command timed out after ${timeoutSeconds}s` };
	}

	const output = stripAnsi(res.stderr ? `${res.stdout ?? ""}\n${res.stderr}` : (res.stdout ?? ""));
	const match = regex.exec(output);
	if (!match) {
		return { value: missingValue, detail: `no match (defaulted to ${missingValue})` };
	}
	const raw = match[group] ?? match[0];
	const num = Number.parseFloat(raw);
	if (!Number.isFinite(num)) {
		return { error: `metric '${metric.id}' captured non-numeric value ${JSON.stringify(raw)}` };
	}
	return { value: num, detail: `matched '${match[0].trim()}'` };
}

export function measureMetric(workspace, metric) {
	if (metric.kind === "code-pattern-count") return measureCodePatternCount(workspace, metric);
	if (metric.kind === "max-file-lines") return measureMaxFileLines(workspace, metric);
	if (metric.kind === "command-number-match") return measureCommandNumber(workspace, metric);
	return { error: `unknown ratchet metric kind: ${JSON.stringify(metric.kind)}` };
}

export function evaluateMetric({ metric, current, baselineValue }) {
	const direction = metric.direction === "gte" ? "gte" : "lte";
	const hasBaseline = typeof baselineValue === "number" && Number.isFinite(baselineValue);
	const hasInitial = typeof metric.initialMax === "number" && Number.isFinite(metric.initialMax);
	const hasSoftFloor = typeof metric.softFloor === "number" && Number.isFinite(metric.softFloor);
	const hasHardMax = typeof metric.hardMax === "number" && Number.isFinite(metric.hardMax);
	const hasHardMin = typeof metric.hardMin === "number" && Number.isFinite(metric.hardMin);

	let allowed = null;
	if (direction === "lte") {
		if (hasBaseline) {
			allowed = hasSoftFloor ? Math.max(baselineValue, metric.softFloor) : baselineValue;
		} else if (hasInitial) {
			allowed = hasSoftFloor ? Math.max(metric.initialMax, metric.softFloor) : metric.initialMax;
		}
		if (hasHardMax) {
			allowed = allowed === null ? metric.hardMax : Math.min(allowed, metric.hardMax);
		}
		const ok = allowed === null || current <= allowed;
		return { id: metric.id, direction, current, allowed, ok };
	}

	// gte direction
	if (hasBaseline) {
		allowed = hasSoftFloor ? Math.min(baselineValue, metric.softFloor) : baselineValue;
	} else if (hasInitial) {
		allowed = hasSoftFloor ? Math.min(metric.initialMax, metric.softFloor) : metric.initialMax;
	}
	if (hasHardMin) {
		allowed = allowed === null ? metric.hardMin : Math.max(allowed, metric.hardMin);
	}
	const ok = allowed === null || current >= allowed;
	return { id: metric.id, direction, current, allowed, ok };
}

export function computeNextBaselineValue({ metric, current, priorValue }) {
	const direction = metric.direction === "gte" ? "gte" : "lte";
	const hasPrior = typeof priorValue === "number" && Number.isFinite(priorValue);
	const hasInitial = typeof metric.initialMax === "number" && Number.isFinite(metric.initialMax);
	const hasHardMax = typeof metric.hardMax === "number" && Number.isFinite(metric.hardMax);
	const hasHardMin = typeof metric.hardMin === "number" && Number.isFinite(metric.hardMin);

	if (direction === "lte") {
		let next = hasPrior ? Math.min(priorValue, current) : hasInitial ? Math.min(current, metric.initialMax) : current;
		if (hasHardMax) next = Math.min(next, metric.hardMax);
		return next;
	}
	let next = hasPrior ? Math.max(priorValue, current) : hasInitial ? Math.max(current, metric.initialMax) : current;
	if (hasHardMin) next = Math.max(next, metric.hardMin);
	return next;
}

function loadBaseline(fullPath) {
	if (!existsSync(fullPath)) return {};
	try {
		const parsed = JSON.parse(readFileSync(fullPath, "utf8"));
		if (parsed && typeof parsed === "object" && parsed.metrics && typeof parsed.metrics === "object") {
			return parsed.metrics;
		}
	} catch {
		// treat corrupt baseline as empty on load
	}
	return {};
}

function parseArgs(argv) {
	let action;
	let workspaceArg;
	let policyArg;
	let json = false;

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--policy") {
			policyArg = argv[i + 1];
			if (!policyArg) return { error: "missing value for --policy" };
			i += 1;
		} else if (arg === "--json") {
			json = true;
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else if (arg.startsWith("-")) {
			return { error: `unknown option: ${arg}` };
		} else if (!action) {
			action = arg;
		} else if (!workspaceArg) {
			workspaceArg = arg;
		} else {
			return { error: `unexpected argument: ${arg}` };
		}
	}

	if (!action || !workspaceArg || (action !== "check" && action !== "update")) {
		return {
			error: "Usage: check-ratchet.mjs <check|update> <workspace> [--policy <path>] [--json]",
		};
	}
	return { action, workspaceArg, policyArg, json };
}

function main(argv) {
	const parsedArgs = parseArgs(argv);
	if (parsedArgs.help) {
		console.log("Usage: check-ratchet.mjs <check|update> <workspace> [--policy <path>] [--json]");
		return 0;
	}
	if (parsedArgs.error) {
		console.error(parsedArgs.error);
		return 2;
	}

	const workspace = resolve(parsedArgs.workspaceArg);
	const policyPath = parsedArgs.policyArg
		? resolve(parsedArgs.policyArg)
		: join(workspace, "harness-policy.json");

	let policyRaw;
	try {
		policyRaw = readFileSync(policyPath, "utf8");
	} catch (err) {
		if (err.code === "ENOENT" && !parsedArgs.policyArg) {
			console.log(`check-ratchet: no policy at ${policyPath} — disabled.`);
			return 0;
		}
		console.error(`error: cannot read policy ${policyPath}: ${err.message}`);
		return 2;
	}

	let policy;
	try {
		policy = JSON.parse(policyRaw);
	} catch (err) {
		console.error(`error: invalid policy ${policyPath}: ${err.message}`);
		return 2;
	}
	if (policy === null || typeof policy !== "object" || Array.isArray(policy)) {
		console.error(`error: policy ${policyPath} must be a JSON object`);
		return 2;
	}

	const section = policy.ratchet;
	if (section === null || typeof section !== "object" || Array.isArray(section)) {
		console.log("check-ratchet: no ratchet section in policy — disabled.");
		return 0;
	}

	const rawMetrics = Array.isArray(section.metrics) ? section.metrics : [];
	const metrics = rawMetrics.filter(
		(m) => m && typeof m === "object" && typeof m.id === "string" && m.id.trim() !== "",
	);
	if (metrics.length === 0) {
		console.log("check-ratchet: no ratchet.metrics declared — nothing to check.");
		return 0;
	}

	const baselineRel =
		typeof section.baselinePath === "string" && section.baselinePath.trim() !== ""
			? section.baselinePath.trim()
			: DEFAULT_BASELINE_PATH;
	const baselineFull = join(workspace, baselineRel);
	const priorMetrics = loadBaseline(baselineFull);

	const results = [];
	const errors = [];
	for (const metric of metrics) {
		let measured;
		try {
			measured = measureMetric(workspace, metric);
		} catch (err) {
			errors.push(`metric '${metric.id}' threw: ${err.message}`);
			continue;
		}
		if (measured.error) {
			errors.push(measured.error);
			continue;
		}
		const evaluation = evaluateMetric({
			metric,
			current: measured.value,
			baselineValue: priorMetrics[metric.id],
		});
		results.push({ ...evaluation, detail: measured.detail, metric });
	}

	if (errors.length > 0) {
		for (const e of errors) console.error(`error: ${e}`);
		return 2;
	}

	if (parsedArgs.action === "update") {
		const nextMetrics = { ...priorMetrics };
		const lastObserved = {};
		for (const r of results) {
			nextMetrics[r.id] = computeNextBaselineValue({
				metric: r.metric,
				current: r.current,
				priorValue: priorMetrics[r.id],
			});
			lastObserved[r.id] = r.current;
		}
		mkdirSync(dirname(baselineFull), { recursive: true });
		writeFileSync(
			baselineFull,
			`${JSON.stringify(
				{
					updatedAt: new Date().toISOString(),
					metrics: nextMetrics,
					lastObserved,
				},
				null,
				2,
			)}\n`,
			"utf8",
		);
		if (parsedArgs.json) {
			console.log(JSON.stringify({ baselinePath: baselineRel, metrics: nextMetrics, lastObserved }, null, 2));
		} else {
			for (const r of results) {
				console.log(`${r.id}: observed=${r.current} ceiling=${nextMetrics[r.id]} (${r.detail})`);
			}
		}
		return 0;
	}

	// check mode
	const violations = results.filter((r) => !r.ok);
	if (parsedArgs.json) {
		console.log(
			JSON.stringify(
				{
					baselinePath: baselineRel,
					results: results.map(({ metric: _m, ...rest }) => rest),
					violations: violations.map(({ metric: _m, ...rest }) => rest),
				},
				null,
				2,
			),
		);
	} else {
		for (const v of violations) {
			const op = v.direction === "gte" ? "below" : "exceeds";
			console.log(`${v.id}: ${v.current} ${op} ratchet ceiling ${v.allowed} (${v.detail})`);
		}
	}
	return violations.length > 0 ? 1 : 0;
}

const isEntrypoint = (() => {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
})();

if (isEntrypoint) {
	process.exitCode = main(process.argv.slice(2));
}
