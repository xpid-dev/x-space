#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getSection, getStringArray, loadPolicy } from "../pi-config/extensions/lib/policy.ts";
import { isEntrypointModule, matchesAnyGlob } from "../pi-config/extensions/lib/verification.ts";
import { collectProbeHardItems } from "./probe-runtime-ux.mjs";

function readJson(filePath) {
	try {
		return JSON.parse(readFileSync(filePath, "utf8"));
	} catch {
		return null;
	}
}

export function collectConsolidatedBlockers(workspace, milestone = "") {
	const review = readJson(join(workspace, ".harness/review.json"));
	const qa = readJson(join(workspace, ".harness/qa-report.json"));
	const probe = readJson(join(workspace, ".harness/qa-probe/report.json"));

	const reviewFindings = Array.isArray(review?.findings)
		? review.findings.filter((f) => f && f.severity === "blocking")
		: [];
	const qaDefects = Array.isArray(qa?.defects)
		? qa.defects.filter((d) => d && d.severity === "blocking")
		: [];
	const qaAdvisories = Array.isArray(qa?.defects)
		? qa.defects.filter((d) => d && d.severity === "minor")
		: [];
	const probeItems = Array.isArray(probe?.hardFailureItems)
		? probe.hardFailureItems
		: collectProbeHardItems(probe);

	const total = reviewFindings.length + qaDefects.length + probeItems.length;
	const reviewVerdict = typeof review?.verdict === "string" ? review.verdict : null;
	const qaVerdict = typeof qa?.verdict === "string" ? qa.verdict : null;

	const items = [
		...reviewFindings.map((f) => ({
			milestone,
			source: "code-review",
			id: f.id || "REV",
			location: f.location || "unknown",
			description: f.description || "",
			evidence: f.evidence || "",
		})),
		...qaDefects.map((d) => ({
			milestone,
			source: "qa",
			id: d.id || "QA",
			location: d.viewport || "all",
			description: d.symptom || "",
			evidence: d.evidence || "",
		})),
		...probeItems.map(({ briefLine: _b, ...item }) => ({ milestone, ...item })),
	];

	const advisories = qaAdvisories.slice(0, 15).map((d) => ({
		milestone,
		source: "qa",
		id: d.id || "QA",
		location: d.viewport || "all",
		description: d.symptom || "",
		evidence: d.evidence || "",
	}));

	return {
		summary: {
			blockingReview: reviewFindings.length,
			blockingQa: qaDefects.length,
			probeHard: probeItems.length,
			total,
			reviewVerdict,
			qaVerdict,
			inconclusive: reviewVerdict === "inconclusive" || qaVerdict === "inconclusive",
		},
		reviewFindings,
		qaDefects,
		probeHardLines: probeItems.map((item) => item.briefLine),
		items,
		advisories,
	};
}

function writeRemediationBrief(workspace, consolidated) {
	const { summary, reviewFindings, qaDefects, probeHardLines } = consolidated;
	if (summary.total <= 0) return;

	const lines = [
		"# Remediation Brief",
		"",
		`Blocking findings to fix: **${summary.total}** (codeReview=${summary.blockingReview}, qa=${summary.blockingQa}, runtimeProbe=${summary.probeHard})`,
		"",
	];
	if (reviewFindings.length > 0) {
		lines.push("## Blocking Code Review Findings");
		for (const f of reviewFindings) {
			lines.push(
				`- **${f.id || "REV"}** (${f.category || "issue"}) \`${f.location || "unknown"}\`: ${f.description || ""} — Evidence: ${f.evidence || "n/a"}`,
			);
		}
		lines.push("");
	}
	if (qaDefects.length > 0) {
		lines.push("## Blocking QA Defects");
		for (const d of qaDefects) {
			const rawSteps = Array.isArray(d.steps_to_reproduce)
				? d.steps_to_reproduce
				: Array.isArray(d.stepsToReproduce)
					? d.stepsToReproduce
					: [];
			const steps = rawSteps.join(" -> ");
			lines.push(
				`- **${d.id || "QA"}** [${d.viewport || "all"}]: ${d.symptom || ""} | Repro: ${steps} | Expected: ${d.expected || ""} | Observed: ${d.observed || ""} | Evidence: ${d.evidence || "n/a"}`,
			);
		}
		lines.push("");
	}
	if (probeHardLines.length > 0) {
		lines.push("## Hard Runtime Probe Failures");
		for (const item of probeHardLines.slice(0, 20)) {
			lines.push(`- ${item}`);
		}
		lines.push("");
	}
	lines.push("Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.");
	mkdirSync(join(workspace, ".harness"), { recursive: true });
	writeFileSync(join(workspace, ".harness/remediation-brief.md"), `${lines.join("\n")}\n`, "utf8");
}

export function collectProtectedConfigDiff(workspace, baseRef, globsOverride) {
	let globs = Array.isArray(globsOverride) ? globsOverride : [];
	if (!Array.isArray(globsOverride)) {
		const loaded = loadPolicy(workspace);
		const boundary = loaded.policy ? getSection(loaded.policy, "boundary") : undefined;
		globs = (boundary ? getStringArray(boundary, "protectedConfigGlobs") : undefined) ?? [];
	}
	if (globs.length === 0) return { range: "", changes: [] };

	const range = baseRef && baseRef.trim() ? `${baseRef.trim()}..HEAD` : "HEAD~1..HEAD";
	let raw = "";
	try {
		raw = execFileSync("git", ["diff", "--name-status", range], {
			cwd: workspace,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return { range, changes: [] };
	}

	const changes = [];
	for (const line of raw.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		const parts = trimmed.split("\t");
		const status = parts[0] || "";
		const path = (parts[parts.length - 1] || "").trim();
		const oldPath = parts.length >= 3 ? (parts[1] || "").trim() : "";
		if (!path) continue;
		if (matchesAnyGlob(path, globs) || (oldPath && matchesAnyGlob(oldPath, globs))) {
			changes.push({ status, path, ...(oldPath ? { oldPath } : {}) });
		}
	}
	return { range, changes };
}

export function formatProtectedConfigDiffNote(workspace, baseRef, globsOverride) {
	const { range, changes } = collectProtectedConfigDiff(workspace, baseRef, globsOverride);
	if (changes.length === 0) return "";
	const lines = [
		`Protected gate/config file(s) changed in \`${range}\` — audit each diff explicitly for weakened checks, scripts, or lint/type/test rules:`,
		...changes.map((c) =>
			c.oldPath ? `- \`${c.status}\` \`${c.oldPath}\` -> \`${c.path}\`` : `- \`${c.status}\` \`${c.path}\``,
		),
	];
	return lines.join("\n");
}

export function shouldRerunQaAfterRemediation({
	prevSummary,
	watchGlobs,
	preHead,
	postHead,
	changedFiles,
}) {
	const qaWasClean =
		Number(prevSummary?.blockingQa || 0) === 0 &&
		Number(prevSummary?.probeHard || 0) === 0 &&
		prevSummary?.qaVerdict === "pass";
	if (!qaWasClean) return true;
	if (preHead && postHead && preHead === postHead) return false;
	if (!Array.isArray(watchGlobs) || watchGlobs.length === 0) return true;
	return changedFiles.some((file) => matchesAnyGlob(file, watchGlobs));
}

function main(argv) {
	const [mode, workspaceArg, milestoneArg, totalArg] = argv;
	if (
		!workspaceArg ||
		(mode !== "brief" && mode !== "carry" && mode !== "config-diff" && mode !== "should-rerun-qa")
	) {
		console.error(
			"Usage: consolidate-blockers.mjs <brief <workspace> | carry <workspace> <milestone> <total> | config-diff <workspace> [baseRef] | should-rerun-qa <workspace> <summaryJson> <preHead> <postHead>>",
		);
		return 2;
	}
	const workspace = resolve(workspaceArg);
	if (mode === "should-rerun-qa") {
		const [, , summaryJson, preHead = "", postHead = ""] = argv;
		let prevSummary = {};
		try {
			prevSummary = JSON.parse(summaryJson || "{}");
		} catch {}
		const loaded = loadPolicy(workspace);
		const wf = loaded.policy ? getSection(loaded.policy, "workflow") : undefined;
		const qa = wf ? getSection(wf, "qa") : undefined;
		const watchGlobs = (qa ? getStringArray(qa, "watch") : undefined) ?? [];
		let changedFiles = [];
		if (preHead && postHead && preHead !== postHead) {
			try {
				changedFiles = execFileSync("git", ["diff", "--name-only", `${preHead}..${postHead}`], {
					cwd: workspace,
					encoding: "utf8",
					stdio: ["ignore", "pipe", "ignore"],
				})
					.split("\n")
					.map((s) => s.trim())
					.filter(Boolean);
			} catch {}
		}
		const rerun = shouldRerunQaAfterRemediation({
			prevSummary,
			watchGlobs,
			preHead,
			postHead,
			changedFiles,
		});
		console.log(rerun ? "true" : "false");
		return 0;
	}
	if (mode === "config-diff") {
		const note = formatProtectedConfigDiffNote(workspace, milestoneArg || "");
		if (note) console.log(note);
		return 0;
	}
	if (mode === "brief") {
		const consolidated = collectConsolidatedBlockers(workspace);
		writeRemediationBrief(workspace, consolidated);
		console.log(JSON.stringify(consolidated.summary));
		return 0;
	}

	const total = Number(totalArg);
	const outPath = join(workspace, ".harness/open-blockers.json");
	const advisoriesPath = join(workspace, ".harness/open-advisories.json");
	const milestone = String(milestoneArg ?? "").startsWith("m")
		? String(milestoneArg)
		: `m${milestoneArg}`;
	const consolidated = collectConsolidatedBlockers(workspace, milestone);

	if (consolidated.advisories.length > 0) {
		mkdirSync(join(workspace, ".harness"), { recursive: true });
		writeFileSync(
			advisoriesPath,
			`${JSON.stringify(
				{
					updatedAt: new Date().toISOString(),
					milestone,
					items: consolidated.advisories,
				},
				null,
				2,
			)}\n`,
			"utf8",
		);
	} else {
		try {
			unlinkSync(advisoriesPath);
		} catch {}
	}

	if (!Number.isFinite(total) || total <= 0) {
		try {
			unlinkSync(outPath);
		} catch {}
		return 0;
	}
	mkdirSync(join(workspace, ".harness"), { recursive: true });
	writeFileSync(
		outPath,
		`${JSON.stringify(
			{
				updatedAt: new Date().toISOString(),
				milestone,
				items: consolidated.items,
			},
			null,
			2,
		)}\n`,
		"utf8",
	);
	return 0;
}

if (isEntrypointModule(import.meta.url)) {
	process.exitCode = main(process.argv.slice(2));
}
