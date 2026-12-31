/**
 * View-layer choreography planner (pure + unit-testable).
 *
 * Turns an engine MoveTrace into staged beats per docs/DESIGN-BRIEF.md §5.
 * The engine settles synchronously; the store's director animates toward it.
 *
 * Timing-budget policy (the ≤ 3.2s worst-case ceiling is absolute; the brief's
 * per-beat ranges are targets that compress under budget pressure):
 *
 *   targets  dice 700 · settle 200 · arrival 220 · warp 800 · capture 750 ·
 *            tile 200 (clamped 160–220 by remaining budget)
 *   floors   dice 650 · settle 180 · arrival 180 · special (warp/capture) 250 ·
 *            tile 160
 *
 *   1. tileMs = clamp(floor((BUDGET − fixed) / pathLen), 160, 220).
 *   2. If targets + pathLen × tile-floor would exceed BUDGET, drop the dice
 *      chain and the special beat to their floors.
 *
 * Worst case (12-tile flight ending in a warp): 650 + 180 + 180 + 250 +
 * 12 × 160 = 3180ms ≤ 3200ms. The Earth Flyby badge is concurrent (never a
 * serial beat), so it costs no budget.
 */
import type { Dice, MoveTrace } from "$lib/engine/types";

export const MOTION_BUDGET_MS = 3200;

const TARGETS = {
	dice: 700,
	settle: 200,
	arrival: 220,
	warp: 800,
	capture: 750,
	tile: 200,
} as const;

const FLOORS = {
	dice: 650,
	settle: 180,
	arrival: 180,
	special: 250,
	tile: 160,
} as const;

const TILE_CEIL_MS = 220;

export type ChoreographyBeatKind =
	| "dice-tumble"
	| "dice-settle"
	| "flight"
	| "warp"
	| "capture"
	| "arrival";

export interface ChoreographyBeat {
	kind: ChoreographyBeatKind;
	durationMs: number;
	dice?: Dice;
	path?: readonly number[];
	tileMs?: number;
	from?: number;
	to?: number;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * Plan the beat sequence for one roll. `instant` (prefers-reduced-motion or
 * test fast-settle) collapses everything to zero-duration updates.
 */
export function planChoreography(trace: MoveTrace, instant: boolean): ChoreographyBeat[] {
	if (instant) return [];

	const pathLen = trace.path.length;
	const hasWarp = trace.warp !== null;
	const hasCapture = trace.captured;

	let dice: number = TARGETS.dice;
	let settle: number = TARGETS.settle;
	let arrival: number = TARGETS.arrival;
	let special: number = hasWarp ? TARGETS.warp : hasCapture ? TARGETS.capture : 0;

	// Step 1 — size per-tile flight time within [160, 220] using spare budget.
	let tileMs = clamp(
		Math.floor((MOTION_BUDGET_MS - dice - settle - arrival - special) / Math.max(pathLen, 1)),
		FLOORS.tile,
		TILE_CEIL_MS,
	);

	// Step 2 — compress the fixed beats when the tile floor still overflows.
	if (dice + settle + arrival + special + pathLen * FLOORS.tile > MOTION_BUDGET_MS) {
		dice = FLOORS.dice;
		settle = FLOORS.settle;
		arrival = FLOORS.arrival;
		special = Math.min(special, FLOORS.special);
		tileMs = FLOORS.tile;
	}

	const beats: ChoreographyBeat[] = [
		{ kind: "dice-tumble", durationMs: dice, dice: trace.dice },
		{ kind: "dice-settle", durationMs: settle },
	];

	if (pathLen > 0) {
		beats.push({
			kind: "flight",
			durationMs: pathLen * tileMs,
			path: trace.path,
			tileMs,
		});
	}
	if (hasWarp && trace.warp) {
		beats.push({
			kind: "warp",
			durationMs: special,
			from: trace.warp.from,
			to: trace.warp.to,
		});
	} else if (hasCapture) {
		beats.push({ kind: "capture", durationMs: special, to: trace.finalPos });
	} else if (pathLen > 0) {
		beats.push({ kind: "arrival", durationMs: arrival, to: trace.finalPos });
	}

	const total = beats.reduce((sum, beat) => sum + beat.durationMs, 0);
	if (total > MOTION_BUDGET_MS) {
		// Unreachable by construction — pins the budget arithmetic above.
		throw new Error(`choreography budget breach: ${total}ms > ${MOTION_BUDGET_MS}ms`);
	}
	return beats;
}
