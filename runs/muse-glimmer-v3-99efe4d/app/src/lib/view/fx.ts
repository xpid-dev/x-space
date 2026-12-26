/**
 * Pure derivation of transient board effects from a settled `RollResult`
 * (Milestone 5). The engine has already settled; these helpers only decide
 * what the view flashes, and for how long it stays on screen.
 *
 * Amounts are never hard-coded: the flyby badge shows `result.earthPayout`,
 * so a Beta warp (21 → 7) correctly flashes `+400 CR` while a wrap-around
 * through Earth flashes `+200 CR`. Warp flashes both the origin and the
 * destination tile — the streak reads as a jump, not a single-tile tint.
 */

import type { RollResult } from "$lib/engine/types";

/** How long warp/flyby flashes stay up after a roll settles. */
export const FX_DURATION_MS = 1800;

/** Maximum tiles kept in a ship's motion trail. */
export const TRAIL_MAX = 8;

export interface WarpFx {
	from: number;
	to: number;
	/** Monotonic roll counter; guards stale timeouts against a newer roll. */
	seq: number;
}

export interface FlybyFx {
	/** Actual Earth payout of the roll (200, or 400 via a Beta warp). */
	amount: number;
	seq: number;
}

export function fxFromResult(
	result: RollResult,
	seq: number,
): { warp: WarpFx | null; flyby: FlybyFx | null } {
	const warp =
		result.warpedFrom !== undefined && result.warpedTo !== undefined
			? { from: result.warpedFrom, to: result.warpedTo, seq }
			: null;
	const flyby = result.earthPayout > 0 ? { amount: result.earthPayout, seq } : null;
	return { warp, flyby };
}

/**
 * Append a stepped tile to a ship's trail, returning a new record.
 * Consecutive duplicates are dropped (the ship cannot "visit" the same
 * tile twice in a row) and the trail is capped to the most recent
 * `TRAIL_MAX` tiles so glow never accumulates across a whole voyage.
 */
export function appendTrail(
	trail: Record<number, number[]>,
	playerId: number,
	spaceIndex: number,
): Record<number, number[]> {
	const previous = trail[playerId] ?? [];
	if (previous[previous.length - 1] === spaceIndex) return trail;
	const next = [...previous, spaceIndex].slice(-TRAIL_MAX);
	return { ...trail, [playerId]: next };
}
