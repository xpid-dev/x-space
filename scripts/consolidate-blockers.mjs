#!/usr/bin/env node
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isEntrypointModule } from "../pi-config/extensions/lib/verification.ts";

function readJson(filePath) {
	try {
		return JSON.parse(readFileSync(filePath, "utf8"));
	} catch {
		return null;
	}
}

function collectProbeHardItems(probe) {
	const items = [];
	if (!probe) return items;

	const push = (id, location, description, evidence, briefLine) => {
		items.push({ source: "runtime-probe", id, location, description, evidence, briefLine });
	};

	for (const e of probe.pageErrors || []) {
		push("PAGEERROR", e.viewport || "all", e.message || "", "", `pageerror [${e.viewport}]: ${e.message}`);
	}
	for (const e of probe.consoleErrors || []) {
		push(
			"CONSOLE_ERROR",
			e.viewport || "all",
			e.text || "",
			"",
			`console.error [${e.viewport}]: ${e.text}`,
		);
	}

	const pushAuditChecks = (vp, audit, contextLabel, briefSuffix, evidence) => {
		if (!audit) return;
		if (audit.horizontalOverflow) {
			push(
				"OVERFLOW",
				vp,
				`horizontal overflow ${contextLabel}`,
				"",
				`horizontal overflow [${vp}] ${briefSuffix}`,
			);
		}
		for (const o of audit.occludedControls || []) {
			push(
				"VISUAL_OCCLUSION",
				vp,
				`control "${o.label}" occluded by ${o.occluder} (alpha=${o.alpha})`,
				evidence,
				`visual occlusion [${vp}] ${briefSuffix}: "${o.label}" covered by ${o.occluder} (alpha=${o.alpha})`,
			);
		}
		if (probe.accessibilityMode === "blocking") {
			for (const v of audit.a11yViolations || []) {
				push(
					`A11Y_${v.id}`,
					vp,
					v.help || v.id,
					evidence,
					`a11y [${vp}] ${briefSuffix} (${v.id}): ${v.help || ""}`,
				);
			}
		}
	};

	for (const [vp, data] of Object.entries(probe.viewports || {})) {
		pushAuditChecks(vp, data?.initialAudit, "on initial load", "on initial load", "initial load");
		if (data?.reload?.audit?.horizontalOverflow) {
			push("OVERFLOW", vp, "horizontal overflow after reload", "", `horizontal overflow [${vp}] after reload`);
		}
		for (const o of data?.reload?.audit?.occludedControls || []) {
			push(
				"VISUAL_OCCLUSION",
				vp,
				`control "${o.label}" occluded by ${o.occluder} (alpha=${o.alpha})`,
				"after reload",
				`visual occlusion [${vp}] after reload: "${o.label}" covered by ${o.occluder} (alpha=${o.alpha})`,
			);
		}
		for (const s of data?.steps || []) {
			if (s?.audit?.horizontalOverflow) {
				push(
					"OVERFLOW",
					vp,
					`horizontal overflow after clicking "${s.label}"`,
					"",
					`horizontal overflow [${vp}] after clicking "${s.label}"`,
				);
			}
			if (s?.clickBlocked) {
				push(
					"BLOCKED_CLICK",
					vp,
					`blocked click on "${s.label}": ${s.clickBlocked}`,
					"",
					`blocked click [${vp}] on "${s.label}": ${s.clickBlocked}`,
				);
			}
			for (const o of s?.audit?.occludedControls || []) {
				push(
					"VISUAL_OCCLUSION",
					vp,
					`control "${o.label}" occluded by ${o.occluder} (alpha=${o.alpha})`,
					`after clicking "${s.label}"`,
					`visual occlusion [${vp}] after clicking "${s.label}": "${o.label}" covered by ${o.occluder} (alpha=${o.alpha})`,
				);
			}
		}
		for (const flow of data?.flows || []) {
			for (const s of flow?.steps || []) {
				if (s?.clickBlocked) {
					push(
						"BLOCKED_CLICK",
						vp,
						`blocked click in flow "${flow.name}" on "${s.label}": ${s.clickBlocked}`,
						"",
						`blocked click [${vp}] in flow "${flow.name}" on "${s.label}": ${s.clickBlocked}`,
					);
				}
				pushAuditChecks(
					vp,
					s?.audit,
					`in flow "${flow.name}" after "${s.label}"`,
					`in flow "${flow.name}" after "${s.label}"`,
					`flow ${flow.name} after "${s.label}"`,
				);
			}
		}
	}

	return items;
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
	const probeItems = collectProbeHardItems(probe);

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

function main(argv) {
	const [mode, workspaceArg, milestoneArg, totalArg] = argv;
	if (!workspaceArg || (mode !== "brief" && mode !== "carry")) {
		console.error(
			"Usage: consolidate-blockers.mjs <brief <workspace> | carry <workspace> <milestone> <total>>",
		);
		return 2;
	}
	const workspace = resolve(workspaceArg);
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
