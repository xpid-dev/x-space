import { expect, test } from "@playwright/test";

// Runs at the phone viewport in every project: tile typography must stay
// legible (≥9px names, ≥10px prices, no clipped name text) at 390×844.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("mobile perimeter tiles keep full names and prices legible", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "2", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();

	const tiles = await page.evaluate(() => {
		const report: {
			name: string;
			nameFontPx: number;
			nameOverflows: boolean;
			nameText: string;
			priceFontPx: number | null;
			priceText: string | null;
		}[] = [];
		for (const tile of document.querySelectorAll("[data-space-name]")) {
			const nameSpan = tile.querySelector(":scope > div > span");
			const priceSpan = tile.querySelectorAll(":scope > div > span")[1];
			if (!nameSpan) continue;
			report.push({
				name: tile.getAttribute("data-space-name") ?? "",
				nameFontPx: parseFloat(getComputedStyle(nameSpan).fontSize),
				// Vertical writing mode on phones: overflow can escape on either axis.
				nameOverflows:
					nameSpan.scrollWidth > nameSpan.clientWidth + 1 ||
					nameSpan.scrollHeight > nameSpan.clientHeight + 1,
				nameText: nameSpan.textContent?.trim() ?? "",
				priceFontPx: priceSpan ? parseFloat(getComputedStyle(priceSpan).fontSize) : null,
				priceText: priceSpan?.textContent?.trim() ?? null,
			});
		}
		return report;
	});

	expect(tiles).toHaveLength(28);
	for (const tile of tiles) {
		// Full name, rendered with CSS uppercase (textContent keeps source case).
		expect(tile.nameText.toUpperCase(), tile.name).toBe(tile.name.toUpperCase());
		expect(tile.nameFontPx, tile.name).toBeGreaterThanOrEqual(9);
		expect(tile.nameOverflows, tile.name).toBe(false);
		// Priced / card / corner sub-lines render at a readable size.
		if (tile.priceFontPx !== null) expect(tile.priceFontPx, tile.name).toBeGreaterThanOrEqual(10);
	}
	expect(tiles.some((t) => t.name === "Subspace Transmission")).toBe(true);
	expect(tiles.some((t) => t.name === "Sombrero")).toBe(true);
	const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(scrollWidth).toBeLessThanOrEqual(390);
	expect(errors).toEqual([]);
});
