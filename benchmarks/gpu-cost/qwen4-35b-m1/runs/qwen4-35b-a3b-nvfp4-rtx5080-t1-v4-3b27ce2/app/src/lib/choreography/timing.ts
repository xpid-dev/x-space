/**
 * View-layer choreography pacing (DOM-free). Lives OUTSIDE `src/lib/engine/`
 * per ENGINEERING §1 — the engine settles synchronously; this module only
 * describes beat durations for the director to play toward settled state.
 *
 * Fixed pacing table — worst-case budget proof (≤ 3.2s ceiling, DESIGN-BRIEF §5):
 *
 * - Dice tumble 650ms; the 180ms settle-hold OVERLAPS the first hop lift-off
 *   (badge locks while the ship rises) so no dead time is added.
 * - Normal turn, 12 tiles: 650 + 12×170 + 180 arrival = 2870ms ✓
 * - Wormhole-landing turn, 12 tiles @ 160ms hops: the portal flare opens one
 *   hop before landing (t = 650 + 11×160 = 2410ms) and the 750ms warp beat
 *   runs from there → 3160ms ✓ (streak + exit shockwave overlap the arrival).
 * - Black Hole-landing turn: accretion flare one hop early → 2410 + 700 =
 *   3110ms ✓
 * - Earth Flyby (620ms) runs concurrently with the pass — never additive.
 *
 * Under `prefers-reduced-motion` the director is skipped entirely: engine
 * state is already settled, so updates are instant (0ms).
 */

import type { DiceRoll, LastMove } from "$lib/engine/types";

export const PACE = {
	/** Spec 650–850ms tumble. */
	diceTumbleMs: 650,
	/** Spec 180–240ms settle hold; overlaps the first hop. */
	diceSettleHoldMs: 180,
	/** Spec 160–220ms per tile. */
	hopMs: 170,
	/** Compressed low end of the spec range for wormhole/black-hole landing turns. */
	specialHopMs: 160,
	/** Spec 180–250ms arrival beat. */
	arrivalBeatMs: 180,
	/** Spec 750–950ms staged warp (portal flare opens one hop early). */
	warpBeatMs: 750,
	/** Spec 700–900ms capture spiral (accretion flare opens one hop early). */
	captureBeatMs: 700,
	/** Spec 600–750ms Earth flyby, concurrent with the pass. */
	earthFlybyMs: 620,
} as const;

export interface TurnPlan {
	readonly playerId: number;
	readonly roll: DiceRoll;
	/** Tiles stepped one-by-one (empty when a trapped ship holds position). */
	readonly path: readonly number[];
	readonly hopMs: number;
	readonly warp: { readonly from: number; readonly to: number } | null;
	readonly capture: boolean;
	readonly earthGrant: boolean;
	readonly destination: number;
}

export function planFromMove(move: LastMove): TurnPlan {
	const special = move.warped !== null || move.captured;
	return {
		playerId: move.playerId,
		roll: move.roll,
		path: move.path,
		hopMs: special ? PACE.specialHopMs : PACE.hopMs,
		warp: move.warped,
		capture: move.captured,
		earthGrant: move.earthGrant,
		destination: move.destination,
	};
}
