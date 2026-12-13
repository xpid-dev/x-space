import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

function readFlag(name, fallback) {
	const index = args.indexOf(name);
	if (index === -1 || index + 1 >= args.length) return fallback;
	return args[index + 1];
}

const outDir = resolve(root, readFlag("--out", ".impeccable/review"));
const urlPath = readFlag("--path", "/");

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
	consoleErrors: [],
	pageErrors: [],
	viewports: {},
};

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
		];

		for (const vp of viewports) {
			const context = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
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

			const file = resolve(outDir, `${vp.name}.png`);
			await page.screenshot({ path: file, fullPage: true });

			const metrics = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
				horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
			}));

			summary.viewports[vp.name] = { file, ...metrics };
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
if (summary.consoleErrors.length > 0 || summary.pageErrors.length > 0) {
	process.exit(1);
}
