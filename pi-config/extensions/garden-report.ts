/**
 * Garden report — per-milestone rot telemetry.
 *
 * Generic mechanism, configured by the project's `garden` policy section
 * (docs/HARNESS-POLICY.md). At the settle boundary the harness builds a rot
 * report from three sources and writes it to the policy's log path:
 *
 * - churn: what this session changed (git numstat from the session's base
 *   commit, plus untracked files);
 * - markers: counts of the project's declared rot markers (TODO/FIXME-style)
 *   across the project's declared source globs;
 * - metrics: the project's declared metric commands (dead code, unused
 *   exports, …). Each metric is `signal` (telemetry only) or `blocking`
 *   (a failure is a completion violation) — which metrics exist, and which
 *   mode they run in, is configuration.
 *
 * The report is telemetry: it makes accumulated cruft visible to the
 * operator without blocking anything by default. `run-bench.sh` copies it
 * into the milestone bundle. With no policy file (or no `garden` section) the
 * mechanism stays disabled.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
	AgentBeforeSettleEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { getBoolean, getNumber, getString, getStringArray, getSection, loadPolicy } from "./lib/policy.ts";
import { createSettleEnforcement } from "./lib/settle.ts";
import { clipTail, matchesAnyGlob, runCommand, toRelativePosix } from "./lib/verification.ts";

const DEFAULT_TIMEOUT_SECONDS = 120;
const DEFAULT_MAX_CONTINUATIONS = 2;
const DEFAULT_MARKERS = ["TODO", "FIXME", "HACK"];
const MAX_MARKER_FILES = 5000;
const MAX_TOP_FILES = 20;
const MAX_MARKER_FILES_REPORTED = 50;
const MAX_TAIL_LINES = 40;
const MAX_LINE_CHARS = 200;

interface GardenMetric {
	name: string;
	command: string;
	/** "signal" = telemetry only; "blocking" = failure is a completion violation. */
	mode: "signal" | "blocking";
}

interface GardenConfig {
	include: string[] | undefined;
	markers: string[];
	churn: boolean;
	metrics: GardenMetric[];
	timeoutSeconds: number;
	maxContinuations: number;
	logPath: string;
	metricsLogDir: string;
	flagPath: string;
}

interface ChurnReport {
	base: string;
	head: string | undefined;
	filesChanged: number;
	linesAdded: number;
	linesRemoved: number;
	binaryFiles: number;
	untracked: string[];
	topFiles: { path: string; added: number; removed: number }[];
}

interface MarkersReport {
	patterns: string[];
	filesScanned: number;
	total: number;
	byPattern: Record<string, number>;
	byFile: { path: string; count: number }[];
}

interface MetricReport {
	name: string;
	command: string;
	mode: GardenMetric["mode"];
	exitCode: number;
	durationMs: number;
	timedOut: boolean;
	error: string | undefined;
	outputTail: string;
	logPath: string;
}

function escapeRegExp(source: string): string {
	return source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeFileName(name: string): string {
	return name.replace(/[^a-zA-Z0-9._-]+/g, "-");
}

/** Recursive fs scan filtered by include globs (fallback when git is absent). */
function scanFiles(root: string, include: string[]): string[] {
	const skipDirs = new Set(["node_modules", ".git", ".harness"]);
	const out: string[] = [];
	const walk = (dir: string): void => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (!skipDirs.has(entry.name)) walk(full);
			} else if (entry.isFile()) {
				const rel = toRelativePosix(full, root);
				if (matchesAnyGlob(rel, include)) out.push(rel);
			}
		}
	};
	walk(root);
	return out;
}

export default function (pi: ExtensionAPI) {
	let cached: GardenConfig | undefined;
	let disabledReason: string | undefined;
	let enforcement: ReturnType<typeof createSettleEnforcement> | undefined;
	/** HEAD at session start; churn is measured from here. */
	let baseCommit: string | undefined;

	function getConfig(cwd: string): GardenConfig | undefined {
		if (cached) return cached;
		if (disabledReason !== undefined) return undefined;
		const { policy, error, path } = loadPolicy(cwd);
		if (!policy) {
			disabledReason = error ?? "unusable policy";
			return undefined;
		}
		const section = getSection(policy, "garden");
		if (!section) {
			disabledReason = `no garden section in ${path}`;
			return undefined;
		}
		const metrics: GardenMetric[] = [];
		const rawMetrics = section.metrics;
		if (Array.isArray(rawMetrics)) {
			for (const raw of rawMetrics) {
				if (raw === null || typeof raw !== "object") continue;
				const record = raw as Record<string, unknown>;
				const name = typeof record.name === "string" ? record.name : "";
				const command = typeof record.command === "string" ? record.command : "";
				if (!name || !command) continue;
				metrics.push({
					name,
					command,
					mode: record.mode === "blocking" ? "blocking" : "signal",
				});
			}
		}
		cached = {
			include: getStringArray(section, "include"),
			markers: getStringArray(section, "markers") ?? DEFAULT_MARKERS,
			churn: getBoolean(section, "churn", true),
			metrics,
			timeoutSeconds: getNumber(section, "timeoutSeconds", DEFAULT_TIMEOUT_SECONDS),
			maxContinuations: getNumber(section, "maxContinuations", DEFAULT_MAX_CONTINUATIONS),
			logPath: getString(section, "logPath") ?? ".harness/garden.json",
			metricsLogDir: getString(section, "metricsLogDir") ?? ".harness/garden",
			flagPath: getString(section, "flagPath") ?? ".harness/garden-flagged.json",
		};
		return cached;
	}

	function getEnforcement(config: GardenConfig) {
		if (!enforcement) {
			enforcement = createSettleEnforcement({
				mechanism: "garden report",
				customType: "garden-report",
				maxContinuations: config.maxContinuations,
				flagPath: config.flagPath,
				remedy: ["Resolve the blocking garden metric(s), then finish."],
			});
		}
		return enforcement;
	}

	async function gitExec(ctx: ExtensionContext, args: string[]): Promise<string | undefined> {
		try {
			const result = await pi.exec("git", args, { cwd: ctx.cwd, signal: ctx.signal });
			if (result.code !== 0) return undefined;
			return result.stdout;
		} catch {
			return undefined;
		}
	}

	async function collectChurn(ctx: ExtensionContext, base: string): Promise<ChurnReport | null> {
		const numstat = await gitExec(ctx, ["diff", "--numstat", base]);
		if (numstat === undefined) return null;
		let filesChanged = 0;
		let linesAdded = 0;
		let linesRemoved = 0;
		let binaryFiles = 0;
		const perFile: { path: string; added: number; removed: number }[] = [];
		for (const line of numstat.split("\n")) {
			if (line.trim() === "") continue;
			const parts = line.split("\t");
			if (parts.length < 3) continue;
			const addedRaw = parts[0];
			const removedRaw = parts[1];
			// Rename paths ("src/{old => new}.ts") collapse to the new side.
			const path = parts.slice(2).join("\t").replace(/\{[^}]* => ([^}]*)\}/, "$1");
			const added = addedRaw === "-" ? 0 : Number.parseInt(addedRaw, 10);
			const removed = removedRaw === "-" ? 0 : Number.parseInt(removedRaw, 10);
			if (addedRaw === "-" || removedRaw === "-") binaryFiles += 1;
			filesChanged += 1;
			linesAdded += Number.isFinite(added) ? added : 0;
			linesRemoved += Number.isFinite(removed) ? removed : 0;
			perFile.push({ path, added: Number.isFinite(added) ? added : 0, removed: Number.isFinite(removed) ? removed : 0 });
		}
		const status = await gitExec(ctx, ["status", "--porcelain"]);
		const untracked =
			status === undefined
				? []
				: status
						.split("\n")
						.filter((line) => line.startsWith("?? "))
						.map((line) => line.slice(3).trim());
		perFile.sort((a, b) => b.added + b.removed - (a.added + a.removed));
		const head = (await gitExec(ctx, ["rev-parse", "HEAD"]))?.trim() || undefined;
		return {
			base,
			head,
			filesChanged,
			linesAdded,
			linesRemoved,
			binaryFiles,
			untracked,
			topFiles: perFile.slice(0, MAX_TOP_FILES),
		};
	}

	async function collectMarkers(ctx: ExtensionContext, config: GardenConfig): Promise<MarkersReport | null> {
		const patterns = config.markers.filter((pattern) => pattern !== "");
		if (patterns.length === 0) return null;

		let files: string[] | undefined;
		const tracked = await gitExec(ctx, ["ls-files"]);
		if (tracked !== undefined) {
			files = tracked.split("\n").map((line) => line.trim()).filter((line) => line !== "");
			if (config.include) {
				const include = config.include;
				files = files.filter((file) => matchesAnyGlob(file, include));
			}
		} else if (config.include) {
			files = scanFiles(ctx.cwd, config.include);
		}
		if (files === undefined) return null;
		files = files.slice(0, MAX_MARKER_FILES);

		const regexes = patterns.map((pattern) => new RegExp(`\\b${escapeRegExp(pattern)}\\b`, "g"));
		const byPattern: Record<string, number> = Object.fromEntries(patterns.map((pattern) => [pattern, 0]));
		const byFile: { path: string; count: number }[] = [];
		let filesScanned = 0;
		let total = 0;
		for (const rel of files) {
			let text: string;
			try {
				text = readFileSync(join(ctx.cwd, rel), "utf8");
			} catch {
				continue;
			}
			filesScanned += 1;
			let count = 0;
			for (let i = 0; i < regexes.length; i += 1) {
				const matches = text.match(regexes[i]);
				if (matches) {
					byPattern[patterns[i]] += matches.length;
					count += matches.length;
				}
			}
			if (count > 0) byFile.push({ path: rel, count });
			total += count;
		}
		byFile.sort((a, b) => b.count - a.count);
		return {
			patterns,
			filesScanned,
			total,
			byPattern,
			byFile: byFile.slice(0, MAX_MARKER_FILES_REPORTED),
		};
	}

	function writeMetricLog(cwd: string, config: GardenConfig, metric: GardenMetric, output: string): string {
		const relativePath = `${config.metricsLogDir}/${sanitizeFileName(metric.name)}.log`;
		try {
			const full = join(cwd, relativePath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(full, output, "utf8");
		} catch {
			// Metric logging is best-effort.
		}
		return relativePath;
	}

	pi.on("session_start", async (_event, ctx) => {
		enforcement?.reset();
		const config = getConfig(ctx.cwd);
		if (!config) {
			baseCommit = undefined;
			return;
		}
		baseCommit = (await gitExec(ctx, ["rev-parse", "HEAD"]))?.trim() || undefined;
	});

	pi.on("agent_before_settle", async (event: AgentBeforeSettleEvent, ctx: ExtensionContext) => {
		// Only a completed run produces a milestone-end garden report.
		if (event.outcome !== "completed") return undefined;
		const config = getConfig(ctx.cwd);
		if (!config) return undefined;

		const report: {
			generatedAt: string;
			churn: ChurnReport | null;
			markers: MarkersReport | null;
			metrics: MetricReport[];
		} = {
			generatedAt: new Date().toISOString(),
			churn: config.churn && baseCommit !== undefined ? await collectChurn(ctx, baseCommit) : null,
			markers: await collectMarkers(ctx, config),
			metrics: [],
		};

		const violations: string[] = [];
		for (const metric of config.metrics) {
			const run = await runCommand(pi, ctx.cwd, metric.command, config.timeoutSeconds, ctx.signal);
			const logPath = writeMetricLog(ctx.cwd, config, metric, run.output);
			report.metrics.push({
				name: metric.name,
				command: metric.command,
				mode: metric.mode,
				exitCode: run.exitCode,
				durationMs: run.durationMs,
				timedOut: run.timedOut,
				error: run.error,
				outputTail: clipTail(run.output, MAX_TAIL_LINES, MAX_LINE_CHARS),
				logPath,
			});
			if (metric.mode === "blocking") {
				if (run.error) {
					violations.push(`garden metric \`${metric.name}\` could not run: ${run.error}`);
				} else if (run.timedOut) {
					violations.push(`garden metric \`${metric.name}\` timed out after ${config.timeoutSeconds}s`);
				} else if (run.exitCode !== 0) {
					violations.push(
						`garden metric \`${metric.name}\` failed (blocking mode, exit ${run.exitCode}):\n` +
							clipTail(run.output, 20, MAX_LINE_CHARS),
					);
				}
			}
		}

		// Best-effort report write (telemetry must never break the settle).
		try {
			const full = join(ctx.cwd, config.logPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(full, `${JSON.stringify(report, null, 2)}\n`, "utf8");
		} catch {
			// Ignore: the settle verdict does not depend on the report file.
		}

		const result = getEnforcement(config).check(ctx.cwd, violations);
		if (!result) return undefined;
		return { entries: [...event.entries, ...result.entries], continue: result.continue };
	});
}