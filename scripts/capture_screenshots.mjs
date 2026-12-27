#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { loadPolicy } from "../pi-config/extensions/lib/policy.ts";
import { isEntrypointModule, killProcessGroup } from "../pi-config/extensions/lib/verification.ts";

const DEFAULT_ENTRY_PATTERN =
	"\\b(start|launch|begin|enter|play)(\\s+(new\\s+)?(game|mission|match))?\\b";
const DEFAULT_ENTRY_EXCLUDE_PATTERN = "\\b(how\\s+to|help|rules|guide|tutorial|info|about)\\b";
const STRONG_ENTRY_RE = /\b(start|launch|begin|enter)\b/i;
const TOGGLE_ROLES = new Set(["switch", "checkbox", "radio", "tab"]);

export function isToggleControl(attrs = {}) {
	if (!attrs || typeof attrs !== "object") return false;
	const role = typeof attrs.role === "string" ? attrs.role.trim().toLowerCase() : "";
	if (TOGGLE_ROLES.has(role)) return true;
	if (attrs.hasAriaPressed || attrs.hasAriaChecked || attrs.hasAriaSelected) return true;
	if (attrs.hasNestedToggle) return true;
	return false;
}

export function selectEntryButtonCandidate(labels, policyConfig = {}) {
	if (!Array.isArray(labels) || labels.length === 0) return null;
	const includeSource =
		typeof policyConfig.entryButtonPattern === "string" && policyConfig.entryButtonPattern.trim()
			? policyConfig.entryButtonPattern.trim()
			: DEFAULT_ENTRY_PATTERN;
	const excludeSource =
		typeof policyConfig.entryButtonExcludePattern === "string" &&
		policyConfig.entryButtonExcludePattern.trim()
			? policyConfig.entryButtonExcludePattern.trim()
			: DEFAULT_ENTRY_EXCLUDE_PATTERN;

	let includeRe;
	let excludeRe;
	try {
		includeRe = new RegExp(includeSource, "i");
	} catch {
		includeRe = new RegExp(DEFAULT_ENTRY_PATTERN, "i");
	}
	try {
		excludeRe = new RegExp(excludeSource, "i");
	} catch {
		excludeRe = new RegExp(DEFAULT_ENTRY_EXCLUDE_PATTERN, "i");
	}

	let fallback = null;
	for (let i = 0; i < labels.length; i += 1) {
		const entry = labels[i];
		if (entry && typeof entry === "object" && entry.isToggle === true) continue;
		const rawText = entry && typeof entry === "object" ? entry.label : entry;
		const raw = String(rawText ?? "").trim().replace(/\s+/g, " ");
		if (!raw) continue;
		if (excludeRe.test(raw)) continue;
		if (!includeRe.test(raw)) continue;
		if (STRONG_ENTRY_RE.test(raw)) {
			return { index: i, label: raw };
		}
		if (fallback === null) {
			fallback = { index: i, label: raw };
		}
	}
	return fallback;
}

function loadEntryPolicy(workspace) {
	const loaded = loadPolicy(workspace);
	const rp = loaded.policy?.runtimeProbe;
	return rp && typeof rp === "object" && !Array.isArray(rp) ? rp : {};
}

async function runCli() {
	const workspace = resolve(process.argv[2] || "/workspace");
	const outDir = resolve(process.argv[3] || "/eval-out");
	const shotsDir = resolve(outDir, "screenshots");
	mkdirSync(shotsDir, { recursive: true });
	const entryPolicy = loadEntryPolicy(workspace);

	const require = createRequire(import.meta.url);
	let chromium;
	try {
		({ chromium } = require(resolve(workspace, "node_modules/playwright")));
	} catch {
		({ chromium } = require("/opt/starter-deps/node_modules/playwright"));
	}

	const PORT = 4179;
	const BASE_URL = `http://127.0.0.1:${PORT}`;

	async function waitForServer(url, timeoutMs = 20_000) {
		const deadline = Date.now() + timeoutMs;
		while (Date.now() < deadline) {
			try {
				const res = await fetch(url);
				if (res.ok) return true;
			} catch {}
			await new Promise((r) => setTimeout(r, 250));
		}
		return false;
	}

	const viteBin = resolve(workspace, "node_modules/vite/bin/vite.js");
	const preview = spawn(
		process.execPath,
		[viteBin, "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
		{ cwd: workspace, stdio: ["ignore", "ignore", "pipe"], detached: true },
	);

	let previewStderr = "";
	preview.stderr.on("data", (chunk) => {
		previewStderr += chunk.toString();
	});

	const result = {
		url: BASE_URL,
		serverReady: false,
		versionJson: null,
		consoleErrors: [],
		pageErrors: [],
		viewports: {},
		screenshots: [],
	};

	try {
		result.serverReady = await waitForServer(BASE_URL);
		if (!result.serverReady) {
			result.error = `Preview server did not start within 20s: ${previewStderr.slice(-500)}`;
			writeFileSync(resolve(outDir, "playwright-probe.json"), `${JSON.stringify(result, null, 2)}\n`);
			process.exit(1);
		}

		try {
			const vRes = await fetch(`${BASE_URL}/version.json`);
			if (vRes.ok) result.versionJson = await vRes.json();
		} catch {}

		const browser = await chromium.launch({ headless: true });
		try {
			const viewports = [
				{ name: "desktop", width: 1440, height: 900 },
				{ name: "tablet", width: 768, height: 1024 },
				{ name: "mobile", width: 390, height: 844, touch: true },
			];

			for (const vp of viewports) {
				const context = await browser.newContext({
					viewport: { width: vp.width, height: vp.height },
					...(vp.touch ? { hasTouch: true, isMobile: true } : {}),
				});
				const page = await context.newPage();

				page.on("pageerror", (err) => {
					result.pageErrors.push({ viewport: vp.name, message: err.message });
				});
				page.on("console", (msg) => {
					if (msg.type() === "error") {
						result.consoleErrors.push({ viewport: vp.name, text: msg.text() });
					}
				});

				await page.goto(BASE_URL, { waitUntil: "networkidle", timeout: 20_000 });
				await page.waitForTimeout(500);

				const initialShot = `01-initial-${vp.name}.png`;
				await page.screenshot({ path: resolve(shotsDir, initialShot), fullPage: true });
				result.screenshots.push(initialShot);

				const initialMetrics = await page.evaluate(() => ({
					title: document.title,
					bodyTextLength: document.body.innerText.trim().length,
					scrollWidth: document.documentElement.scrollWidth,
					innerWidth: window.innerWidth,
					horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
				}));

				let enteredGame = false;
				const visibleLabels = await page.evaluate(() =>
					Array.from(document.querySelectorAll('button, [role="button"]')).map((el) => {
						const st = window.getComputedStyle(el);
						const r = el.getBoundingClientRect();
						if (
							el.disabled ||
							el.getAttribute("aria-disabled") === "true" ||
							st.display === "none" ||
							st.visibility === "hidden" ||
							Number.parseFloat(st.opacity) === 0 ||
							r.width <= 1 ||
							r.height <= 1
						) {
							return "";
						}
						const role = (el.getAttribute("role") || "").trim().toLowerCase();
						if (
							role === "switch" ||
							role === "checkbox" ||
							role === "radio" ||
							role === "tab" ||
							el.hasAttribute("aria-pressed") ||
							el.hasAttribute("aria-checked") ||
							el.hasAttribute("aria-selected") ||
							el.querySelector(
								'[role="switch"], [role="checkbox"], input[type="checkbox"], input[type="radio"]',
							) !== null
						) {
							return "";
						}
						return (el.getAttribute("aria-label") || el.innerText || el.textContent || "")
							.trim()
							.replace(/\s+/g, " ");
					}),
				);
				const chosen = selectEntryButtonCandidate(visibleLabels, entryPolicy);
				if (chosen) {
					await page.locator('button, [role="button"]').nth(chosen.index).click().catch(() => {});
					await page.waitForTimeout(600);
					enteredGame = true;
				}

				let rolledDice = false;
				const rollBtn = page.getByRole("button", { name: /roll/i }).first();
				if (await rollBtn.isVisible().catch(() => false)) {
					await rollBtn.click().catch(() => {});
					await page.waitForTimeout(800);
					rolledDice = true;
				}

				let activeMetrics = null;
				let dismissedModal = false;
				if (enteredGame || rolledDice) {
					const activeShot = `02-active-${vp.name}.png`;
					await page.screenshot({ path: resolve(shotsDir, activeShot), fullPage: true });
					result.screenshots.push(activeShot);
					activeMetrics = await page.evaluate(() => ({
						scrollWidth: document.documentElement.scrollWidth,
						innerWidth: window.innerWidth,
						horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
					}));

					const dialog = page.locator('[role="dialog"]').first();
					if (await dialog.isVisible().catch(() => false)) {
						const actionBtn = dialog
							.getByRole("button", {
								name: /\b(buy|claim|continue|ok|acknowledge|pass|close|dismiss|skip)\b/i,
							})
							.first();
						if (await actionBtn.isVisible().catch(() => false)) {
							await actionBtn.click().catch(() => {});
						} else {
							await page.keyboard.press("Escape").catch(() => {});
						}
						await page.waitForTimeout(500);
						if (!(await dialog.isVisible().catch(() => false))) {
							dismissedModal = true;
							const boardShot = `03-board-${vp.name}.png`;
							await page.screenshot({ path: resolve(shotsDir, boardShot), fullPage: true });
							result.screenshots.push(boardShot);
						}
					}
				}

				result.viewports[vp.name] = {
					initial: initialMetrics,
					enteredGame,
					rolledDice,
					dismissedModal,
					active: activeMetrics,
				};

				await context.close();
			}
		} finally {
			await browser.close();
		}

		writeFileSync(resolve(outDir, "playwright-probe.json"), `${JSON.stringify(result, null, 2)}\n`);
	} finally {
		killProcessGroup(preview.pid, "SIGTERM");
		killProcessGroup(preview.pid, "SIGKILL");
	}
	process.exit(0);
}

if (isEntrypointModule(import.meta.url)) {
	runCli().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
