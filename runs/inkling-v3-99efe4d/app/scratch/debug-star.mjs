import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const server = spawn(
	"npm",
	["run", "preview", "--", "--host", "127.0.0.1", "--port", "4173", "--strictPort"],
	{ stdio: "inherit" },
);
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (msg) => console.log("[console]", msg.type(), msg.text().slice(0, 200)));
await page.goto("http://127.0.0.1:4173/?seed=44");
await page.waitForSelector("[data-testid=start-button]");
await page.click("[data-testid=start-button]");
await page.waitForSelector("[data-testid=board]");
await page.waitForTimeout(2000);
const info = await page.evaluate(() => {
	const c = document.querySelector(".starfield-canvas");
	if (!c) return { exists: false };
	const rect = c.getBoundingClientRect();
	const dpr = window.devicePixelRatio;
	const ctx = c.getContext("2d");
	const sample = ctx
		? ctx.getImageData(
				Math.floor((rect.width / 2) * dpr) - 1,
				Math.floor((rect.height / 2) * dpr) - 1,
				3,
				3,
			).data
		: null;
	return {
		exists: true,
		className: c.className,
		rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
		width: c.width,
		height: c.height,
		dpr,
		visibleCss: getComputedStyle(c).display,
		opacity: getComputedStyle(c).opacity,
		zIndex: getComputedStyle(c).zIndex,
		overflow: getComputedStyle(c).overflow,
		parent: c.parentElement?.className,
		parentDisplay: getComputedStyle(c.parentElement).display,
		sample,
		boardStyle: getComputedStyle(document.querySelector(".board")).position,
	};
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
server.kill("SIGTERM");
process.exit(0);
