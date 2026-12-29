import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import { cellForIndex, NARROW_LONG_NAMES, SHORT_NAMES, tokenPercent } from "./ring";

describe("cellForIndex", () => {
	it("places corners at 0/7/14/21 on the 8x8 perimeter", () => {
		expect(cellForIndex(0)).toEqual({ col: 8, row: 8 });
		expect(cellForIndex(7)).toEqual({ col: 1, row: 8 });
		expect(cellForIndex(14)).toEqual({ col: 1, row: 1 });
		expect(cellForIndex(21)).toEqual({ col: 8, row: 1 });
	});
});

describe("tokenPercent", () => {
	// Overlay = grid content box (board minus padding); board height includes
	// the 56px turn-banner strip on desktop. Token size mirrors the CSS
	// clamp(16px, 3.2vmin, 28px), where vmin is the smaller viewport side.
	const GEOMETRIES = [
		{
			name: "desktop 1280x720",
			overlay: { width: 1264, height: 648, gapX: 6, gapY: 6 },
			token: 23,
		},
		{
			name: "desktop 1440x900",
			overlay: { width: 1424, height: 828, gapX: 6, gapY: 6 },
			token: 28,
		},
		{ name: "mobile 390x844", overlay: { width: 382, height: 836, gapX: 4, gapY: 4 }, token: 16 },
	];

	for (const { name, overlay, token } of GEOMETRIES) {
		it(`keeps the whole token box inside its tile (${name})`, () => {
			const cellW = (overlay.width - 7 * overlay.gapX) / 8;
			const cellH = (overlay.height - 7 * overlay.gapY) / 8;
			for (let index = 0; index < 28; index++) {
				const { col, row } = cellForIndex(index);
				const tileLeft = (col - 1) * (cellW + overlay.gapX);
				const tileTop = (row - 1) * (cellH + overlay.gapY);
				for (let slot = 0; slot < 4; slot++) {
					const { left, top } = tokenPercent(index, slot, overlay);
					const cx = (left / 100) * overlay.width;
					const cy = (top / 100) * overlay.height;
					expect(cx - token / 2, `${name} x index ${index} slot ${slot}`).toBeGreaterThanOrEqual(
						tileLeft,
					);
					expect(cx + token / 2, `${name} x index ${index} slot ${slot}`).toBeLessThanOrEqual(
						tileLeft + cellW,
					);
					expect(cy - token / 2, `${name} y index ${index} slot ${slot}`).toBeGreaterThanOrEqual(
						tileTop,
					);
					expect(cy + token / 2, `${name} y index ${index} slot ${slot}`).toBeLessThanOrEqual(
						tileTop + cellH,
					);
				}
			}
		});
	}

	it("keeps the tile centre tap point clear of every token box", () => {
		// Centre point (0.5, 0.5) must fall outside every token's box with
		// margin to spare: slot x-centres at 0.25/0.75 leave a clear channel
		// down the middle of the tile (half-token 8px on mobile, 11.5px on
		// the 1264px board). The +2.5px margin is load-bearing: at 0.27/0.73
		// with 18px tokens the mobile clearance was 0.22px, which sub-pixel
		// rounding flipped into a probe occlusion.
		for (const overlay of [
			{ width: 382, height: 836, gapX: 4, gapY: 4, halfToken: 8 },
			{ width: 1264, height: 648, gapX: 6, gapY: 6, halfToken: 11.5 },
		]) {
			const cellW = (overlay.width - 7 * overlay.gapX) / 8;
			for (let index = 0; index < 28; index++) {
				const { col } = cellForIndex(index);
				const centreX = (col - 1) * (cellW + overlay.gapX) + cellW / 2;
				for (let slot = 0; slot < 4; slot++) {
					const { left } = tokenPercent(index, slot, overlay);
					const cx = (left / 100) * overlay.width;
					expect(Math.abs(cx - centreX), `index ${index} slot ${slot}`).toBeGreaterThanOrEqual(
						overlay.halfToken + 2.5,
					);
				}
			}
		}
	});

	it("gives four distinct, non-overlapping slots per space", () => {
		const overlay = { width: 1264, height: 648, gapX: 6, gapY: 6 };
		for (let index = 0; index < 28; index++) {
			const centres = [0, 1, 2, 3].map((slot) => tokenPercent(index, slot, overlay));
			expect(new Set(centres.map((c) => `${c.left},${c.top}`)).size).toBe(4);
			// Pairs separated by more than the token size on at least one
			// axis cannot overlap (token is 23px on this geometry).
			for (let a = 0; a < 4; a++) {
				for (let b = a + 1; b < 4; b++) {
					const dx = (Math.abs(centres[a].left - centres[b].left) / 100) * overlay.width;
					const dy = (Math.abs(centres[a].top - centres[b].top) / 100) * overlay.height;
					expect(dx > 23 || dy > 23, `index ${index} slots ${a}/${b}`).toBe(true);
				}
			}
		}
	});
});

describe("narrow tile labels", () => {
	it("short names are strictly shorter and every board name is accounted for", () => {
		for (const [full, short] of Object.entries(SHORT_NAMES)) {
			expect(BOARD.some((s) => s.name === full)).toBe(true);
			expect(short.length).toBeLessThan(full.length);
		}
		expect(SHORT_NAMES["Subspace Transmission"]).toBe("Subspace");
	});

	it("narrow long names are real single-word board names", () => {
		for (const name of NARROW_LONG_NAMES) {
			expect(BOARD.some((s) => s.name === name)).toBe(true);
			expect(name).not.toContain(" ");
		}
	});
});
