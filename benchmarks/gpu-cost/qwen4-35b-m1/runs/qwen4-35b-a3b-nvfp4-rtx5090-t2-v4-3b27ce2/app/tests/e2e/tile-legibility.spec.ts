import { expect, test } from "@playwright/test";
import { BOARD } from "../../src/lib/engine/board";
import { launchMatch, trackErrors } from "./helpers";

/**
 * QA-1 regression: every perimeter tile must carry a fully legible full name
 * and a visible price/telemetry readout at every viewport — including the
 * 390x844 phone layout, where the board previously collapsed tile names to
 * 5.5px short labels and hid readouts.
 */
test.describe("tile legibility", () => {
	test("every tile shows its full name and readout without clipping", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMatch(page, 2);

		const viewport = page.viewportSize();
		if (!viewport) throw new Error("missing viewport size");
		const minNameFont = viewport.width <= 540 ? 8 : 7;

		// BOARD is JSON-serializable engine data — pass it into the browser context.
		const audit = await page.evaluate((board: typeof BOARD) => {
			const clipped = (el: Element) =>
				el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
			return board.map((space, index) => {
				const tile = document.querySelector(`[data-space="${index}"]`);
				if (!tile) throw new Error(`missing tile ${index}`);
				const name = tile.querySelector(".name");
				const readout = tile.querySelector(".readout");
				if (!name || !readout) throw new Error(`tile ${index} missing name/readout`);
				const nameCs = getComputedStyle(name);
				const readoutCs = getComputedStyle(readout);
				return {
					index,
					nameMatches: name.textContent?.trim() === space.name,
					nameFont: parseFloat(nameCs.fontSize),
					nameVisible: nameCs.display !== "none" && name.getBoundingClientRect().height > 0,
					nameClipped: clipped(name),
					readoutText: readout.textContent?.trim() ?? "",
					readoutFont: parseFloat(readoutCs.fontSize),
					readoutVisible:
						readoutCs.display !== "none" && readout.getBoundingClientRect().height > 0,
					readoutClipped: readoutCs.display !== "none" && clipped(readout),
				};
			});
		}, BOARD);

		expect(audit).toHaveLength(BOARD.length);
		for (const tile of audit) {
			// Full engine name, never a short label or gibberish truncation.
			expect(BOARD[tile.index]).toBeDefined();
			expect(tile.nameMatches, `tile ${tile.index} name`).toBe(true);
			expect(tile.nameVisible).toBe(true);
			expect(tile.nameFont).toBeGreaterThanOrEqual(minNameFont);
			expect(tile.nameClipped).toBe(false);
			// Price/telemetry readout stays visible (never display:none).
			expect(tile.readoutVisible).toBe(true);
			expect(tile.readoutText.length).toBeGreaterThan(0);
			expect(tile.readoutFont).toBeGreaterThanOrEqual(7);
			expect(tile.readoutClipped).toBe(false);
		}

		expect(errors).toEqual([]);
	});

	test("phone board fills the viewport and keeps ships in their tile dock", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMatch(page, 2);

		const viewport = page.viewportSize();
		if (!viewport) throw new Error("missing viewport size");

		// The portrait board must use the screen's space (no dead margins).
		const frame = await page.locator(".board-frame").evaluate((el) => {
			const rect = el.getBoundingClientRect();
			return { w: rect.width, h: rect.height, scrollW: document.documentElement.scrollWidth };
		});
		expect(frame.scrollW).toBeLessThanOrEqual(viewport.width);
		if (viewport.width <= 540 && viewport.height > viewport.width) {
			// Portrait phone: the frame should span nearly the full viewport height.
			expect(frame.h).toBeGreaterThanOrEqual(viewport.height * 0.85);
			expect(frame.w).toBeGreaterThanOrEqual(viewport.width * 0.9);
		}

		// Token placement mirrors the CSS tile split: each ship must sit inside
		// its tile's lower docking band, never over the name body.
		const dockAudit = await page.evaluate(() =>
			[...document.querySelectorAll("[data-player-id]")].map((token) => {
				const tokenId = token.getAttribute("data-player-id");
				const space = token.getAttribute("data-space");
				const tile = document.querySelector(`[data-space="${space}"]`);
				if (!tile) throw new Error(`token ${tokenId} points at missing tile ${space}`);
				const t = token.getBoundingClientRect();
				const r = tile.getBoundingClientRect();
				return {
					tokenId,
					insideX: t.left >= r.left - 1 && t.right <= r.right + 1,
					insideY: t.top >= r.top - 1 && t.bottom <= r.bottom + 1,
					inDockBand: t.top >= r.top + r.height * 0.5,
				};
			}),
		);
		expect(dockAudit).toHaveLength(2);
		for (const dock of dockAudit) {
			expect(dock.insideX, `${dock.tokenId} x overflow`).toBe(true);
			expect(dock.insideY, `${dock.tokenId} y overflow`).toBe(true);
			expect(dock.inDockBand, `${dock.tokenId} outside dock band`).toBe(true);
		}

		expect(errors).toEqual([]);
	});
});
