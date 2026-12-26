/**
 * Movement simulation — pure step/travel arithmetic for Space Monopoly.
 *
 * Pure: no DOM, no Svelte, no Math.random. The canonical move rules live here:
 * one-shot wormhole warps (7→21 / 21→7), Earth credits on the landing cell
 * (+200 per crossing), and no wormhole re-trigger inside card effects (those
 * write the position directly in `cards.ts`).
 *
 * No GameState is produced or consumed here — this module is a pure path
 * calculator consumed by `game.ts`.
 */

import {
	BOARD_SIZE,
	EARTH_CREDITS,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";

export interface Travel {
	path: number[];
	earthCredits: number;
	pos: number;
	landedOn: number;
	warped: boolean;
}

function simulateSteps(start: number, roll: number): { steps: number[]; earthCredits: number } {
	const steps: number[] = [];
	let earthCredits = 0;
	let pos = start;
	for (let i = 0; i < roll; i++) {
		pos = (pos + 1) % BOARD_SIZE;
		steps.push(pos);
		if (pos === EARTH_INDEX) earthCredits += EARTH_CREDITS;
	}
	return { steps, earthCredits };
}

/**
 * Simulate a full move from `start` for `roll` cells.
 * Applies the one-shot wormhole warp (7→21 / 21→7). The warp itself is a
 * jump (no per-cell steps), but its Earth crossing is counted exactly once.
 */
export function simulateTravel(start: number, roll: number): Travel {
	const { steps, earthCredits } = simulateSteps(start, roll);
	const landedOn = steps[steps.length - 1];
	let pos = landedOn;
	let warped = false;
	let finalCredits = earthCredits;
	let path = [...steps];

	if (landedOn === WORMHOLE_ALPHA_INDEX) {
		// Warp forward 14 spaces: 7 → 21. Contains no Earth, no credit.
		warped = true;
		pos = WORMHOLE_BETA_INDEX;
		path = [...steps, pos];
	} else if (landedOn === WORMHOLE_BETA_INDEX) {
		// Warp forward 14 spaces: 21 → 7. Crosses Earth (space 0) once → +200.
		warped = true;
		pos = WORMHOLE_ALPHA_INDEX;
		finalCredits += EARTH_CREDITS;
		path = [...steps, pos];
	}

	return { path, earthCredits: finalCredits, pos, landedOn, warped };
}
