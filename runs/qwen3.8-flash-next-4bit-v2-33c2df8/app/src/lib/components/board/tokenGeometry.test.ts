/**
 * Deterministic unit tests for the board-view geometry (still headless —
 * `tokenGeometry.ts` is pure TypeScript, like everything under src/lib/engine).
 * Guards the DESIGN-BRIEF floor: 2×2 token sub-grids keep up to four ships on
 * one tile visually separate and inside the tile (no overlap, no clipping).
 */

import { describe, expect, test } from "vitest";
import { BOARD, boardAt } from "$lib/engine/board";
import { chordLeg, flyPath, isChordHop, slotCenter } from "./tokenGeometry";

/** Half of the largest rendered ship dot, as a percentage of a 624–790px board. */
const TOKEN_HALF_PCT = 1.35;

function inOwnCell(spaceIndex: number, x: number, y: number): boolean {
	const space = boardAt(spaceIndex);
	const xBand = Math.floor(x / 12.5);
	const yBandFromTop = Math.floor((100 - y) / 12.5); // y is measured from the bottom
	return xBand === space.col && yBandFromTop === space.row;
}

describe("token slot geometry", () => {
	test("every one of the 112 slot centres lands inside its own tile cell", () => {
		for (const space of BOARD) {
			for (let slot = 0; slot < 4; slot++) {
				const center = slotCenter(space, slot);
				expect(inOwnCell(space.index, center.x, center.y)).toBe(true);
			}
		}
	});

	test("four ships on one tile are at least 2.5 board-% apart (dots are ~2.1% wide)", () => {
		for (const space of BOARD) {
			const centers = [0, 1, 2, 3].map((slot) => slotCenter(space, slot));
			for (let a = 0; a < 4; a++) {
				for (let b = a + 1; b < 4; b++) {
					const gap = Math.hypot(centers[a].x - centers[b].x, centers[a].y - centers[b].y);
					expect(gap).toBeGreaterThan(2.5);
				}
			}
		}
	});

	test("every slot centre keeps a fully rendered 13px token inside the board box", () => {
		for (const space of BOARD) {
			for (let slot = 0; slot < 4; slot++) {
				const center = slotCenter(space, slot);
				expect(center.x).toBeGreaterThanOrEqual(TOKEN_HALF_PCT);
				expect(center.x).toBeLessThanOrEqual(100 - TOKEN_HALF_PCT);
				expect(center.y).toBeGreaterThanOrEqual(TOKEN_HALF_PCT);
				expect(center.y).toBeLessThanOrEqual(100 - TOKEN_HALF_PCT);
			}
		}
	});

	test("fly paths wrap the ring cleanly and keep the wrap-around chord short", () => {
		// 26 → 2 with the wrap through Earth (indices 27 and 0), then one step further.
		const wrapChord = flyPath([27, 0, 1, 2], 0);
		expect(wrapChord).toHaveLength(4);
		// Consecutive entries sit in ring-adjacent cells — nothing teleports across the void.
		const ringSteps: [number, number][] = [
			[27, 0],
			[0, 1],
			[1, 2],
		];
		for (const [from, to] of ringSteps) {
			const a = slotCenter(boardAt(from), 0);
			const b = slotCenter(boardAt(to), 0);
			expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(14); // ≤ one cell diagonal
		}
	});

	test("isChordHop separates ring steps from warp chords", () => {
		// Ring-adjacent steps (including the wrap around Earth) are not chords.
		expect(isChordHop(24, 25)).toBe(false);
		expect(isChordHop(27, 0)).toBe(false);
		expect(isChordHop(13, 14)).toBe(false);
		// The Wormhole pair (7 ↔ 21, 14 apart) and any 5+ leap cross the void.
		expect(isChordHop(7, 21)).toBe(true);
		expect(isChordHop(21, 7)).toBe(true);
		expect(isChordHop(21, 0)).toBe(true); // warp exit re-crossing the Earth orbit
		expect(isChordHop(4, 21)).toBe(true); // Hyperjump-style 17-space jump
	});

	test("chordLeg finds the first void-crossing hop in a travelled path", () => {
		// Full Wormhole Transit roll: step 2..7, then one chord 7 → 21.
		expect(chordLeg([2, 3, 4, 5, 6, 7, 21])).toEqual([7, 21]);
		// Chained gate exit (landed on 7, warped on to 21, then warped back).
		expect(chordLeg([21, 7])).toEqual([21, 7]);
		// Ordinary wrap-around travel around the ring contains no chord hop…
		expect(chordLeg([25, 26, 27, 0, 1, 2, 3, 4, 5, 6])).toBeNull();
		// …and neither does a jump that only steps one tile.
		expect(chordLeg([0], 24)).toBeNull();
		// With a start anchor, the very first hop can be the chord (17-space jump).
		expect(chordLeg([21, 22, 23], 4)).toEqual([4, 21]);
		expect(chordLeg([])).toBeNull();
	});
});
