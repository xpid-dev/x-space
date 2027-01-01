import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

// Regression for QA-1: at 390px the 8-column ring made tiles ~43px wide,
// splitting names mid-word ("Wormhol/e Beta") and prices across lines, and
// the two-column standings strip clipped the second balance ("1,50").
// The 6x10 perimeter + stacked standings (mobile) and the readout caps
// (tablet) must keep every label whole.
async function assertLegible(page: Page) {
	await page.goto("/");
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("region", { name: "Space Monopoly board, 28 spaces" })).toBeVisible();

	// No horizontal overflow.
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);

	// Every tile shows its full name (not a mid-word-broken remnant) within
	// at most two word-boundary lines, and its readout stays on one line
	// inside the tile.
	const tiles = await page.evaluate(() => {
		return [...document.querySelectorAll("[data-space]")].map((tile) => {
			const name = tile.querySelector(".name");
			const readout = tile.querySelector(".readout");
			const style = name ? getComputedStyle(name) : null;
			const nameRect = name?.getBoundingClientRect();
			const readoutRect = readout?.getBoundingClientRect();
			const tileRect = tile.getBoundingClientRect();
			return {
				index: tile.getAttribute("data-space"),
				fullName: tile.getAttribute("data-space-name"),
				nameText: name?.textContent?.trim().replace(/\s+/g, " ") ?? "",
				nameHeight: nameRect?.height ?? 0,
				lineHeight: style ? Number.parseFloat(style.lineHeight) : 0,
				readoutHeight: readoutRect?.height ?? 0,
				readoutLineHeight: readout
					? Number.parseFloat(getComputedStyle(readout).lineHeight || "0")
					: 0,
				readoutWithinTile:
					readoutRect && tileRect
						? readoutRect.left >= tileRect.left + 3 && readoutRect.right <= tileRect.right - 3
						: false,
				nameWithinTile:
					nameRect && tileRect
						? nameRect.left >= tileRect.left + 3 && nameRect.right <= tileRect.right - 3
						: false,
				nowrap: readout ? getComputedStyle(readout).whiteSpace === "nowrap" : false,
			};
		});
	});
	expect(tiles).toHaveLength(28);
	for (const t of tiles) {
		expect(t.nameText, `tile ${t.index} name`).toBe(t.fullName);
		expect(t.nameHeight, `tile ${t.index} name lines`).toBeLessThanOrEqual(t.lineHeight * 2 + 1);
		expect(t.nowrap, `tile ${t.index} readout`).toBe(true);
		expect(t.readoutHeight, `tile ${t.index} readout lines`).toBeLessThanOrEqual(
			t.readoutLineHeight + 1,
		);
		expect(t.readoutWithinTile, `tile ${t.index} readout inside tile`).toBe(true);
		expect(t.nameWithinTile, `tile ${t.index} name inside tile`).toBe(true);
	}

	// Every standing shows the complete balance, fully inside the deck.
	const deckBox = await page.getByLabel("Command Deck").boundingBox();
	expect(deckBox).not.toBeNull();
	const standings = await page.locator(".standing-cr").evaluateAll((els) =>
		els.map((el) => ({
			text: el.textContent?.trim() ?? "",
			rect: el.getBoundingClientRect().toJSON(),
		})),
	);
	expect(standings.length).toBeGreaterThanOrEqual(2);
	for (const s of standings) {
		expect(s.text).toMatch(/^\d{1,3}(,\d{3})* CR$/);
		expect(s.rect.right).toBeLessThanOrEqual((deckBox?.x ?? 0) + (deckBox?.width ?? 0) + 1);
		expect(s.rect.left).toBeGreaterThanOrEqual((deckBox?.x ?? 0) - 1);
	}
}

test.describe("mobile 390x844", () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	test("tiles and fleet standings are fully legible", async ({ page }) => {
		await assertLegible(page);
	});
});

test.describe("tablet 768x1024", () => {
	test.use({ viewport: { width: 768, height: 1024 } });
	test("tiles and fleet standings are fully legible", async ({ page }) => {
		await assertLegible(page);
	});
});
