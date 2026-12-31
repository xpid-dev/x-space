/**
 * Regression coverage for the token/docking-bay coupling (remediation REV-3):
 * ship tokens must fit inside their 2×2 bay slot at every layout so ships
 * sharing a tile never overlap. The original bug sized tokens independently
 * of bayRect, so every verify viewport rendered overlapping hulls on Earth.
 */

import { describe, expect, it } from "vitest";
import { type BoardLayout, bayRect, computeLayout, restPosition, slotRect } from "./geometry";

const VIEWPORTS: readonly (readonly [number, number])[] = [
	[390, 844], // mobile verify viewport
	[768, 1024], // tablet verify viewport
	[1440, 900], // desktop verify viewport
	[320, 480], // extreme narrow band
	[600, 400], // short landscape
	[2560, 1440], // large desktop
];

/** Smallest 2×2 bay slot edge across the whole ring (px). */
function smallestSlotEdge(layout: BoardLayout): number {
	let min = Number.POSITIVE_INFINITY;
	for (const tile of layout.tiles) {
		const bay = bayRect(tile);
		min = Math.min(min, bay.w / 2, bay.h / 2);
	}
	return min;
}

describe("computeLayout docking geometry", () => {
	it.each(VIEWPORTS)("ship tokens fit their bay slots at %d x %d", (width, height) => {
		const layout = computeLayout(width, height);
		expect(layout.tokenSize).toBeGreaterThan(0);
		expect(layout.tokenSize).toBeLessThanOrEqual(smallestSlotEdge(layout) + 1e-6);

		layout.tiles.forEach((tile, tileIndex) => {
			for (let playerId = 0; playerId < 4; playerId += 1) {
				const slot = slotRect(playerId, tile);
				const { x, y } = restPosition(layout, playerId, tileIndex);
				// The token rect must sit entirely inside its slot (disjoint slots
				// then guarantee no two hulls ever overlap on a shared tile).
				expect(x).toBeGreaterThanOrEqual(slot.x - 1e-6);
				expect(y).toBeGreaterThanOrEqual(slot.y - 1e-6);
				expect(x + layout.tokenSize).toBeLessThanOrEqual(slot.x + slot.w + 1e-6);
				expect(y + layout.tokenSize).toBeLessThanOrEqual(slot.y + slot.h + 1e-6);
			}
		});
	});

	it("clamps the token to the slot where the raw candidate would overflow", () => {
		// Desktop: the unconstrained candidate (24px) exceeds the smallest slot
		// edge, so the clamp — not the candidate — must decide the token size.
		const layout = computeLayout(1440, 900);
		expect(layout.tokenSize).toBeLessThanOrEqual(smallestSlotEdge(layout) + 1e-6);
		expect(layout.tokenSize).toBeLessThan(24);
	});
});
