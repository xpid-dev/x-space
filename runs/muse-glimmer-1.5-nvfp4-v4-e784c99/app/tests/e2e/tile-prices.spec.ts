import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

// QA-1 regression: property/galaxy prices must be visible on every priced
// tile, including left/right side strips and at 390x844 (mobile project).
// [index, price] for all 16 properties + 4 galaxies; corners/cards have none.
const PRICES: readonly (readonly [number, number])[] = [
	[1, 60],
	[2, 80],
	[3, 200],
	[5, 100],
	[6, 120],
	[8, 140],
	[9, 160],
	[10, 250],
	[12, 180],
	[13, 200],
	[15, 220],
	[16, 240],
	[17, 300],
	[19, 260],
	[20, 280],
	[22, 320],
	[23, 360],
	[24, 350],
	[26, 380],
	[27, 400],
];

test("every tile shows its orbital index, name, and price readout", async ({
	page,
}: {
	page: Page;
}) => {
	await page.goto("/?dice=1,2");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");

	// All 28 tiles: visible index chip and name.
	for (let index = 0; index < 28; index++) {
		const tile = page.locator(`[data-index="${index}"]`);
		await expect(tile).toHaveCount(1);
		await expect(tile.locator(".index")).toBeVisible();
		await expect(tile.locator(".name")).toBeVisible();
	}

	// Every priced tile: a visible ".price" with the exact "NNN CR" readout.
	// toBeVisible() fails on display:none / zero-size boxes, so this pins QA-1.
	for (const [index, price] of PRICES) {
		const priceEl = page.locator(`[data-index="${index}"] .price`);
		await expect(priceEl).toHaveCount(1);
		await expect(priceEl).toBeVisible();
		await expect(priceEl).toHaveText(`${price} CR`);
	}
});
