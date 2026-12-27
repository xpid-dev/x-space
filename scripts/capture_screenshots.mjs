#!/usr/bin/env node
/**
 * Standardized headless Playwright visual + runtime probe against the built SPA.
 *
 * Serves `build/` via `vite preview` (or connects to BASE_URL), checks for console
 * and page errors, verifies responsive layout overflow at desktop, tablet & mobile
 * viewports, and captures standardized screenshots for human / frontier-model visual grading.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ENTRY_PATTERN = '\\b(start|launch|begin|enter|play)(\\s+(new\\s+)?(game|mission|match))?\\b';
const DEFAULT_ENTRY_EXCLUDE_PATTERN = '\\b(how\\s+to|help|rules|guide|tutorial|info|about)\\b';
const STRONG_ENTRY_RE = /\b(start|launch|begin|enter)\b/i;
const TOGGLE_ROLES = new Set(['switch', 'checkbox', 'radio', 'tab']);

/**
 * Pure helper identifying toggle/selection controls (switches, checkboxes,
 * radios, tabs, or wrappers containing one) so navigation/entry clickers
 * do not accidentally toggle settings instead of clicking a primary CTA.
 */
export function isToggleControl(attrs = {}) {
	if (!attrs || typeof attrs !== 'object') return false;
	const role = typeof attrs.role === 'string' ? attrs.role.trim().toLowerCase() : '';
	if (TOGGLE_ROLES.has(role)) return true;
	if (attrs.hasAriaPressed || attrs.hasAriaChecked || attrs.hasAriaSelected) return true;
	if (attrs.hasNestedToggle) return true;
	return false;
}

/**
 * Pure button-selection helper for entering the app's primary view.
 * Excludes help/info buttons and toggle controls, and prefers explicit
 * start/launch/begin/enter CTAs over bare "play" matches regardless of DOM order.
 */
export function selectEntryButtonCandidate(labels, policyConfig = {}) {
	if (!Array.isArray(labels) || labels.length === 0) return null;
	const includeSource =
		typeof policyConfig.entryButtonPattern === 'string' && policyConfig.entryButtonPattern.trim()
			? policyConfig.entryButtonPattern.trim()
			: DEFAULT_ENTRY_PATTERN;
	const excludeSource =
		typeof policyConfig.entryButtonExcludePattern === 'string' &&
		policyConfig.entryButtonExcludePattern.trim()
			? policyConfig.entryButtonExcludePattern.trim()
			: DEFAULT_ENTRY_EXCLUDE_PATTERN;

	let includeRe;
	let excludeRe;
	try {
		includeRe = new RegExp(includeSource, 'i');
	} catch {
		includeRe = new RegExp(DEFAULT_ENTRY_PATTERN, 'i');
	}
	try {
		excludeRe = new RegExp(excludeSource, 'i');
	} catch {
		excludeRe = new RegExp(DEFAULT_ENTRY_EXCLUDE_PATTERN, 'i');
	}

	let fallback = null;
	for (let i = 0; i < labels.length; i += 1) {
		const entry = labels[i];
		if (entry && typeof entry === 'object' && entry.isToggle === true) continue;
		const rawText = entry && typeof entry === 'object' ? entry.label : entry;
		const raw = String(rawText ?? '').trim().replace(/\s+/g, ' ');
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
	const policyPath = resolve(workspace, 'harness-policy.json');
	if (!existsSync(policyPath)) return {};
	try {
		const parsed = JSON.parse(readFileSync(policyPath, 'utf8'));
		const rp = parsed && typeof parsed === 'object' ? parsed.runtimeProbe : null;
		return rp && typeof rp === 'object' ? rp : {};
	} catch {
		return {};
	}
}

async function runCli() {
const workspace = resolve(process.argv[2] || '/workspace');
const outDir = resolve(process.argv[3] || '/eval-out');
const shotsDir = resolve(outDir, 'screenshots');
mkdirSync(shotsDir, { recursive: true });
const entryPolicy = loadEntryPolicy(workspace);

// Load Playwright from the workspace or pre-baked starter deps
const require = createRequire(import.meta.url);
let chromium;
try {
	({ chromium } = require(resolve(workspace, 'node_modules/playwright')));
} catch {
	({ chromium } = require('/opt/starter-deps/node_modules/playwright'));
}

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForServer(url, timeoutMs = 20_000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(url);
			if (res.ok) return true;
		} catch {
			// retry
		}
		await new Promise((r) => setTimeout(r, 250));
	}
	return false;
}

const viteBin = resolve(workspace, 'node_modules/vite/bin/vite.js');
const preview = spawn(
	process.execPath,
	[viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
	{ cwd: workspace, stdio: ['ignore', 'ignore', 'pipe'], detached: true }
);

let previewStderr = '';
preview.stderr.on('data', (chunk) => {
	previewStderr += chunk.toString();
});

const result = {
	url: BASE_URL,
	serverReady: false,
	versionJson: null,
	consoleErrors: [],
	pageErrors: [],
	viewports: {},
	screenshots: []
};

try {
	result.serverReady = await waitForServer(BASE_URL);
	if (!result.serverReady) {
		result.error = `Preview server did not start within 20s: ${previewStderr.slice(-500)}`;
		writeFileSync(resolve(outDir, 'playwright-probe.json'), `${JSON.stringify(result, null, 2)}\n`);
		process.exit(1);
	}

	try {
		const vRes = await fetch(`${BASE_URL}/version.json`);
		if (vRes.ok) result.versionJson = await vRes.json();
	} catch {
		// optional
	}

	const browser = await chromium.launch({ headless: true });
	try {
		const viewports = [
			{ name: 'desktop', width: 1440, height: 900 },
			{ name: 'tablet', width: 768, height: 1024 },
			{ name: 'mobile', width: 390, height: 844, touch: true }
		];

		for (const vp of viewports) {
			const context = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
				...(vp.touch ? { hasTouch: true, isMobile: true } : {})
			});
			const page = await context.newPage();

			page.on('pageerror', (err) => {
				result.pageErrors.push({ viewport: vp.name, message: err.message });
			});
			page.on('console', (msg) => {
				if (msg.type() === 'error') {
					result.consoleErrors.push({ viewport: vp.name, text: msg.text() });
				}
			});

			await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 20_000 });
			await page.waitForTimeout(500);

			const initialShot = `01-initial-${vp.name}.png`;
			await page.screenshot({ path: resolve(shotsDir, initialShot), fullPage: true });
			result.screenshots.push(initialShot);

			const initialMetrics = await page.evaluate(() => ({
				title: document.title,
				bodyTextLength: document.body.innerText.trim().length,
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
				horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2
			}));

			// Best-effort attempt to enter primary active view if a landing/setup screen is shown.
			let enteredGame = false;
			const visibleLabels = await page.evaluate(() =>
				Array.from(document.querySelectorAll('button, [role="button"]')).map((el) => {
					const st = window.getComputedStyle(el);
					const r = el.getBoundingClientRect();
					if (
						el.disabled ||
						el.getAttribute('aria-disabled') === 'true' ||
						st.display === 'none' ||
						st.visibility === 'hidden' ||
						Number.parseFloat(st.opacity) === 0 ||
						r.width <= 1 ||
						r.height <= 1
					) {
						return '';
					}
					const role = (el.getAttribute('role') || '').trim().toLowerCase();
					if (
						role === 'switch' ||
						role === 'checkbox' ||
						role === 'radio' ||
						role === 'tab' ||
						el.hasAttribute('aria-pressed') ||
						el.hasAttribute('aria-checked') ||
						el.hasAttribute('aria-selected') ||
						el.querySelector('[role="switch"], [role="checkbox"], input[type="checkbox"], input[type="radio"]') !== null
					) {
						return '';
					}
					return (el.getAttribute('aria-label') || el.innerText || el.textContent || '')
						.trim()
						.replace(/\s+/g, ' ');
				})
			);
			const chosen = selectEntryButtonCandidate(visibleLabels, entryPolicy);
			if (chosen) {
				await page.locator('button, [role="button"]').nth(chosen.index).click().catch(() => {});
				await page.waitForTimeout(600);
				enteredGame = true;
			}

			// Best-effort roll dice once to show active mid-turn state
			let rolledDice = false;
			const rollBtn = page.getByRole('button', { name: /roll/i }).first();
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
					horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2
				}));

				// If rolling opened a purchase/card dialog over the board, resolve or dismiss it
				// and capture an unobstructed active-board screenshot for gallery & visual grading.
				const dialog = page.locator('[role="dialog"]').first();
				if (await dialog.isVisible().catch(() => false)) {
					const actionBtn = dialog
						.getByRole('button', {
							name: /\b(buy|claim|continue|ok|acknowledge|pass|close|dismiss|skip)\b/i
						})
						.first();
					if (await actionBtn.isVisible().catch(() => false)) {
						await actionBtn.click().catch(() => {});
					} else {
						await page.keyboard.press('Escape').catch(() => {});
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
				active: activeMetrics
			};

			await context.close();
		}
	} finally {
		await browser.close();
	}

	writeFileSync(resolve(outDir, 'playwright-probe.json'), `${JSON.stringify(result, null, 2)}\n`);
} finally {
	try {
		if (preview.pid) process.kill(-preview.pid, 'SIGTERM');
	} catch {
		// already exited
	}
	try {
		if (preview.pid) process.kill(-preview.pid, 'SIGKILL');
	} catch {
		// already exited
	}
}
process.exit(0);
}

const isEntrypoint = (() => {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
})();

if (isEntrypoint) {
	runCli().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
