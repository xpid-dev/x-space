#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { loadPolicy } from "../pi-config/extensions/lib/policy.ts";
import { isEntrypointModule, killProcessGroup } from "../pi-config/extensions/lib/verification.ts";

const DEFAULT_VIEWPORTS = [
	{ name: "desktop", width: 1440, height: 900, touch: false },
	{ name: "tablet", width: 768, height: 1024, touch: false },
	{ name: "mobile", width: 390, height: 844, touch: true },
];
const DEFAULT_READY_PATH = "/";
const DEFAULT_MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_MAX_ACTIONS = 6;
const DEFAULT_MAX_FILMSTRIP_PER_VIEWPORT = 3;
const DEFAULT_MAX_OVERLAP_RATIO = 0.25;
const DEFAULT_OUT_DIR = ".harness/qa-probe";
const DEFAULT_TIMEOUT_SECONDS = 180;
const READY_TIMEOUT_MS = 20_000;
const VALID_BLOCKING_CHECKS = new Set([
	"a11y",
	"undersizedTouch",
	"overlap",
	"dialogEscapeBlocked",
	"collapsedCanvas",
]);

function slugify(text) {
	return (
		String(text || "step")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 28) || "step"
	);
}

function getFreePort() {
	return new Promise((res, rej) => {
		const srv = createServer();
		srv.unref();
		srv.on("error", rej);
		srv.listen(0, "127.0.0.1", () => {
			const addr = srv.address();
			const port = typeof addr === "object" && addr ? addr.port : 0;
			srv.close((err) => (err ? rej(err) : res(port)));
		});
	});
}

async function waitForServer(url, timeoutMs = READY_TIMEOUT_MS) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(url);
			if (res.ok) return true;
		} catch {}
		await new Promise((r) => setTimeout(r, 200));
	}
	return false;
}

function isProcessGroupAlive(pid) {
	if (!pid || pid <= 0) return false;
	try {
		process.kill(-pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function stopServerProcessGroup(pid, graceMs = 250) {
	if (!pid || pid <= 0) return;
	killProcessGroup(pid, "SIGTERM");
	const deadline = Date.now() + graceMs;
	while (Date.now() < deadline && isProcessGroupAlive(pid)) {
		await new Promise((r) => setTimeout(r, 25));
	}
	if (isProcessGroupAlive(pid)) {
		killProcessGroup(pid, "SIGKILL");
	}
}

function loadChromium(workspace) {
	const require = createRequire(import.meta.url);
	const candidates = [
		resolve(workspace, "node_modules/playwright"),
		"/opt/starter-deps/node_modules/playwright",
	];
	let lastErr;
	for (const modPath of candidates) {
		try {
			const pw = require(modPath);
			if (pw?.chromium) return pw.chromium;
		} catch (err) {
			lastErr = err;
		}
	}
	throw new Error(
		`Playwright is unavailable in ${candidates.join(" or ")}: ${lastErr?.message ?? "not found"}`,
	);
}

function loadAxeSource(workspace) {
	const candidates = [
		resolve(workspace, "node_modules/axe-core/axe.min.js"),
		"/opt/starter-deps/node_modules/axe-core/axe.min.js",
	];
	for (const candidate of candidates) {
		try {
			return readFileSync(candidate, "utf8");
		} catch {}
	}
	return null;
}

function parseAccessibilityConfig(raw) {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return {
			enabled: false,
			impactLevels: ["critical", "serious"],
			mode: "signal",
			checkDialogEscape: false,
		};
	}
	const enabled = Boolean(raw.enabled);
	const impactLevels = Array.isArray(raw.impactLevels)
		? raw.impactLevels.filter((x) => typeof x === "string" && x.trim() !== "")
		: ["critical", "serious"];
	const mode = raw.mode === "blocking" ? "blocking" : "signal";
	const checkDialogEscape = Boolean(raw.checkDialogEscape);
	return {
		enabled,
		impactLevels: impactLevels.length > 0 ? impactLevels : ["critical", "serious"],
		mode,
		checkDialogEscape,
	};
}

async function runAxeAudit(page, axeSource, impactLevels) {
	if (!axeSource) return [];
	try {
		const hasAxe = await page.evaluate(() => Boolean(window.axe));
		if (!hasAxe) {
			await page.addScriptTag({ content: axeSource });
		}
		return await page.evaluate(async (impacts) => {
			if (!window.axe || typeof window.axe.run !== "function") return [];
			const allowed = new Set(impacts);
			const res = await window.axe.run(document, { resultTypes: ["violations"] });
			return (res.violations || [])
				.filter((v) => !v.impact || allowed.has(v.impact))
				.slice(0, 25)
				.map((v) => ({
					id: v.id,
					impact: v.impact || "unknown",
					help: String(v.help || "").slice(0, 120),
					nodesCount: Array.isArray(v.nodes) ? v.nodes.length : 0,
					sampleTargets: (v.nodes || [])
						.slice(0, 3)
						.map((n) => (Array.isArray(n.target) ? n.target.join(" ") : String(n.target || "")))
						.filter(Boolean),
				}));
		}, impactLevels);
	} catch {
		return [];
	}
}

export function parseBlockingChecks(raw, accessibilityMode = "signal") {
	const set = new Set();
	if (Array.isArray(raw)) {
		for (const item of raw) {
			if (typeof item === "string" && VALID_BLOCKING_CHECKS.has(item.trim())) {
				set.add(item.trim());
			}
		}
	}
	if (accessibilityMode === "blocking") {
		set.add("a11y");
	}
	return [...set];
}

export function collectProbeHardItems(probe) {
	const items = [];
	if (!probe) return items;

	const blockingSet = new Set(parseBlockingChecks(probe.blockingChecks, probe.accessibilityMode));
	const maxOverlapRatio =
		typeof probe.maxOverlapRatio === "number" &&
		Number.isFinite(probe.maxOverlapRatio) &&
		probe.maxOverlapRatio > 0
			? probe.maxOverlapRatio
			: DEFAULT_MAX_OVERLAP_RATIO;
	const minTouchPx =
		typeof probe.minTouchTargetPx === "number" && Number.isFinite(probe.minTouchTargetPx)
			? probe.minTouchTargetPx
			: DEFAULT_MIN_TOUCH_TARGET_PX;
	const seenDedup = new Set();

	const push = (id, location, description, evidence, briefLine, dedupKey) => {
		if (dedupKey) {
			if (seenDedup.has(dedupKey)) return;
			seenDedup.add(dedupKey);
		}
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
		if (blockingSet.has("a11y")) {
			for (const v of audit.a11yViolations || []) {
				push(
					`A11Y_${v.id}`,
					vp,
					v.help || v.id,
					evidence,
					`a11y [${vp}] ${briefSuffix} (${v.id}): ${v.help || ""}`,
					`a11y:${vp}:${v.id}`,
				);
			}
		}
		if (blockingSet.has("undersizedTouch")) {
			for (const t of audit.undersizedTouchTargets || []) {
				push(
					"UNDERSIZED_TOUCH",
					vp,
					`touch target "${t.label}" is ${t.width}x${t.height}px (< ${minTouchPx}px)`,
					evidence,
					`undersized touch target [${vp}] ${briefSuffix}: "${t.label}" (${t.width}x${t.height}px < ${minTouchPx}px)`,
					`touch:${vp}:${t.label}`,
				);
			}
		}
		if (blockingSet.has("overlap")) {
			for (const p of audit.overlappingControls || []) {
				const ratio = p?.overlapRatio === undefined ? 1 : Number(p.overlapRatio);
				if (!Number.isFinite(ratio) || ratio < maxOverlapRatio) continue;
				const pairKey = [String(p.a || ""), String(p.b || "")].sort().join("|");
				push(
					"CONTROL_OVERLAP",
					vp,
					`controls "${p.a}" and "${p.b}" overlap (ratio=${ratio})`,
					evidence,
					`overlapping controls [${vp}] ${briefSuffix}: "${p.a}" <-> "${p.b}" (ratio=${ratio})`,
					`overlap:${vp}:${pairKey}`,
				);
			}
		}
		if (blockingSet.has("collapsedCanvas")) {
			for (const c of audit.canvasHealth || []) {
				if (!c?.isCollapsed) continue;
				push(
					"COLLAPSED_CANVAS",
					vp,
					`canvas collapsed to ${c.rectW}x${c.rectH}px inside ${c.parentW}x${c.parentH}px container`,
					evidence,
					`collapsed canvas [${vp}] ${briefSuffix}: ${c.rectW}x${c.rectH}px in ${c.parentW}x${c.parentH}px`,
					`collapsedCanvas:${vp}`,
				);
			}
		}
	};

	for (const [vp, data] of Object.entries(probe.viewports || {})) {
		pushAuditChecks(vp, data?.initialAudit, "on initial load", "on initial load", "initial load");
		pushAuditChecks(vp, data?.reload?.audit, "after reload", "after reload", "after reload");
		for (const s of data?.steps || []) {
			if (s?.clickBlocked) {
				push(
					"BLOCKED_CLICK",
					vp,
					`blocked click on "${s.label}": ${s.clickBlocked}`,
					"",
					`blocked click [${vp}] on "${s.label}": ${s.clickBlocked}`,
				);
			}
			pushAuditChecks(
				vp,
				s?.audit,
				`after clicking "${s.label}"`,
				`after clicking "${s.label}"`,
				`after clicking "${s.label}"`,
			);
		}
		for (const flow of data?.flows || []) {
			if (
				blockingSet.has("dialogEscapeBlocked") &&
				flow?.dialogEscapeCheck?.hadOpenDialog &&
				flow.dialogEscapeCheck.dismissed === false
			) {
				push(
					"DIALOG_ESCAPE_BLOCKED",
					vp,
					`open dialog in flow "${flow.name}" did not dismiss on Escape`,
					`flow ${flow.name}`,
					`dialog Escape blocked [${vp}] in flow "${flow.name}"`,
					`dialogEsc:${vp}:${flow.name}`,
				);
			}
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

export function summarizeProbeReport(report) {
	const pageErrors = Array.isArray(report.pageErrors) ? report.pageErrors.length : 0;
	const consoleErrors = Array.isArray(report.consoleErrors) ? report.consoleErrors.length : 0;

	let horizontalOverflowCount = 0;
	let clickBlockedCount = 0;
	let occludedControlCount = 0;
	let offscreenControlCount = 0;
	let clippedCount = 0;
	let overlapCount = 0;
	let overlapBlockingCount = 0;
	let undersizedTouchCount = 0;
	let deadControlCount = 0;
	let blankCanvasCount = 0;
	let collapsedCanvasCount = 0;
	let a11yViolationCount = 0;
	let dialogEscapeBlockedCount = 0;
	const a11yRuleCounts = {};
	const accessibilityMode = report.accessibilityMode === "blocking" ? "blocking" : "signal";
	const blockingChecks = parseBlockingChecks(report.blockingChecks, accessibilityMode);
	const blockingSet = new Set(blockingChecks);
	const maxOverlapRatio =
		typeof report.maxOverlapRatio === "number" &&
		Number.isFinite(report.maxOverlapRatio) &&
		report.maxOverlapRatio > 0
			? report.maxOverlapRatio
			: DEFAULT_MAX_OVERLAP_RATIO;

	const perViewport = {};
	const viewports = report.viewports && typeof report.viewports === "object" ? report.viewports : {};

	for (const [name, vp] of Object.entries(viewports)) {
		const audits = [];
		const flowSteps = [];
		let vpDialogEscBlocked = 0;
		if (vp.initialAudit) audits.push(vp.initialAudit);
		for (const step of vp.steps ?? []) {
			if (step.audit) audits.push(step.audit);
			if (step.clickBlocked) clickBlockedCount += 1;
			if (step.deadControl) deadControlCount += 1;
		}
		for (const flow of vp.flows ?? []) {
			if (flow.dialogEscapeCheck?.hadOpenDialog && flow.dialogEscapeCheck.dismissed === false) {
				vpDialogEscBlocked += 1;
			}
			for (const step of flow.steps ?? []) {
				flowSteps.push(step);
				if (step.audit) audits.push(step.audit);
				if (step.clickBlocked) clickBlockedCount += 1;
			}
		}
		if (vp.reload?.audit) audits.push(vp.reload.audit);

		let vpOverflow = 0;
		let vpOccluded = 0;
		let vpOffscreen = 0;
		let vpClipped = 0;
		let vpOverlap = 0;
		let vpOverlapBlocking = 0;
		let vpTouch = 0;
		let vpBlankCanvas = 0;
		let vpCollapsedCanvas = 0;
		const vpA11yRules = new Set();
		const vpBlocked =
			(vp.steps ?? []).filter((s) => s.clickBlocked).length +
			flowSteps.filter((s) => s.clickBlocked).length;
		const vpDead = (vp.steps ?? []).filter((s) => s.deadControl).length;

		for (const audit of audits) {
			if (audit.horizontalOverflow) vpOverflow += 1;
			vpOccluded = Math.max(vpOccluded, (audit.occludedControls ?? []).length);
			vpOffscreen = Math.max(vpOffscreen, (audit.offscreenControls ?? []).length);
			vpClipped = Math.max(vpClipped, (audit.clippedElements ?? []).length);
			const overlaps = audit.overlappingControls ?? [];
			vpOverlap = Math.max(vpOverlap, overlaps.length);
			const blockingOverlaps = overlaps.filter((p) => {
				const ratio = p?.overlapRatio === undefined ? 1 : Number(p.overlapRatio);
				return Number.isFinite(ratio) && ratio >= maxOverlapRatio;
			});
			vpOverlapBlocking = Math.max(vpOverlapBlocking, blockingOverlaps.length);
			vpTouch = Math.max(vpTouch, (audit.undersizedTouchTargets ?? []).length);
			vpBlankCanvas = Math.max(
				vpBlankCanvas,
				(audit.canvasHealth ?? []).filter((c) => c.isBlank).length,
			);
			vpCollapsedCanvas = Math.max(
				vpCollapsedCanvas,
				(audit.canvasHealth ?? []).filter((c) => c.isCollapsed).length,
			);
			for (const v of audit.a11yViolations ?? []) {
				if (!v || !v.id) continue;
				vpA11yRules.add(v.id);
				a11yRuleCounts[v.id] = (a11yRuleCounts[v.id] ?? 0) + (Number(v.nodesCount) || 1);
			}
		}

		const vpA11yCount = vpA11yRules.size;
		horizontalOverflowCount += vpOverflow;
		occludedControlCount += vpOccluded;
		offscreenControlCount += vpOffscreen;
		clippedCount += vpClipped;
		overlapCount += vpOverlap;
		overlapBlockingCount += vpOverlapBlocking;
		undersizedTouchCount += vpTouch;
		blankCanvasCount += vpBlankCanvas;
		collapsedCanvasCount += vpCollapsedCanvas;
		a11yViolationCount += vpA11yCount;
		dialogEscapeBlockedCount += vpDialogEscBlocked;

		perViewport[name] = {
			horizontalOverflowChecks: vpOverflow,
			clickBlocked: vpBlocked,
			maxOccludedControls: vpOccluded,
			deadControls: vpDead,
			maxOffscreenControls: vpOffscreen,
			maxClippedElements: vpClipped,
			maxOverlappingControls: vpOverlap,
			maxBlockingOverlappingControls: vpOverlapBlocking,
			maxUndersizedTouchTargets: vpTouch,
			maxBlankCanvases: vpBlankCanvas,
			maxCollapsedCanvases: vpCollapsedCanvas,
			a11yRules: vpA11yCount,
			dialogEscapeBlocked: vpDialogEscBlocked,
			filmstripCount: (vp.filmstrip ?? []).length,
			reloadOk: vp.reload?.ok !== false,
		};
	}

	const a11yBlocking = blockingSet.has("a11y") ? a11yViolationCount : 0;
	const touchBlocking = blockingSet.has("undersizedTouch") ? undersizedTouchCount : 0;
	const overlapBlocking = blockingSet.has("overlap") ? overlapBlockingCount : 0;
	const dialogEscapeBlocking = blockingSet.has("dialogEscapeBlocked")
		? dialogEscapeBlockedCount
		: 0;
	const collapsedCanvasBlocking = blockingSet.has("collapsedCanvas") ? collapsedCanvasCount : 0;
	const hardFailures =
		pageErrors +
		consoleErrors +
		horizontalOverflowCount +
		clickBlockedCount +
		occludedControlCount +
		a11yBlocking +
		touchBlocking +
		overlapBlocking +
		dialogEscapeBlocking +
		collapsedCanvasBlocking;
	const advisories =
		offscreenControlCount +
		clippedCount +
		(blockingSet.has("overlap") ? Math.max(0, overlapCount - overlapBlocking) : overlapCount) +
		(blockingSet.has("undersizedTouch") ? 0 : undersizedTouchCount) +
		deadControlCount +
		blankCanvasCount +
		(blockingSet.has("collapsedCanvas") ? 0 : collapsedCanvasCount) +
		(blockingSet.has("a11y") ? 0 : a11yViolationCount) +
		(blockingSet.has("dialogEscapeBlocked") ? 0 : dialogEscapeBlockedCount);

	return {
		hardFailures,
		advisories,
		blockingChecks,
		maxOverlapRatio,
		a11yViolationCount,
		a11yRuleCounts,
		a11yBlocking,
		touchBlocking,
		overlapBlocking,
		dialogEscapeBlocking,
		collapsedCanvasBlocking,
		dialogEscapeBlockedCount,
		counts: {
			pageErrors,
			consoleErrors,
			horizontalOverflowCount,
			clickBlockedCount,
			occludedControlCount,
			offscreenControlCount,
			clippedCount,
			overlapCount,
			overlapBlockingCount,
			undersizedTouchCount,
			deadControlCount,
			blankCanvasCount,
			collapsedCanvasCount,
			a11yViolationCount,
			dialogEscapeBlockedCount,
		},
		perViewport,
	};
}

export function formatProbeHardFailureLines(items, outDir, maxLines = 20) {
	if (!Array.isArray(items) || items.length === 0) return [];
	const lines = items.slice(0, maxLines).map((item) => {
		const text =
			typeof item?.briefLine === "string" && item.briefLine.trim() !== ""
				? item.briefLine.trim()
				: `[${item?.id ?? "HARD"}] ${item?.location ?? "all"}: ${item?.description ?? ""}`;
		return `  - ${text}`;
	});
	if (items.length > maxLines) {
		lines.push(
			`  - ... (${items.length - maxLines} more in ${outDir ? join(outDir, "summary.md") : "summary.md"})`,
		);
	}
	return lines;
}

export function formatProbeSummaryMd(report) {
	const summary = report.summary ?? summarizeProbeReport(report);
	const c = summary.counts;
	const extraHardParts = [];
	if (summary.a11yBlocking) extraHardParts.push(`a11yBlocking=${summary.a11yBlocking}`);
	if (summary.touchBlocking) extraHardParts.push(`touchBlocking=${summary.touchBlocking}`);
	if (summary.overlapBlocking) extraHardParts.push(`overlapBlocking=${summary.overlapBlocking}`);
	if (summary.dialogEscapeBlocking) {
		extraHardParts.push(`dialogEscapeBlocking=${summary.dialogEscapeBlocking}`);
	}
	if (summary.collapsedCanvasBlocking) {
		extraHardParts.push(`collapsedCanvasBlocking=${summary.collapsedCanvasBlocking}`);
	}
	const extraHardSuffix = extraHardParts.length > 0 ? `, ${extraHardParts.join(", ")}` : "";
	const lines = [
		"# Runtime UX Probe Summary",
		"",
		`- Hard failures: **${summary.hardFailures}** (pageErrors=${c.pageErrors}, consoleErrors=${c.consoleErrors}, horizontalOverflow=${c.horizontalOverflowCount}, clickBlocked=${c.clickBlockedCount}, occluded=${c.occludedControlCount ?? 0}${extraHardSuffix})`,
		`- Advisories: **${summary.advisories}** (offscreen=${c.offscreenControlCount}, clipped=${c.clippedCount}, overlap=${c.overlapCount}, touch<${report.minTouchTargetPx ?? DEFAULT_MIN_TOUCH_TARGET_PX}px=${c.undersizedTouchCount}, deadControls=${c.deadControlCount}, blankCanvas=${c.blankCanvasCount}, collapsedCanvas=${c.collapsedCanvasCount ?? 0}, a11y=${c.a11yViolationCount ?? 0}, dialogEscapeBlocked=${c.dialogEscapeBlockedCount ?? 0})`,
		"",
	];

	if (report.pageErrors?.length) {
		lines.push("## Page Errors");
		for (const e of report.pageErrors.slice(0, 8)) {
			lines.push(`- [${e.viewport}] ${e.message}`);
		}
		lines.push("");
	}

	if (report.consoleErrors?.length) {
		lines.push("## Console Errors");
		for (const e of report.consoleErrors.slice(0, 8)) {
			lines.push(`- [${e.viewport}] ${e.text}`);
		}
		lines.push("");
	}

	if ((summary.a11yViolationCount ?? 0) > 0 || (summary.dialogEscapeBlockedCount ?? 0) > 0) {
		lines.push(`## Accessibility (axe-core, mode=${report.accessibilityMode ?? "signal"})`);
		for (const [ruleId, count] of Object.entries(summary.a11yRuleCounts ?? {}).slice(0, 10)) {
			lines.push(`- \`${ruleId}\`: ${count} node(s)`);
		}
		if ((summary.dialogEscapeBlockedCount ?? 0) > 0) {
			lines.push(`- Dialog Escape blocked: ${summary.dialogEscapeBlockedCount} flow(s)`);
		}
		lines.push("");
	}

	if (report.warnings?.length) {
		lines.push("## Probe Warnings");
		for (const w of report.warnings.slice(0, 6)) {
			lines.push(`- ${w}`);
		}
		lines.push("");
	}

	lines.push("## Viewports");
	for (const [name, vp] of Object.entries(report.viewports ?? {})) {
		const stats = summary.perViewport?.[name] ?? {};
		lines.push(
			`### ${name} (${vp.width}x${vp.height}${vp.touch ? ", touch" : ""})`,
			`- Overflow hits: ${stats.horizontalOverflowChecks ?? 0}, blocked clicks: ${stats.clickBlocked ?? 0}, occluded: ${stats.maxOccludedControls ?? 0}, dead controls: ${stats.deadControls ?? 0}, clipped: ${stats.maxClippedElements ?? 0}, overlaps: ${stats.maxOverlappingControls ?? 0}, undersized touch: ${stats.maxUndersizedTouchTargets ?? 0}, blank canvas: ${stats.maxBlankCanvases ?? 0}, collapsed canvas: ${stats.maxCollapsedCanvases ?? 0}, reload OK: ${stats.reloadOk}`,
		);

		const notes = [];
		for (const step of vp.steps ?? []) {
			if (step.clickBlocked) notes.push(`  - clickBlocked on "${step.label}": ${step.clickBlocked}`);
			if (step.deadControl) notes.push(`  - deadControl on "${step.label}" (no visible/DOM change)`);
		}
		for (const flow of vp.flows ?? []) {
			for (const step of flow.steps ?? []) {
				if (step.clickBlocked) {
					notes.push(`  - flow "${flow.name}" clickBlocked on "${step.label}": ${step.clickBlocked}`);
				}
				const collapsed = (step.audit?.canvasHealth ?? []).find((ch) => ch.isCollapsed);
				if (collapsed) {
					notes.push(
						`  - flow "${flow.name}" collapsed canvas (${collapsed.rectW}x${collapsed.rectH}px in ${collapsed.parentW}x${collapsed.parentH}px)`,
					);
				}
				const occluded = (step.audit?.occludedControls ?? [])[0];
				if (occluded) {
					notes.push(
						`  - flow "${flow.name}" occluded: "${occluded.label}" covered by ${occluded.occluder} (alpha=${occluded.alpha})`,
					);
				}
			}
		}
		const initial = vp.initialAudit;
		if (initial?.occludedControls?.length) {
			const o = initial.occludedControls[0];
			notes.push(`  - occluded: "${o.label}" covered by ${o.occluder} (alpha=${o.alpha})`);
		}
		if (initial?.clippedElements?.length) {
			const sample = initial.clippedElements[0];
			notes.push(`  - clipped: <${sample.tag}> "${sample.text}" (${sample.scrollW}x${sample.scrollH} in ${sample.clientW}x${sample.clientH})`);
		}
		if (initial?.overlappingControls?.length) {
			const pair = initial.overlappingControls[0];
			notes.push(`  - overlap: "${pair.a}" <-> "${pair.b}"`);
		}
		if (initial?.undersizedTouchTargets?.length) {
			const t = initial.undersizedTouchTargets[0];
			notes.push(`  - touch target: "${t.label}" (${t.width}x${t.height}px)`);
		}
		if (initial?.canvasHealth?.some((ch) => ch.isBlank)) {
			notes.push("  - blank canvas detected on initial load");
		}
		if (notes.length > 0) lines.push(...notes.slice(0, 8));

		if (vp.filmstrip?.length) {
			lines.push(`- Filmstrip: ${vp.filmstrip.map((p) => `\`${p}\``).join(", ")}`);
		}
		lines.push("");
	}

	return `${lines.slice(0, 118).join("\n")}\n`;
}

async function runSpatialAudit(page, { isTouch, minTouchTargetPx }) {
	return page.evaluate(
		({ touch, minTouch }) => {
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			const horizontalOverflow = document.documentElement.scrollWidth > vw + 2;

			const isVisible = (el) => {
				const style = window.getComputedStyle(el);
				if (
					style.display === "none" ||
					style.visibility === "hidden" ||
					Number.parseFloat(style.opacity) === 0
				) {
					return false;
				}
				const rect = el.getBoundingClientRect();
				return rect.width > 1 && rect.height > 1;
			};

			const labelOf = (el) => {
				const aria = el.getAttribute("aria-label") || "";
				const txt = (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ");
				return (aria || txt || el.tagName.toLowerCase()).slice(0, 48);
			};

			const clippedElements = [];
			for (const el of document.querySelectorAll("*")) {
				if (clippedElements.length >= 10) break;
				if (!isVisible(el)) continue;
				const style = window.getComputedStyle(el);
				const clipX = style.overflowX === "hidden" || style.overflowX === "clip";
				const clipY = style.overflowY === "hidden" || style.overflowY === "clip";
				if (!clipX && !clipY) continue;
				const rect = el.getBoundingClientRect();
				if (rect.width <= 4 || rect.height <= 4) continue;
				const text = (el.innerText || "").trim();
				if (!text) continue;
				const overX = clipX && el.scrollWidth > el.clientWidth + 3;
				const overY = clipY && el.scrollHeight > el.clientHeight + 3;
				if (!overX && !overY) continue;
				clippedElements.push({
					tag: el.tagName.toLowerCase(),
					text: text.replace(/\s+/g, " ").slice(0, 48),
					clientW: el.clientWidth,
					clientH: el.clientHeight,
					scrollW: el.scrollWidth,
					scrollH: el.scrollHeight,
				});
			}

			const interactiveSelector =
				'button, a[href], input:not([type="hidden"]), select, [role="button"]';
			const controls = [];
			for (const el of document.querySelectorAll(interactiveSelector)) {
				if (!isVisible(el)) continue;
				const rect = el.getBoundingClientRect();
				controls.push({ el, rect, label: labelOf(el) });
			}

			const offscreenControls = [];
			for (const c of controls) {
				if (offscreenControls.length >= 10) break;
				if (c.rect.right > vw + 2 || c.rect.left < -2) {
					offscreenControls.push({
						label: c.label,
						left: Math.round(c.rect.left),
						right: Math.round(c.rect.right),
						viewportWidth: vw,
					});
				}
			}

			const overlappingControls = [];
			for (let i = 0; i < controls.length && overlappingControls.length < 10; i += 1) {
				for (let j = i + 1; j < controls.length && overlappingControls.length < 10; j += 1) {
					const a = controls[i];
					const b = controls[j];
					if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
					const xOverlap = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
					const yOverlap = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
					const interArea = xOverlap * yOverlap;
					if (interArea <= 0) continue;
					const minArea = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
					if (minArea > 0 && interArea / minArea > 0.25) {
						overlappingControls.push({
							a: a.label,
							b: b.label,
							overlapRatio: Number((interArea / minArea).toFixed(2)),
						});
					}
				}
			}

			const undersizedTouchTargets = [];
			if (touch) {
				for (const c of controls) {
					if (undersizedTouchTargets.length >= 10) break;
					if (c.el.disabled || c.el.getAttribute("aria-disabled") === "true") continue;
					if (
						c.el.tagName.toLowerCase() === "input" &&
						(c.el.type === "checkbox" || c.el.type === "radio")
					) {
						const lbl = c.el.closest("label");
						if (lbl) {
							const lr = lbl.getBoundingClientRect();
							if (lr.width >= minTouch && lr.height >= minTouch) continue;
						}
					}
					if (c.rect.width < minTouch || c.rect.height < minTouch) {
						undersizedTouchTargets.push({
							label: c.label,
							width: Math.round(c.rect.width),
							height: Math.round(c.rect.height),
						});
					}
				}
			}

			const canvasHealth = [];
			for (const canvas of document.querySelectorAll("canvas")) {
				const rect = canvas.getBoundingClientRect();
				if (rect.width < 32 || rect.height < 32) continue;
				const parentRect = canvas.parentElement?.getBoundingClientRect();
				const rectW = Math.round(rect.width);
				const rectH = Math.round(rect.height);
				const parentW = parentRect ? Math.round(parentRect.width) : 0;
				const parentH = parentRect ? Math.round(parentRect.height) : 0;
				const isCollapsed =
					rectW <= 305 &&
					rectH <= 155 &&
					parentRect !== undefined &&
					(parentRect.width >= rect.width * 1.8 || parentRect.height >= rect.height * 1.8);
				const entry = {
					width: canvas.width,
					height: canvas.height,
					rectW,
					rectH,
					parentW,
					parentH,
					isCollapsed,
					isBlank: false,
					readable: true,
				};
				if (canvas.width === 0 || canvas.height === 0) {
					entry.isBlank = true;
				} else {
					try {
						const probe = document.createElement("canvas");
						probe.width = 24;
						probe.height = 24;
						const pctx = probe.getContext("2d");
						if (pctx) {
							pctx.drawImage(canvas, 0, 0, 24, 24);
							const data = pctx.getImageData(0, 0, 24, 24).data;
							let minLum = 255;
							let maxLum = 0;
							let maxAlpha = 0;
							for (let k = 0; k < data.length; k += 4) {
								const lum = data[k] + data[k + 1] + data[k + 2];
								if (lum < minLum) minLum = lum;
								if (lum > maxLum) maxLum = lum;
								if (data[k + 3] > maxAlpha) maxAlpha = data[k + 3];
							}
							if (maxAlpha === 0 || maxLum === minLum) {
								entry.isBlank = true;
							}
						} else {
							entry.readable = false;
						}
					} catch {
						entry.readable = false;
					}
				}
				canvasHealth.push(entry);
			}

			const parseRgbaAlpha = (colorStr) => {
				if (!colorStr) return 0;
				const s = String(colorStr).trim().toLowerCase();
				if (s === "transparent") return 0;
				const m = s.match(/^rgba?\(([^)]+)\)$/);
				if (!m) return 0;
				const body = m[1].trim();
				if (body.includes("/")) {
					const alphaPart = body.split("/")[1].trim();
					if (alphaPart.endsWith("%")) {
						const pct = Number.parseFloat(alphaPart);
						return Number.isFinite(pct) ? Math.max(0, Math.min(1, pct / 100)) : 0;
					}
					const a = Number.parseFloat(alphaPart);
					return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0;
				}
				const parts = body.split(",").map((p) => p.trim());
				if (parts.length === 4) {
					const a = Number.parseFloat(parts[3]);
					return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0;
				}
				if (parts.length === 3) return 1;
				return 0;
			};

			const describeOccluder = (el) => {
				const tag = el.tagName.toLowerCase();
				const testId = el.getAttribute("data-testid");
				if (testId) return `${tag}[data-testid="${testId}"]`;
				if (el.id) return `${tag}#${el.id}`;
				return tag;
			};

			const occludedControls = [];
			const markedOverlays = [];
			let peStyle = null;
			try {
				for (const el of document.querySelectorAll("*")) {
					const tag = el.tagName;
					if (
						tag === "HTML" ||
						tag === "BODY" ||
						tag === "HEAD" ||
						tag === "SCRIPT" ||
						tag === "STYLE"
					) {
						continue;
					}
					if (!isVisible(el)) continue;
					const style = window.getComputedStyle(el);
					if (style.pointerEvents !== "none") continue;
					if (
						tag === "CANVAS" ||
						parseRgbaAlpha(style.backgroundColor) >= 0.15 ||
						style.backgroundImage !== "none"
					) {
						el.setAttribute("data-probe-pe", "1");
						markedOverlays.push(el);
					}
				}

				if (markedOverlays.length > 0) {
					peStyle = document.createElement("style");
					peStyle.id = "__probe_pe_override__";
					peStyle.textContent = '[data-probe-pe="1"]{pointer-events:auto!important;}';
					(document.head || document.documentElement).appendChild(peStyle);

					const sampleCanvas = document.createElement("canvas");
					sampleCanvas.width = 16;
					sampleCanvas.height = 16;
					const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

					const prioritized = [
						...controls.filter((c) => !c.el.disabled),
						...controls.filter((c) => c.el.disabled),
					].slice(0, 60);

					for (const c of prioritized) {
						if (occludedControls.length >= 10) break;
						const cx = c.rect.left + c.rect.width / 2;
						const cy = c.rect.top + c.rect.height / 2;
						if (cx < 1 || cy < 1 || cx > vw - 1 || cy > vh - 1) continue;
						const stack = document.elementsFromPoint(cx, cy);
						const ctrlIdx = stack.findIndex((el) => el === c.el || c.el.contains(el));
						if (ctrlIdx <= 0) continue;

						for (let k = 0; k < ctrlIdx; k += 1) {
							const above = stack[k];
							if (!above.hasAttribute("data-probe-pe") || above.contains(c.el)) continue;
							const aboveStyle = window.getComputedStyle(above);
							const rawOpacity = Number.parseFloat(aboveStyle.opacity);
							const elOpacity = Number.isFinite(rawOpacity) ? rawOpacity : 1;
							if (elOpacity < 0.15) continue;

							if (above.tagName === "CANVAS") {
								const aboveRect = above.getBoundingClientRect();
								if (aboveRect.width <= 1 || aboveRect.height <= 1) continue;
								const ix1 = Math.max(aboveRect.left, c.rect.left);
								const iy1 = Math.max(aboveRect.top, c.rect.top);
								const ix2 = Math.min(aboveRect.right, c.rect.right);
								const iy2 = Math.min(aboveRect.bottom, c.rect.bottom);
								if (ix2 - ix1 <= 1 || iy2 - iy1 <= 1) continue;

								try {
									if (sampleCtx && above.width > 0 && above.height > 0) {
										const scaleX = above.width / aboveRect.width;
										const scaleY = above.height / aboveRect.height;
										const sx = Math.max(0, Math.min(above.width, (ix1 - aboveRect.left) * scaleX));
										const sy = Math.max(0, Math.min(above.height, (iy1 - aboveRect.top) * scaleY));
										const sw = Math.max(1, Math.min(above.width - sx, (ix2 - ix1) * scaleX));
										const sh = Math.max(1, Math.min(above.height - sy, (iy2 - iy1) * scaleY));
										sampleCtx.clearRect(0, 0, 16, 16);
										sampleCtx.drawImage(above, sx, sy, sw, sh, 0, 0, 16, 16);
										const data = sampleCtx.getImageData(0, 0, 16, 16).data;
										let alphaSum = 0;
										let opaquePixels = 0;
										const totalPixels = 256;
										for (let p = 3; p < data.length; p += 4) {
											const a = (data[p] / 255) * elOpacity;
											alphaSum += a;
											if (a >= 0.35) opaquePixels += 1;
										}
										const meanAlpha = alphaSum / totalPixels;
										const opaqueRatio = opaquePixels / totalPixels;
										if (meanAlpha >= 0.2 || opaqueRatio >= 0.25) {
											occludedControls.push({
												label: c.label,
												occluder: describeOccluder(above),
												kind: "canvas",
												alpha: Number(Math.max(meanAlpha, opaqueRatio).toFixed(2)),
											});
											break;
										}
									}
								} catch {
									const bgAlpha = parseRgbaAlpha(aboveStyle.backgroundColor) * elOpacity;
									if (bgAlpha >= 0.2) {
										occludedControls.push({
											label: c.label,
											occluder: describeOccluder(above),
											kind: "canvas",
											alpha: Number(bgAlpha.toFixed(2)),
										});
										break;
									}
								}
							} else {
								const bgAlpha = parseRgbaAlpha(aboveStyle.backgroundColor) * elOpacity;
								if (bgAlpha >= 0.2) {
									occludedControls.push({
										label: c.label,
										occluder: describeOccluder(above),
										kind: "overlay",
										alpha: Number(bgAlpha.toFixed(2)),
									});
									break;
								}
							}
						}
					}
				}
			} finally {
				if (peStyle) peStyle.remove();
				for (const el of markedOverlays) {
					el.removeAttribute("data-probe-pe");
				}
			}

			return {
				viewportWidth: vw,
				viewportHeight: vh,
				scrollWidth: document.documentElement.scrollWidth,
				horizontalOverflow,
				clippedElements,
				offscreenControls,
				overlappingControls,
				undersizedTouchTargets,
				canvasHealth,
				occludedControls,
			};
		},
		{ touch: Boolean(isTouch), minTouch: minTouchTargetPx },
	);
}

async function getDomFingerprint(page) {
	return page.evaluate(() => {
		const buttons = Array.from(
			document.querySelectorAll('button, [role="button"]'),
		)
			.filter((el) => {
				const st = window.getComputedStyle(el);
				const r = el.getBoundingClientRect();
				return st.display !== "none" && st.visibility !== "hidden" && r.width > 1 && r.height > 1;
			})
			.map((el) => {
				const label = (
					el.getAttribute("aria-label") ||
					el.innerText ||
					el.textContent ||
					""
				)
					.trim()
					.replace(/\s+/g, " ")
					.slice(0, 40);
				const state = `${el.getAttribute("aria-pressed") ?? ""}:${el.getAttribute("aria-checked") ?? ""}:${el.getAttribute("aria-expanded") ?? ""}:${el.disabled ? "1" : "0"}`;
				return `${label}#${state}`;
			});
		return JSON.stringify({
			url: location.href,
			dialogs: document.querySelectorAll('[role="dialog"]').length,
			canvases: document.querySelectorAll("canvas").length,
			text: (document.body.innerText || "").slice(0, 4000),
			buttons,
		});
	});
}

async function waitForDomSettle(page) {
	await page.evaluate(
		() =>
			new Promise((resolveDone) => {
				let settled = false;
				let timer;
				const finish = () => {
					if (settled) return;
					settled = true;
					obs.disconnect();
					clearTimeout(maxTimer);
					clearTimeout(timer);
					resolveDone();
				};
				const obs = new MutationObserver(() => {
					clearTimeout(timer);
					timer = setTimeout(finish, 200);
				});
				obs.observe(document.body, {
					childList: true,
					subtree: true,
					attributes: true,
					characterData: true,
				});
				requestAnimationFrame(() => {
					requestAnimationFrame(() => {
						timer = setTimeout(finish, 200);
					});
				});
				const maxTimer = setTimeout(finish, 500);
			}),
	);
}

async function pickNextControl(page, clickedSignatures) {
	return page.evaluate((seen) => {
		const seenSet = new Set(seen);
		const candidates = [];
		const selector = 'button, [role="button"]';
		let idx = 0;
		for (const el of document.querySelectorAll(selector)) {
			const myIdx = idx;
			idx += 1;
			if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
			const st = window.getComputedStyle(el);
			if (st.display === "none" || st.visibility === "hidden" || Number.parseFloat(st.opacity) === 0) {
				continue;
			}
			const r = el.getBoundingClientRect();
			if (r.width <= 1 || r.height <= 1) continue;
			const dataState = el.getAttribute("data-state") ?? "";
			if (
				el.getAttribute("aria-pressed") === "true" ||
				el.getAttribute("aria-checked") === "true" ||
				el.getAttribute("aria-selected") === "true" ||
				dataState === "active" ||
				dataState === "on"
			) {
				continue;
			}
			const label = (el.getAttribute("aria-label") || el.innerText || el.textContent || "")
				.trim()
				.replace(/\s+/g, " ")
				.slice(0, 60);
			const inDialog = Boolean(el.closest('[role="dialog"]'));
			const sig = `${inDialog ? "D" : "P"}:${label}`;
			if (seenSet.has(sig)) continue;
			candidates.push({ index: myIdx, label: label || "button", inDialog, sig });
		}
		candidates.sort((a, b) => Number(b.inDialog) - Number(a.inDialog));
		return candidates[0] ?? null;
	}, [...clickedSignatures]);
}

export function matchFlowClickCandidate(candidates, { pattern, exclude, includeToggles = false } = {}) {
	if (!Array.isArray(candidates) || !pattern) return null;
	const re = new RegExp(pattern, "i");
	const exRe = exclude ? new RegExp(exclude, "i") : null;
	for (const candidate of candidates) {
		if (!candidate || typeof candidate !== "object") continue;
		if (!includeToggles && candidate.isToggle === true) continue;
		const label = String(candidate.label ?? "").trim().replace(/\s+/g, " ");
		if (!label) continue;
		if (exRe && exRe.test(label)) continue;
		if (re.test(label)) return { index: candidate.index, label: label.slice(0, 60) };
	}
	return null;
}

export function parseProbeFlows(rawFlows) {
	if (!Array.isArray(rawFlows)) return [];
	const flows = [];
	for (const raw of rawFlows) {
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
		const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : "";
		if (!name || !Array.isArray(raw.steps) || raw.steps.length === 0) continue;
		const steps = [];
		for (const rawStep of raw.steps) {
			if (!rawStep || typeof rawStep !== "object" || Array.isArray(rawStep)) continue;
			const clickSelector =
				typeof rawStep.clickSelector === "string" && rawStep.clickSelector.trim()
					? rawStep.clickSelector.trim()
					: null;
			const clickText =
				typeof rawStep.clickText === "string" && rawStep.clickText.trim()
					? rawStep.clickText.trim()
					: null;
			if (!clickSelector && !clickText) continue;
			const excludeText =
				typeof rawStep.excludeText === "string" && rawStep.excludeText.trim()
					? rawStep.excludeText.trim()
					: null;
			const waitForSelector =
				typeof rawStep.waitForSelector === "string" && rawStep.waitForSelector.trim()
					? rawStep.waitForSelector.trim()
					: null;
			steps.push({
				clickSelector,
				clickText,
				excludeText,
				waitForSelector,
				includeToggles: rawStep.includeToggles === true,
				audit: rawStep.audit !== false,
			});
		}
		if (steps.length > 0) flows.push({ name, steps });
	}
	return flows;
}

async function runDeclaredFlows(page, { baseUrl, flows, vp, minTouchTargetPx, filmstripDir, filmstrip, axeSource, accessibility }) {
	const results = [];
	for (const flow of flows) {
		const flowSteps = [];
		await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 20_000 });
		await waitForDomSettle(page);
		for (let i = 0; i < flow.steps.length; i += 1) {
			const step = flow.steps[i];
			let clickBlocked = null;
			let label = step.clickSelector || step.clickText || `step-${i + 1}`;
			let matched = false;
			if (step.clickSelector) {
				const loc = page.locator(step.clickSelector).first();
				if (await loc.isVisible().catch(() => false)) {
					matched = true;
					try {
						await loc.click({ timeout: 5000 });
					} catch (err) {
						clickBlocked = String(err?.message ?? err).split("\n")[0].slice(0, 160);
					}
				}
			} else if (step.clickText) {
				const candidates = await page.evaluate(() => {
					const toggleRoles = new Set(["switch", "checkbox", "radio", "tab"]);
					const els = Array.from(document.querySelectorAll('button, [role="button"], a[href]'));
					const out = [];
					for (let idx = 0; idx < els.length; idx += 1) {
						const el = els[idx];
						if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
						const st = window.getComputedStyle(el);
						if (st.display === "none" || st.visibility === "hidden" || Number.parseFloat(st.opacity) === 0) {
							continue;
						}
						const r = el.getBoundingClientRect();
						if (r.width <= 1 || r.height <= 1) continue;
						const role = (el.getAttribute("role") || "").trim().toLowerCase();
						const isToggle =
							toggleRoles.has(role) ||
							el.hasAttribute("aria-pressed") ||
							el.hasAttribute("aria-checked") ||
							el.hasAttribute("aria-selected") ||
							el.querySelector('[role="switch"], [role="checkbox"], input[type="checkbox"], input[type="radio"]') !== null;
						const label = (el.getAttribute("aria-label") || el.innerText || el.textContent || "")
							.trim()
							.replace(/\s+/g, " ");
						out.push({ index: idx, label, isToggle });
					}
					return out;
				});
				const found = matchFlowClickCandidate(candidates, {
					pattern: step.clickText,
					exclude: step.excludeText,
					includeToggles: Boolean(step.includeToggles),
				});
				if (found) {
					matched = true;
					label = found.label;
					const loc = page.locator('button, [role="button"], a[href]').nth(found.index);
					try {
						await loc.click({ timeout: 5000 });
					} catch (err) {
						clickBlocked = String(err?.message ?? err).split("\n")[0].slice(0, 160);
					}
				}
			}
			if (matched && step.waitForSelector) {
				await page
					.locator(step.waitForSelector)
					.first()
					.waitFor({ state: "visible", timeout: 5000 })
					.catch(() => {});
			}
			await waitForDomSettle(page);
			let screenshot = null;
			let audit = null;
			if (matched) {
				const shotName = `${slugify(vp.name)}-flow-${slugify(flow.name)}-${String(i + 1).padStart(2, "0")}.png`;
				await page.screenshot({ path: join(filmstripDir, shotName), fullPage: true });
				screenshot = `filmstrip/${shotName}`;
				filmstrip.push(screenshot);
				if (step.audit) {
					audit = await runSpatialAudit(page, {
						isTouch: vp.touch,
						minTouchTargetPx,
					});
					if (accessibility?.enabled && axeSource) {
						audit.a11yViolations = await runAxeAudit(page, axeSource, accessibility.impactLevels);
					}
				}
			}
			flowSteps.push({ step: i + 1, label, matched, clickBlocked, screenshot, audit });
		}
		let dialogEscapeCheck = null;
		if (accessibility?.checkDialogEscape) {
			const hasOpenDialog = await page
				.locator('[role="dialog"]')
				.first()
				.isVisible()
				.catch(() => false);
			if (hasOpenDialog) {
				await page.keyboard.press("Escape").catch(() => {});
				await page.waitForTimeout(150);
				const stillOpen = await page
					.locator('[role="dialog"]')
					.first()
					.isVisible()
					.catch(() => false);
				dialogEscapeCheck = { hadOpenDialog: true, dismissed: !stillOpen };
			} else {
				dialogEscapeCheck = { hadOpenDialog: false, dismissed: null };
			}
		}
		results.push({ name: flow.name, steps: flowSteps, dialogEscapeCheck });
	}
	return results;
}

function parseArgs(argv) {
	let workspaceArg;
	let outDirArg;
	let policyArg;
	let skipBuild = false;
	let buildOnly = false;
	let failOnHard = false;

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--policy") {
			policyArg = argv[i + 1];
			if (!policyArg) return { error: "missing value for --policy" };
			i += 1;
		} else if (arg === "--skip-build") {
			skipBuild = true;
		} else if (arg === "--build-only") {
			buildOnly = true;
		} else if (arg === "--fail-on-hard") {
			failOnHard = true;
		} else if (arg === "-h" || arg === "--help") {
			return { help: true };
		} else if (arg.startsWith("-")) {
			return { error: `unknown option: ${arg}` };
		} else if (!workspaceArg) {
			workspaceArg = arg;
		} else if (!outDirArg) {
			outDirArg = arg;
		} else {
			return { error: `unexpected argument: ${arg}` };
		}
	}
	if (!workspaceArg) {
		return {
			error:
				"Usage: probe-runtime-ux.mjs <workspace> [out-dir] [--policy <path>] [--skip-build] [--build-only] [--fail-on-hard]",
		};
	}
	return { workspaceArg, outDirArg, policyArg, skipBuild, buildOnly, failOnHard };
}

async function main(argv) {
	const parsedArgs = parseArgs(argv);
	if (parsedArgs.help) {
		console.log(
			"Usage: probe-runtime-ux.mjs <workspace> [out-dir] [--policy <path>] [--skip-build] [--build-only] [--fail-on-hard]",
		);
		return 0;
	}
	if (parsedArgs.error) {
		console.error(parsedArgs.error);
		return 2;
	}

	const workspace = resolve(parsedArgs.workspaceArg);
	const loaded = loadPolicy(workspace, parsedArgs.policyArg);
	if (!loaded.policy) {
		if (loaded.kind === "absent" && !parsedArgs.policyArg) {
			console.log(`probe-runtime-ux: no policy at ${loaded.path} — disabled.`);
			return 0;
		}
		console.error(`error: invalid policy ${loaded.path}: ${loaded.error}`);
		return 2;
	}

	const cfg = loaded.policy.runtimeProbe;
	if (cfg === null || typeof cfg !== "object" || Array.isArray(cfg)) {
		console.log("probe-runtime-ux: no runtimeProbe section in policy — disabled.");
		return 0;
	}

	const serveTemplate = typeof cfg.serveCommand === "string" ? cfg.serveCommand.trim() : "";
	if (!serveTemplate) {
		console.log("probe-runtime-ux: runtimeProbe.serveCommand missing — disabled.");
		return 0;
	}

	const buildCommand = typeof cfg.buildCommand === "string" ? cfg.buildCommand.trim() : "";
	const readyPath = typeof cfg.readyPath === "string" && cfg.readyPath.startsWith("/") ? cfg.readyPath : DEFAULT_READY_PATH;
	const minTouchTargetPx =
		typeof cfg.minTouchTargetPx === "number" && Number.isFinite(cfg.minTouchTargetPx)
			? cfg.minTouchTargetPx
			: DEFAULT_MIN_TOUCH_TARGET_PX;
	const maxActions =
		typeof cfg.maxActionsPerViewport === "number" && Number.isFinite(cfg.maxActionsPerViewport)
			? Math.max(0, Math.floor(cfg.maxActionsPerViewport))
			: DEFAULT_MAX_ACTIONS;
	const maxFilmstripPerViewport =
		typeof cfg.maxFilmstripPerViewport === "number" &&
		Number.isFinite(cfg.maxFilmstripPerViewport)
			? Math.max(0, Math.floor(cfg.maxFilmstripPerViewport))
			: DEFAULT_MAX_FILMSTRIP_PER_VIEWPORT;
	const timeoutSeconds =
		typeof cfg.timeoutSeconds === "number" && Number.isFinite(cfg.timeoutSeconds)
			? Math.max(10, Math.floor(cfg.timeoutSeconds))
			: DEFAULT_TIMEOUT_SECONDS;
	const outDir = resolve(
		parsedArgs.outDirArg
			? parsedArgs.outDirArg
			: join(workspace, typeof cfg.outDir === "string" && cfg.outDir.trim() ? cfg.outDir.trim() : DEFAULT_OUT_DIR),
	);
	const filmstripDir = join(outDir, "filmstrip");
	mkdirSync(filmstripDir, { recursive: true });
	const flows = parseProbeFlows(cfg.flows);
	const accessibility = parseAccessibilityConfig(cfg.accessibility);
	const blockingChecks = parseBlockingChecks(cfg.blockingChecks, accessibility.mode);
	const maxOverlapRatio =
		typeof cfg.maxOverlapRatio === "number" &&
		Number.isFinite(cfg.maxOverlapRatio) &&
		cfg.maxOverlapRatio > 0
			? cfg.maxOverlapRatio
			: DEFAULT_MAX_OVERLAP_RATIO;
	const axeSource = accessibility.enabled ? loadAxeSource(workspace) : null;
	const probeWarnings = [];
	if (accessibility.enabled && !axeSource) {
		probeWarnings.push("axe-core is unavailable in node_modules or /opt/starter-deps; skipping a11y audit.");
	}

	const viewports =
		Array.isArray(cfg.viewports) && cfg.viewports.length > 0
			? cfg.viewports
					.filter((v) => v && typeof v === "object" && v.width > 0 && v.height > 0)
					.map((v) => ({
						name: String(v.name || `${v.width}x${v.height}`),
						width: Math.floor(v.width),
						height: Math.floor(v.height),
						touch: Boolean(v.touch),
					}))
			: DEFAULT_VIEWPORTS;

	const spawnEnv = {
		...process.env,
		PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
	};

	if (buildCommand && !parsedArgs.skipBuild) {
		const buildRes = spawnSync("bash", ["-c", buildCommand], {
			cwd: workspace,
			env: spawnEnv,
			timeout: timeoutSeconds * 1000,
			encoding: "utf8",
		});
		if (buildRes.status !== 0) {
			const detail = `${buildRes.stdout ?? ""}\n${buildRes.stderr ?? ""}`.slice(-1000);
			console.error(`probe-runtime-ux: build failed (exit ${buildRes.status}):\n${detail}`);
			return 1;
		}
	}
	if (parsedArgs.buildOnly) {
		console.log("probe-runtime-ux: build complete (--build-only)");
		return 0;
	}

	let chromium;
	try {
		chromium = loadChromium(workspace);
	} catch (err) {
		console.error(`probe-runtime-ux: ${err.message}`);
		return 1;
	}

	const port = await getFreePort();
	const serveCmd = serveTemplate.replace(/\{port\}/g, String(port));
	const baseUrl = `http://127.0.0.1:${port}${readyPath}`;

	const server = spawn("bash", ["-c", serveCmd], {
		cwd: workspace,
		env: spawnEnv,
		stdio: ["ignore", "ignore", "pipe"],
		detached: true,
	});
	let serverStderr = "";
	server.stderr.on("data", (chunk) => {
		serverStderr += chunk.toString();
	});

	const report = {
		generatedAt: new Date().toISOString(),
		baseUrl,
		minTouchTargetPx,
		maxActionsPerViewport: maxActions,
		accessibilityMode: accessibility.mode,
		blockingChecks,
		maxOverlapRatio,
		serverReady: false,
		pageErrors: [],
		consoleErrors: [],
		warnings: probeWarnings,
		viewports: {},
	};

	try {
		report.serverReady = await waitForServer(baseUrl, READY_TIMEOUT_MS);
		if (!report.serverReady) {
			report.error = `Preview server did not start at ${baseUrl}: ${serverStderr.slice(-500)}`;
			report.summary = summarizeProbeReport(report);
			writeFileSync(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
			writeFileSync(join(outDir, "summary.md"), formatProbeSummaryMd(report));
			console.error(report.error);
			return 1;
		}

		const browser = await chromium.launch({
			headless: true,
			...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
				? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
				: {}),
		});
		try {
			const vpResults = await Promise.all(
				viewports.map(async (vp) => {
					const context = await browser.newContext({
						viewport: { width: vp.width, height: vp.height },
						...(vp.touch ? { hasTouch: true, isMobile: true } : {}),
					});
					const vpPageErrors = [];
					const vpConsoleErrors = [];
					try {
						const page = await context.newPage();

						page.on("pageerror", (err) => {
							vpPageErrors.push({ viewport: vp.name, message: err.message });
						});
						page.on("console", (msg) => {
							if (msg.type() === "error") {
								vpConsoleErrors.push({ viewport: vp.name, text: msg.text() });
							}
						});

						const filmstrip = [];
						const steps = [];
						const clicked = new Set();

						await page.goto(baseUrl, { waitUntil: "networkidle", timeout: 20_000 });
						await waitForDomSettle(page);

						const initialName = `${slugify(vp.name)}-00-initial.png`;
						await page.screenshot({ path: join(filmstripDir, initialName), fullPage: true });
						filmstrip.push(`filmstrip/${initialName}`);

						const initialAudit = await runSpatialAudit(page, {
							isTouch: vp.touch,
							minTouchTargetPx,
						});
						if (accessibility.enabled && axeSource) {
							initialAudit.a11yViolations = await runAxeAudit(
								page,
								axeSource,
								accessibility.impactLevels,
							);
						}

						for (let stepNum = 1; stepNum <= maxActions; stepNum += 1) {
							const target = await pickNextControl(page, clicked);
							if (!target) break;
							clicked.add(target.sig);

							const beforeFp = await getDomFingerprint(page);
							const locator = page.locator('button, [role="button"]').nth(target.index);
							let clickBlocked = null;
							try {
								await locator.click({ timeout: 3000 });
							} catch (err) {
								clickBlocked = String(err?.message ?? err).split("\n")[0].slice(0, 160);
							}

							await waitForDomSettle(page);
							const afterFp = await getDomFingerprint(page);
							const audit = await runSpatialAudit(page, {
								isTouch: vp.touch,
								minTouchTargetPx,
							});
							const changed = beforeFp !== afterFp;
							const deadControl = !clickBlocked && !changed;

							const flowStepSlots = flows.reduce((sum, f) => sum + f.steps.length, 0);
							const exploratoryShotCap =
								maxFilmstripPerViewport > 0
									? Math.max(0, maxFilmstripPerViewport - 1 - flowStepSlots)
									: Number.POSITIVE_INFINITY;
							let screenshot = null;
							if (changed && filmstrip.length - 1 < exploratoryShotCap) {
								const shotName = `${slugify(vp.name)}-${String(stepNum).padStart(2, "0")}-${slugify(target.label)}.png`;
								await page.screenshot({ path: join(filmstripDir, shotName), fullPage: true });
								screenshot = `filmstrip/${shotName}`;
								filmstrip.push(screenshot);
							}

							steps.push({
								step: stepNum,
								label: target.label,
								inDialog: target.inDialog,
								changed,
								deadControl,
								clickBlocked,
								screenshot,
								audit,
							});
						}

						let reload = { ok: true, error: null, bodyTextLength: 0, audit: null };
						try {
							await page.reload({ waitUntil: "networkidle", timeout: 15_000 });
							await waitForDomSettle(page);
							const bodyTextLength = await page.evaluate(
								() => (document.body.innerText || "").trim().length,
							);
							const reloadAudit = await runSpatialAudit(page, {
								isTouch: vp.touch,
								minTouchTargetPx,
							});
							reload = {
								ok: bodyTextLength > 0,
								error: bodyTextLength > 0 ? null : "empty body after reload",
								bodyTextLength,
								audit: reloadAudit,
							};
						} catch (err) {
							reload = {
								ok: false,
								error: String(err?.message ?? err).split("\n")[0].slice(0, 160),
								bodyTextLength: 0,
								audit: null,
							};
						}

						const declaredFlows =
							flows.length > 0
								? await runDeclaredFlows(page, {
										baseUrl,
										flows,
										vp,
										minTouchTargetPx,
										filmstripDir,
										filmstrip,
										axeSource,
										accessibility,
									})
								: [];

						return {
							name: vp.name,
							data: {
								width: vp.width,
								height: vp.height,
								touch: vp.touch,
								initialAudit,
								steps,
								flows: declaredFlows,
								reload,
								filmstrip,
							},
							pageErrors: vpPageErrors,
							consoleErrors: vpConsoleErrors,
						};
					} finally {
						await context.close();
					}
				}),
			);

			for (const item of vpResults) {
				report.viewports[item.name] = item.data;
				report.pageErrors.push(...item.pageErrors);
				report.consoleErrors.push(...item.consoleErrors);
			}
		} finally {
			await browser.close();
		}
	} finally {
		await stopServerProcessGroup(server.pid);
	}

	report.summary = summarizeProbeReport(report);
	report.hardFailureItems = collectProbeHardItems(report);
	writeFileSync(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
	writeFileSync(join(outDir, "summary.md"), formatProbeSummaryMd(report));

	console.log(
		`probe-runtime-ux: complete (hardFailures=${report.summary.hardFailures}, advisories=${report.summary.advisories}) -> ${outDir}`,
	);
	if (parsedArgs.failOnHard && report.summary.hardFailures > 0) {
		for (const line of formatProbeHardFailureLines(report.hardFailureItems, outDir)) {
			console.error(line);
		}
		return 1;
	}
	return 0;
}

if (isEntrypointModule(import.meta.url)) {
	main(process.argv.slice(2)).then(
		(code) => {
			process.exitCode = code;
		},
		(err) => {
			console.error(err);
			process.exitCode = 1;
		},
	);
}
