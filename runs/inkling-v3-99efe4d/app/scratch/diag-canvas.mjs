import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root = "/workspace";
function findFreePort() {
	return new Promise((res, rej) => {
		const s = createServer();
		s.unref();
		s.on("error", rej);
		s.listen(0, "127.0.0.1", () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});
}
const port = await findFreePort();
const viteBin = resolve(root, "node_modules/vite/bin/vite.js");
const preview = spawn(
	process.execPath,
	[viteBin, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
	{ cwd: root, stdio: ["ignore", "ignore", "pipe"], detached: true },
);
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch({ headless: true });
try {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
	page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
	await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
	await page.waitForTimeout(1500);
	const info = await page.evaluate(() => {
		const ids = [...document.querySelectorAll("[data-testid]")].map((el) =>
			el.getAttribute("data-testid"),
		);
		const bodyText = document.body.textContent.slice(0, 400);
		return { testids: ids, bodyText };
	});
	console.log(JSON.stringify(info, null, 2));
} finally {
	await browser.close();
	try {
		process.kill(-preview.pid, "SIGKILL");
	} catch {}
}
