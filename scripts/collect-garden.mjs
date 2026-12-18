#!/usr/bin/env node
/**
 * collect-garden.mjs — post-milestone rot telemetry (churn, marker delta, metrics).
 *
 * Usage:
 *   collect-garden.mjs <workspace> <out-json> [--base <git-ref>]
 *
 * Reads the `garden` section from <workspace>/harness-policy.json. Exits 0
 * quietly when no policy or no `garden` section is present. Writes JSON
 * directly to <out-json> so stale reports never accumulate in .harness/.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	clipTail,
	DEFAULT_IGNORE_DIRS,
	matchesAnyGlob,
	toRelativePosix,
} from "../pi-config/extensions/lib/verification.ts";

const DEFAULT_MARKERS = ["TODO", "FIXME", "HACK"];
const DEFAULT_TIMEOUT_SECONDS = 120;
const MAX_MARKER_FILES = 5000;
const MAX_TOP_FILES = 20;
const MAX_MARKER_FILES_REPORTED = 50;
const MAX_TAIL_LINES = 40;
const MAX_LINE_CHARS = 200;

function escapeRegExp(source) {
	return source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeFileName(name) {
	return name.replace(/[^a-zA-Z0-9._-]+/g, "-");
}

function gitText(workspace, args) {
	try {
		return execFileSync("git", args, {
			cwd: workspace,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return undefined;
	}
}

function normalizeRenamePath(rawPath) {
	if (/\{[^}]* => [^}]*\}/.test(rawPath)) {
		return rawPath.replace(/\{[^}]* => ([^}]*)\}/g, "$1");
	}
	if (rawPath.includes(" => ")) {
		return rawPath.replace(/^.* => /, "");
	}
	return rawPath;
}

function scanFiles(root, include) {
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
				const full = join(dir, entry.name);
				const rel = toRelativePosix(full, root);
				if (matchesAnyGlob(rel, include)) out.push(rel);
			}
		}
	};
	walk(root);
	return out;
}

function collectChurn(workspace, baseRef) {
	if (!baseRef) return null;
	const numstat = gitText(workspace, ["diff", "--numstat", baseRef]);
	if (numstat === undefined) return null;

	let filesChanged = 0;
	let linesAdded = 0;
	let linesRemoved = 0;
	let binaryFiles = 0;
	const perFile = [];

	for (const line of numstat.split("\n")) {
		if (line.trim() === "") continue;
		const parts = line.split("\t");
		if (parts.length < 3) continue;
		const addedRaw = parts[0];
		const removedRaw = parts[1];
		const path = normalizeRenamePath(parts.slice(2).join("\t"));
		const added = addedRaw === "-" ? 0 : Number.parseInt(addedRaw, 10);
		const removed = removedRaw === "-" ? 0 : Number.parseInt(removedRaw, 10);
		if (addedRaw === "-" || removedRaw === "-") binaryFiles += 1;
		const safeAdded = Number.isFinite(added) ? added : 0;
		const safeRemoved = Number.isFinite(removed) ? removed : 0;
		filesChanged += 1;
		linesAdded += safeAdded;
		linesRemoved += safeRemoved;
		perFile.push({ path, added: safeAdded, removed: safeRemoved });
	}

	const status = gitText(workspace, ["status", "--porcelain"]);
	const untracked =
		status === undefined
			? []
			: status
					.split("\n")
					.filter((line) => line.startsWith("?? "))
					.map((line) => line.slice(3).trim());

	perFile.sort((a, b) => b.added + b.removed - (a.added + a.removed));
	const head = gitText(workspace, ["rev-parse", "HEAD"])?.trim() || undefined;
	return {
		base: baseRef,
		head,
		filesChanged,
		linesAdded,
		linesRemoved,
		binaryFiles,
		untracked,
		topFiles: perFile.slice(0, MAX_TOP_FILES),
	};
}

function countMarkersInText(text, patterns, regexes) {
	const counts = Object.fromEntries(patterns.map((p) => [p, 0]));
	let total = 0;
	for (let i = 0; i < regexes.length; i += 1) {
		const matches = text.match(regexes[i]);
		if (matches) {
			counts[patterns[i]] += matches.length;
			total += matches.length;
		}
	}
	return { counts, total };
}

function collectMarkers(workspace, gardenConfig, baseRef) {
	const patterns = gardenConfig.markers.filter((p) => p !== "");
	if (patterns.length === 0) return null;

	const regexes = patterns.map((p) => new RegExp(`\\b${escapeRegExp(p)}\\b`, "g"));

	let files;
	const tracked = gitText(workspace, ["ls-files"]);
	if (tracked !== undefined) {
		const trackedSet = new Set(
			tracked
				.split("\n")
				.map((l) => l.trim())
				.filter((l) => l !== ""),
		);
		const status = gitText(workspace, ["status", "--porcelain"]);
		if (status !== undefined) {
			for (const line of status.split("\n")) {
				if (line.startsWith("?? ")) {
					const rel = line.slice(3).trim();
					if (rel) trackedSet.add(rel);
				}
			}
		}
		files = [...trackedSet].sort();
		if (gardenConfig.include) {
			files = files.filter((file) => matchesAnyGlob(file, gardenConfig.include));
		}
	} else if (gardenConfig.include) {
		files = scanFiles(workspace, gardenConfig.include);
	}

	if (files === undefined) return null;
	files = files.slice(0, MAX_MARKER_FILES);

	const byPattern = Object.fromEntries(patterns.map((p) => [p, 0]));
	const byFile = [];
	const currentByFile = new Map();
	let filesScanned = 0;
	let total = 0;

	for (const rel of files) {
		let text;
		try {
			text = readFileSync(join(workspace, rel), "utf8");
		} catch {
			continue;
		}
		filesScanned += 1;
		const { counts, total: fileTotal } = countMarkersInText(text, patterns, regexes);
		for (const p of patterns) byPattern[p] += counts[p];
		currentByFile.set(rel, { counts, total: fileTotal });
		if (fileTotal > 0) byFile.push({ path: rel, count: fileTotal });
		total += fileTotal;
	}
	byFile.sort((a, b) => b.count - a.count);

	let baselineTotal = null;
	let delta = null;
	let deltaByPattern = null;

	if (baseRef) {
		const nameStatus = gitText(workspace, ["diff", "--name-status", baseRef]);
		const status = gitText(workspace, ["status", "--porcelain"]);
		if (nameStatus !== undefined) {
			let deltaSum = 0;
			const deltaPatternMap = Object.fromEntries(patterns.map((p) => [p, 0]));
			const handledCurrentPaths = new Set();

			for (const line of nameStatus.split("\n")) {
				if (!line.trim()) continue;
				const cols = line.split("\t");
				const code = cols[0];
				const oldPath = cols[1];
				const newPath = code.startsWith("R") || code.startsWith("C") ? cols[2] : cols[1];

				const newIncluded =
					newPath && (!gardenConfig.include || matchesAnyGlob(newPath, gardenConfig.include));
				const oldIncluded =
					oldPath && (!gardenConfig.include || matchesAnyGlob(oldPath, gardenConfig.include));

				if (newIncluded && !code.startsWith("D")) {
					handledCurrentPaths.add(newPath);
					const cur = currentByFile.get(newPath);
					if (cur) {
						deltaSum += cur.total;
						for (const p of patterns) deltaPatternMap[p] += cur.counts[p];
					}
				}

				if (oldIncluded && !code.startsWith("A")) {
					const baseText = gitText(workspace, ["show", `${baseRef}:${oldPath}`]);
					if (baseText !== undefined) {
						const baseCounts = countMarkersInText(baseText, patterns, regexes);
						deltaSum -= baseCounts.total;
						for (const p of patterns) deltaPatternMap[p] -= baseCounts.counts[p];
					}
				}
			}

			if (status !== undefined) {
				for (const line of status.split("\n")) {
					if (!line.startsWith("?? ")) continue;
					const rel = line.slice(3).trim();
					if (!rel || handledCurrentPaths.has(rel)) continue;
					const cur = currentByFile.get(rel);
					if (cur) {
						deltaSum += cur.total;
						for (const p of patterns) deltaPatternMap[p] += cur.counts[p];
					}
				}
			}

			delta = deltaSum;
			baselineTotal = total - deltaSum;
			deltaByPattern = deltaPatternMap;
		}
	}

	return {
		patterns,
		filesScanned,
		total,
		baselineTotal,
		delta,
		byPattern,
		deltaByPattern,
		byFile: byFile.slice(0, MAX_MARKER_FILES_REPORTED),
	};
}

function runMetrics(workspace, outJson, gardenConfig) {
	const metricsDir = join(dirname(outJson), "garden-metrics");
	const reports = [];
	for (const metric of gardenConfig.metrics) {
		const start = Date.now();
		const res = spawnSync("bash", ["-lc", metric.command], {
			cwd: workspace,
			timeout: Math.max(1, Math.floor(gardenConfig.timeoutSeconds)) * 1000,
			maxBuffer: 8 * 1024 * 1024,
			encoding: "utf8",
		});
		const durationMs = Date.now() - start;
		const output = res.stderr ? `${res.stdout ?? ""}\n${res.stderr}` : (res.stdout ?? "");
		const timedOut = res.error?.code === "ETIMEDOUT" || res.signal === "SIGTERM";
		const error = res.error && !timedOut ? res.error.message : undefined;
		const exitCode = typeof res.status === "number" ? res.status : -1;

		const logName = `${sanitizeFileName(metric.name)}.log`;
		const logFull = join(metricsDir, logName);
		try {
			mkdirSync(metricsDir, { recursive: true });
			writeFileSync(logFull, output, "utf8");
		} catch {
			// Best-effort log write.
		}

		reports.push({
			name: metric.name,
			command: metric.command,
			mode: metric.mode,
			exitCode,
			durationMs,
			timedOut,
			error,
			outputTail: clipTail(output, MAX_TAIL_LINES, MAX_LINE_CHARS),
			logPath: `garden-metrics/${logName}`,
		});
	}
	return reports;
}

function parseArgs(argv) {
	let workspaceArg;
	let outJsonArg;
	let baseArg;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--base") {
			baseArg = argv[i + 1];
			if (!baseArg) return { error: "missing value for --base" };
			i += 1;
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else if (arg.startsWith("-")) {
			return { error: `unknown option: ${arg}` };
		} else if (!workspaceArg) {
			workspaceArg = arg;
		} else if (!outJsonArg) {
			outJsonArg = arg;
		} else {
			return { error: `unexpected argument: ${arg}` };
		}
	}
	if (!workspaceArg || !outJsonArg) {
		return { error: "Usage: collect-garden.mjs <workspace> <out-json> [--base <git-ref>]" };
	}
	return { workspaceArg, outJsonArg, baseArg };
}

function main(argv) {
	const parsed = parseArgs(argv);
	if (parsed.help) {
		console.log("Usage: collect-garden.mjs <workspace> <out-json> [--base <git-ref>]");
		return 0;
	}
	if (parsed.error) {
		console.error(parsed.error);
		return 2;
	}

	const workspace = resolve(parsed.workspaceArg);
	const outJson = resolve(parsed.outJsonArg);
	const policyPath = join(workspace, "harness-policy.json");
	if (!existsSync(policyPath)) return 0;

	let policy;
	try {
		policy = JSON.parse(readFileSync(policyPath, "utf8"));
	} catch {
		return 0;
	}
	if (policy === null || typeof policy !== "object" || Array.isArray(policy)) return 0;
	const gSection = policy.garden;
	if (gSection === null || typeof gSection !== "object" || Array.isArray(gSection)) return 0;

	const includeRaw = Array.isArray(gSection.include)
		? gSection.include.filter((v) => typeof v === "string" && v.trim() !== "")
		: [];
	const markersRaw = Array.isArray(gSection.markers)
		? gSection.markers.filter((v) => typeof v === "string" && v.trim() !== "")
		: [];
	const metrics = [];
	if (Array.isArray(gSection.metrics)) {
		for (const raw of gSection.metrics) {
			if (raw === null || typeof raw !== "object") continue;
			const name = typeof raw.name === "string" ? raw.name.trim() : "";
			const command = typeof raw.command === "string" ? raw.command.trim() : "";
			if (!name || !command) continue;
			metrics.push({
				name,
				command,
				mode: raw.mode === "blocking" ? "blocking" : "signal",
			});
		}
	}

	const gardenConfig = {
		include: includeRaw.length > 0 ? includeRaw : undefined,
		markers: markersRaw.length > 0 ? markersRaw : DEFAULT_MARKERS,
		churn: typeof gSection.churn === "boolean" ? gSection.churn : true,
		metrics,
		timeoutSeconds:
			typeof gSection.timeoutSeconds === "number" && Number.isFinite(gSection.timeoutSeconds)
				? gSection.timeoutSeconds
				: DEFAULT_TIMEOUT_SECONDS,
	};

	const baseRef = parsed.baseArg || gitText(workspace, ["rev-parse", "HEAD"])?.trim() || undefined;
	const report = {
		generatedAt: new Date().toISOString(),
		churn: gardenConfig.churn ? collectChurn(workspace, baseRef) : null,
		markers: collectMarkers(workspace, gardenConfig, baseRef),
		metrics: runMetrics(workspace, outJson, gardenConfig),
	};

	mkdirSync(dirname(outJson), { recursive: true });
	writeFileSync(outJson, `${JSON.stringify(report, null, 2)}\n`, "utf8");
	return 0;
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
