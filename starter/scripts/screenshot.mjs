import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_ENTRY_PATTERN =
	"\\b(start|launch|begin|enter|play)(\\s+(new\\s+)?(game|mission|match))?\\b";
const DEFAULT_ENTRY_EXCLUDE_PATTERN = "\\b(how\\s+to|help|rules|guide|tutorial|info|about)\\b";
const STRONG_ENTRY_RE = /\b(start|launch|begin|enter)\b/i;
const TOGGLE_ROLES = new Set(["switch", "checkbox", "radio", "tab"]);

export function selectEntryCandidate(candidates, policyConfig = {}) {
	if (!Array.isArray(candidates) || candidates.length === 0) return null;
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
	for (let i = 0; i < candidates.length; i += 1) {
		const entry = candidates[i];
		if (entry && typeof entry === "object") {
			const role = typeof entry.role === "string" ? entry.role.trim().toLowerCase() : "";
			if (
				entry.isToggle === true ||
				TOGGLE_ROLES.has(role) ||
				entry.hasAriaPressed ||
				entry.hasAriaChecked ||
				entry.hasAriaSelected ||
				entry.hasNestedToggle
			) {
				continue;
			}
		}
		const rawText = entry && typeof entry === "object" ? entry.label : entry;
		const raw = String(rawText ?? "")
			.trim()
			.replace(/\s+/g, " ");
		if (!raw) continue;
		if (excludeRe.test(raw)) continue;
		if (!includeRe.test(raw)) continue;
		if (STRONG_ENTRY_RE.test(raw)) return { index: i, label: raw };
		if (fallback === null) fallback = { index: i, label: raw };
	}
	return fallback;
}

function loadEntryPolicy(workspaceRoot) {
	try {
		const raw = readFileSync(resolve(workspaceRoot, "harness-policy.json"), "utf8");
		const parsed = JSON.parse(raw);
		const rp = parsed?.runtimeProbe;
		return rp && typeof rp === "object" && !Array.isArray(rp) ? rp : {};
	} catch {
		return {};
	}
}

async function runCli(args) {
	function readFlag(name, fallback) {
		const index = args.indexOf(name);
		if (index === -1 || index + 1 >= args.length) return fallback;
		return args[index + 1];
	}

	if (args.includes("--help") || args.includes("-h")) {
		console.log(`Usage: npm run screenshot [-- --path <route>] [--out <dir>] [--click <selector>] [--wait-for <selector>] [--no-active]

Captures desktop (1440x900), tablet (768x1024), and mobile (390x844, touch)
screenshots of the built app into .impeccable/review/. When --click is omitted
and a primary entry CTA (e.g. Start/Launch Match) is present, also captures
*-active.png after entering the active view. Run \`npm run build\` first.

  --path <route>        Route to capture (default: /)
  --out <dir>           Output directory (default: .impeccable/review)
  --click <selector>    After load, click the first match and settle before
                        capturing (e.g. a "Roll Dice" button or a tile)
  --wait-for <selector> Wait up to 10s for this selector to become visible
                        right before each capture (e.g. a dialog opened by
                        --click). Exits 1 if it never appears.
  --no-active           Skip automatic post-entry *-active.png capture

Exits 1 on console/page errors or a failed --click/--wait-for.`);
		process.exit(0);
	}

	function requireFlagValue(name) {
		const index = args.indexOf(name);
		if (index === -1) return undefined;
		const value = args[index + 1];
		if (!value || value.startsWith("--")) {
			console.error(`${name} requires a selector argument.`);
			process.exit(1);
		}
		return value;
	}

	const outDir = resolve(root, readFlag("--out", ".impeccable/review"));
	const urlPath = readFlag("--path", "/");
	const clickSelector = requireFlagValue("--click");
	const waitForSelector = requireFlagValue("--wait-for");
	const captureActive = !clickSelector && !args.includes("--no-active");
	const entryPolicy = loadEntryPolicy(root);

	if (!existsSync(resolve(root, "build/index.html"))) {
		console.error("Missing build/index.html. Run `npm run build` before `npm run screenshot`.");
		process.exit(1);
	}

	function findFreePort() {
		return new Promise((resolvePort, rejectPort) => {
			const server = createServer();
			server.unref();
			server.on("error", rejectPort);
			server.listen(0, "127.0.0.1", () => {
				const addr = server.address();
				const port = typeof addr === "object" && addr !== null ? addr.port : 4179;
				server.close(() => resolvePort(port));
			});
		});
	}

	async function waitForServer(url, timeoutMs = 15_000) {
		const deadline = Date.now() + timeoutMs;
		while (Date.now() < deadline) {
			try {
				const res = await fetch(url);
				if (res.ok) return true;
			} catch {
				// retry until preview is ready
			}
			await new Promise((done) => setTimeout(done, 200));
		}
		return false;
	}

	const port = await findFreePort();
	const baseUrl = `http://127.0.0.1:${port}`;
	const targetUrl = new URL(urlPath, baseUrl).toString();
	const viteBin = resolve(root, "node_modules/vite/bin/vite.js");

	mkdirSync(outDir, { recursive: true });

	const preview = spawn(
		process.execPath,
		[viteBin, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
		{ cwd: root, stdio: ["ignore", "ignore", "pipe"], detached: true },
	);

	let previewStderr = "";
	preview.stderr.on("data", (chunk) => {
		previewStderr += chunk.toString();
	});

	const summary = {
		url: targetUrl,
		outDir,
		interaction:
			clickSelector || waitForSelector
				? { click: clickSelector ?? null, waitFor: waitForSelector ?? null }
				: null,
		consoleErrors: [],
		pageErrors: [],
		viewports: {},
	};

	let abortReason = "";

	try {
		const ready = await waitForServer(baseUrl);
		if (!ready) {
			console.error(`Preview server failed to start: ${previewStderr.slice(-400)}`);
			process.exit(1);
		}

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
					summary.pageErrors.push({ viewport: vp.name, message: err.message });
				});
				page.on("console", (msg) => {
					if (msg.type() === "error") {
						summary.consoleErrors.push({ viewport: vp.name, text: msg.text() });
					}
				});

				await page.goto(targetUrl, { waitUntil: "networkidle", timeout: 20_000 });
				await page.waitForTimeout(400);

				if (clickSelector) {
					const clicked = await page
						.click(clickSelector, { timeout: 10_000 })
						.then(() => true)
						.catch(() => false);
					if (!clicked) {
						abortReason = `--click selector was not clickable within 10s: ${clickSelector}`;
						await context.close();
						break;
					}
					await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
					await page.waitForTimeout(400);
				}

				if (waitForSelector) {
					const appeared = await page
						.waitForSelector(waitForSelector, { state: "visible", timeout: 10_000 })
						.then(() => true)
						.catch(() => false);
					if (!appeared) {
						abortReason = `--wait-for selector never became visible within 10s: ${waitForSelector}`;
						await context.close();
						break;
					}
				}

				const file = resolve(outDir, `${vp.name}.png`);
				await page.screenshot({ path: file, fullPage: true });

				const metrics = await page.evaluate(() => ({
					scrollWidth: document.documentElement.scrollWidth,
					innerWidth: window.innerWidth,
					horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
				}));

				let activeFile = null;
				let activeClicked = null;
				if (captureActive) {
					const buttons = page.locator("button:visible, [role='button']:visible");
					const count = await buttons.count().catch(() => 0);
					const candidates = [];
					for (let i = 0; i < count; i += 1) {
						const meta = await buttons
							.nth(i)
							.evaluate((el) => {
								const text = (el.textContent || "").trim().replace(/\s+/g, " ");
								const aria = (el.getAttribute("aria-label") || "").trim();
								return {
									label: text || aria,
									role: el.getAttribute("role") || "",
									hasAriaPressed: el.hasAttribute("aria-pressed"),
									hasAriaChecked: el.hasAttribute("aria-checked"),
									hasAriaSelected: el.hasAttribute("aria-selected"),
									hasNestedToggle: Boolean(
										el.querySelector(
											"input[type='checkbox'], input[type='radio'], [role='switch']",
										),
									),
								};
							})
							.catch(() => null);
						candidates.push(meta || { label: "" });
					}
					const chosen = selectEntryCandidate(candidates, entryPolicy);
					if (chosen) {
						const ok = await buttons
							.nth(chosen.index)
							.click({ timeout: 5_000 })
							.then(() => true)
							.catch(() => false);
						if (ok) {
							await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
							await page.waitForTimeout(450);
							activeFile = resolve(outDir, `${vp.name}-active.png`);
							activeClicked = chosen.label;
							await page.screenshot({ path: activeFile, fullPage: true });
						}
					}
				}

				summary.viewports[vp.name] = { file, activeFile, activeClicked, ...metrics };
				await context.close();
			}
		} finally {
			await browser.close();
		}
	} finally {
		for (const signal of ["SIGTERM", "SIGKILL"]) {
			try {
				if (preview.pid) process.kill(-preview.pid, signal);
			} catch {
				// already exited
			}
		}
	}

	console.log(JSON.stringify(summary, null, 2));
	if (abortReason) console.error(`screenshot: ${abortReason}`);
	if (abortReason || summary.consoleErrors.length > 0 || summary.pageErrors.length > 0) {
		process.exit(1);
	}
}

function isMain() {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
}

if (isMain()) {
	await runCli(process.argv.slice(2));
}
