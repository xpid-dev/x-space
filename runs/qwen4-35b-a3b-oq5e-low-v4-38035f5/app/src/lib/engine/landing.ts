/**
 * Space Monopoly — landing-resolution helpers (M8 decomposition of ./movement.ts).
 *
 * Pure, side-effect-free pieces of the turn pipeline shared by the movement engine:
 * flight-path stepping, landing-only special spaces (wormhole warp / black hole
 * capture), and the trapped-commander escape ladder. Zero Svelte/DOM/timers, like
 * the rest of the engine; the canonical rules stay pinned by game.test.ts.
 */

import type { DiceRoll, EscapeMethod, Player } from "./types";
import {
	BLACK_HOLE_AUTO_ESCAPE_TURNS,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	FUEL_COST,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/** Tiles stepped from `from` by `steps` clockwise, in order (wrap included). */
export function flightPath(from: number, steps: number): number[] {
	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}
	return path;
}

/** Apply landing-only special spaces (wormhole warp / black hole capture) to a settled position.
 * Returns the final position plus what fired. Warp destinations never re-trigger (7↔21 only,
 * and escape/warp landings cannot chain per the pinned rule analysis). */
export function resolveLanding(position: number): {
	position: number;
	warp: { from: number; to: number } | null;
	earthPayoff: boolean;
	trapped: boolean;
} {
	if (position === WORMHOLE_ALPHA_INDEX) {
		// Alpha → Beta: forward 14 spaces, never crosses Earth.
		return {
			position: WORMHOLE_BETA_INDEX,
			warp: { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX },
			earthPayoff: false,
			trapped: false,
		};
	}
	if (position === WORMHOLE_BETA_INDEX) {
		// Beta → Alpha: forward 14 spaces across Earth → Mission Grant.
		return {
			position: WORMHOLE_ALPHA_INDEX,
			warp: { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX },
			earthPayoff: true,
			trapped: false,
		};
	}
	if (position === BLACK_HOLE_INDEX) {
		return { position: BLACK_HOLE_INDEX, warp: null, earthPayoff: false, trapped: true };
	}
	return { position, warp: null, earthPayoff: false, trapped: false };
}

/** Resolve a trapped commander's turn: doubles escape, spent Escape Thrusters card,
 * fuel burn, timeout auto-pay, or hold (priority order pinned by game.test.ts). */
export function resolveBlackHoleTurn(
	player: Player,
	roll: DiceRoll,
	hasThrusters: boolean,
):
	| {
			escaped: false;
			method: null;
			cost: number;
			held: true;
	  }
	| {
			escaped: true;
			method: EscapeMethod;
			cost: number;
			held: false;
	  } {
	if (roll.doubles) {
		return { escaped: true, method: "doubles", cost: 0, held: false };
	}
	if (hasThrusters) {
		// Kept Escape Thrusters card: free escape, spent to the subspace discard pile.
		return { escaped: true, method: "thruster", cost: 0, held: false };
	}
	const isFinalTrappedTurn = player.blackHoleTurns >= BLACK_HOLE_AUTO_ESCAPE_TURNS - 1;
	if (isFinalTrappedTurn) {
		// Turn 3: the bank auto-pays the fuel; the commander is not charged.
		return { escaped: true, method: "timeout", cost: 0, held: false };
	}
	if (player.credits >= FUEL_COST) {
		return { escaped: true, method: "fuel", cost: FUEL_COST, held: false };
	}
	return { escaped: false, method: null, cost: 0, held: true };
}
