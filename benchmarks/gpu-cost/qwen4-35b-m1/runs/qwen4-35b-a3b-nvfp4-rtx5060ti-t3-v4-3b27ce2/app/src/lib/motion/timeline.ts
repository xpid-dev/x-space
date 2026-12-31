/**
 * Pure beat-planner for the view-layer choreography queue
 * (docs/DESIGN-BRIEF.md §5 timing budgets).
 *
 * The engine settles synchronously before any animation, so the full event
 * list is known up front — the planner can therefore reserve effect beats
 * and scale per-tile flight pacing with an explicit formula:
 *
 *   perTile = floor(clamp((BUDGET − fixedBeats) / tiles, TILE_MIN, TILE_MAX))
 *
 * If the nominal fixed beats would push perTile below TILE_MIN (the extreme
 * 12-tile roll ending in a wormhole), fixed beats compress toward their
 * floors so the single-turn total never breaches TURN_BUDGET_MS while tile
 * pacing stays as readable as the budget allows.
 */

import type { GameEvent } from "$lib/engine/types";

/** Hard ceiling for any single normal-speed turn (AGENTS.md / DESIGN-BRIEF §5). */
export const TURN_BUDGET_MS = 3200;

export interface TurnTimeline {
	readonly diceTumbleMs: number;
	readonly diceSettleMs: number;
	/** 0 when the turn has no flight (trapped non-doubles roll). */
	readonly perTileMs: number;
	readonly arrivalMs: number;
	readonly warpMs: number;
	readonly captureMs: number;
	readonly tiles: number;
	readonly totalMs: number;
}

const DICE_NOMINAL = { tumble: 760, settle: 200 } as const;
const DICE_FLOOR = { tumble: 650, settle: 180 } as const;
const ARRIVAL_NOMINAL = 200;
const ARRIVAL_FLOOR = 180;
const WARP_NOMINAL = 820;
const WARP_FLOOR = 750;
const CAPTURE_NOMINAL = 760;
const CAPTURE_FLOOR = 700;
const TILE_MIN = 160;
const TILE_MAX = 220;
/** Only reachable in the compressed extreme case (12 tiles + effect beat). */
const TILE_HARD_MIN = 120;

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

export function planTimeline(events: readonly GameEvent[]): TurnTimeline {
	const move = events.find((event) => event.type === "move");
	const warp = events.find((event) => event.type === "warp");
	const capture = events.find((event) => event.type === "blackHoleCapture");
	const tiles = move ? move.path.length : 0;

	let tumble: number = DICE_NOMINAL.tumble;
	let settle: number = DICE_NOMINAL.settle;
	let arrival: number = ARRIVAL_NOMINAL;
	let warpMs = warp ? WARP_NOMINAL : 0;
	let captureMs = capture ? CAPTURE_NOMINAL : 0;
	let perTile = 0;

	if (tiles > 0) {
		const fixed = tumble + settle + arrival + warpMs + captureMs;
		if ((TURN_BUDGET_MS - fixed) / tiles < TILE_MIN) {
			tumble = DICE_FLOOR.tumble;
			settle = DICE_FLOOR.settle;
			arrival = ARRIVAL_FLOOR;
			warpMs = warp ? WARP_FLOOR : 0;
			captureMs = capture ? CAPTURE_FLOOR : 0;
		}
		const compressedFixed = tumble + settle + arrival + warpMs + captureMs;
		perTile = Math.floor(
			clamp((TURN_BUDGET_MS - compressedFixed) / tiles, TILE_HARD_MIN, TILE_MAX),
		);
	}

	const totalMs =
		tiles === 0
			? tumble + settle
			: tumble + settle + tiles * perTile + arrival + warpMs + captureMs;

	return {
		diceTumbleMs: tumble,
		diceSettleMs: settle,
		perTileMs: perTile,
		arrivalMs: tiles === 0 ? 0 : arrival,
		warpMs,
		captureMs,
		tiles,
		totalMs,
	};
}
