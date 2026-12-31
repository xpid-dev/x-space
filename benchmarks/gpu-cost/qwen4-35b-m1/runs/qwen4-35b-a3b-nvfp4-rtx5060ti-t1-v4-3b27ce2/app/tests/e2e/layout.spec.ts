import { expect, type Page, test } from "@playwright/test";

/**
 * Layout regression coverage from the Milestone 1 QA pass:
 * - tablet (768x1024): every tile readout renders in full — no hidden or
 *   ellipsized price/special-space lines (QA-1).
 * - mobile (390x844) 4-player game: the docked Command Deck fits its card —
 *   the dispatch log scrolls inside the visible deck instead of being clipped
 *   by the panel edge (QA-2).
 * - all four ships start docked on Earth: hull rects must never overlap
 *   inside a shared 2×2 bay (REV-3).
 */

async function launchGame(page: Page, players: number): Promise<void> {
	await page.goto("/");
	await page.getByRole("button", { name: new RegExp(`${players}\\s*PLAYERS`, "i") }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-tile]")).toHaveCount(28);
	await page.evaluate(() => document.fonts.ready);
}

test("every tile readout renders in full on the tablet board", async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await launchGame(page, 2);

	const report = await page.locator("[data-tile]").evaluateAll((tiles) =>
		tiles.map((tile) => {
			const readout = tile.querySelector(".tile-readout");
			const tileBox = tile.getBoundingClientRect();
			const readoutBox = readout?.getBoundingClientRect();
			return {
				index: tile.getAttribute("data-tile") ?? "?",
				text: readout?.textContent?.trim() ?? "",
				visible: readoutBox !== undefined && readoutBox.height > 0 && readoutBox.width > 0,
				hClipped: readout ? readout.scrollWidth > readout.clientWidth + 1 : true,
				vClipped:
					readoutBox !== undefined &&
					(readoutBox.bottom > tileBox.bottom + 1 || readoutBox.top < tileBox.top - 1),
			};
		}),
	);

	expect(report).toHaveLength(28);
	for (const entry of report) {
		expect(entry.visible, `tile ${entry.index} readout is not rendered`).toBe(true);
		expect(entry.text, `tile ${entry.index} readout is empty`).not.toBe("");
		expect(entry.hClipped, `tile ${entry.index} readout clips horizontally`).toBe(false);
		expect(entry.vClipped, `tile ${entry.index} readout clips vertically`).toBe(false);
	}
});

test("the docked mobile command deck fits with a 4-ship fleet", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await launchGame(page, 4);

	const deck = page.locator(".command-deck");
	await expect(deck).toBeVisible();

	const fit = await deck.evaluate((el) => ({
		clientH: el.clientHeight,
		scrollH: el.scrollHeight,
	}));
	expect(fit.scrollH, "deck content overflows the card").toBeLessThanOrEqual(fit.clientH + 1);

	const logFit = await page.evaluate(() => {
		const deckEl = document.querySelector(".command-deck");
		const logEl = document.querySelector(".dispatch-log");
		if (!deckEl || !logEl) return null;
		const deckBox = deckEl.getBoundingClientRect();
		const logBox = logEl.getBoundingClientRect();
		return {
			insideDeck: logBox.bottom <= deckBox.bottom + 1,
			logH: logBox.height,
		};
	});
	if (!logFit) throw new Error("deck or dispatch log missing");
	expect(logFit.insideDeck, "dispatch log escapes the deck card").toBe(true);
	expect(logFit.logH, "dispatch log window too short to scroll").toBeGreaterThanOrEqual(30);
});

test("docked ship tokens never overlap on the shared Earth tile", async ({ page }) => {
	await launchGame(page, 4);

	const overlaps = await page.locator("[data-player]").evaluateAll((tokens) => {
		const rects = tokens.map((token) => ({
			id: token.getAttribute("data-player") ?? "?",
			box: token.getBoundingClientRect(),
		}));
		const hits: string[] = [];
		for (let i = 0; i < rects.length; i += 1) {
			const a = rects[i];
			if (!a) continue;
			for (let j = i + 1; j < rects.length; j += 1) {
				const b = rects[j];
				if (!b) continue;
				const overlapW = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
				const overlapH = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
				if (overlapW > 0.5 && overlapH > 0.5) hits.push(`${a.id} overlaps ${b.id}`);
			}
		}
		return hits;
	});

	expect(overlaps).toEqual([]);
});
