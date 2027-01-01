import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page): Promise<void> {
	await page.goto("/?test=1");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-choreography]")).toBeVisible();
}

/** Every tile name must render in full: no ellipsis, no clipped scroll box. */
async function expectAllTileNamesLegible(page: Page): Promise<void> {
	const clipped = await page.evaluate(() => {
		const bad: string[] = [];
		for (const tile of document.querySelectorAll('[data-testid^="tile-"]')) {
			const name = tile.querySelector("[data-tile-name]");
			if (!name) {
				bad.push(`${tile.getAttribute("data-testid")}: missing name`);
				continue;
			}
			const text = name.textContent ?? "";
			if (text.includes("…") || text.trim().length === 0) {
				bad.push(`${tile.getAttribute("data-testid")}: bad text ${JSON.stringify(text)}`);
			}
			if (name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1) {
				bad.push(
					`${tile.getAttribute("data-testid")}: name clipped scroll ${name.scrollWidth}x${name.scrollHeight} client ${name.clientWidth}x${name.clientHeight}`,
				);
			}
			// Probe-style sweep: no descendant of the tile may overflow its box.
			for (const el of tile.querySelectorAll("*")) {
				const html = el as HTMLElement;
				if (html.scrollWidth > html.clientWidth + 1) {
					bad.push(
						`${tile.getAttribute("data-testid")}: <${html.tagName.toLowerCase()}> ${JSON.stringify(html.textContent?.slice(0, 24))} scrollW ${html.scrollWidth} > clientW ${html.clientWidth}`,
					);
				}
			}
		}
		return bad;
	});
	expect(clipped).toEqual([]);
	await expect(page.locator("[data-tile-name]")).toHaveCount(28);
}

test.describe("tile names", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("all 28 names are fully legible at the project viewport", async ({ page }) => {
		await launch(page);
		await expectAllTileNamesLegible(page);
	});

	test("all 28 names are fully legible at 768x1024", async ({ page }) => {
		await page.setViewportSize({ width: 768, height: 1024 });
		await launch(page);
		await expectAllTileNamesLegible(page);
	});
});
