/**
 * Landing policy — the single source of truth for what a landing move resolves
 * to, shared by the interactive store and the headless simulation suite.
 *
 * Pure: no Svelte, no DOM, never mutates. The store applies the rent path
 * itself (dialogs own the buy/upgrade choices); the sim performs the chosen
 * action directly. Both share the SAME decision — no duplicated policy.
 */

import { BOARD_INDEX_MAP } from "./board";
import { isBuyable, payRent, rentFor, takeoverPrice, upgradeAvailability } from "./economy";
import type { GameState } from "./types";

/** What a landing resolved to once the mover settled. */
export type LandingOutcome = "buy" | "upgrade" | "paid" | "unaffordable" | "hostile" | "none";

export interface LandingDecision {
	outcome: LandingOutcome;
	/** Rent due at the landed space (0 when no rent is due). */
	rentAmount: number;
}

/**
 * Decide what the most recent move should resolve to.
 *
 *  - Trapped/fuel-escape moves → "none".
 *  - Unowned buyable → "buy" (affordability is checked by the apply step).
 *  - Own space with an affordable upgrade → "upgrade", else "none".
 *  - Opponent un-upgraded property, Hostile Takeover enabled, taker can pay 2× → "hostile".
 *  - Opponent rent → "paid" when affordable, else "unaffordable".
 */
export function decideLanding(state: GameState, allowHostile = true): LandingDecision {
	const move = state.lastMove;
	if (!move || move.roll === 0 || move.trapped) return { outcome: "none", rentAmount: 0 };
	const space = BOARD_INDEX_MAP.get(move.to);
	if (!space || !isBuyable(space)) return { outcome: "none", rentAmount: 0 };
	const activeIdx = state.currentPlayerIndex;
	const active = state.players[activeIdx];
	if (!active || active.bankrupt) return { outcome: "none", rentAmount: 0 };
	const ownership = state.ownership[space.index];
	if (!ownership) return { outcome: "buy", rentAmount: 0 };
	if (ownership.ownerId === activeIdx) {
		const availability = upgradeAvailability(state, space.index, activeIdx);
		return {
			outcome: availability.canOutpost || availability.canStarbase ? "upgrade" : "none",
			rentAmount: 0,
		};
	}
	if (
		allowHostile &&
		space.type === "property" &&
		state.modifiers.hostileTakeover &&
		ownership.outposts === 0 &&
		!ownership.starbase &&
		active.credits >= takeoverPrice(space)
	) {
		return { outcome: "hostile", rentAmount: 0 };
	}
	const amount = rentFor(state, space.index);
	if (amount <= 0) return { outcome: "none", rentAmount: 0 };
	return { outcome: active.credits >= amount ? "paid" : "unaffordable", rentAmount: amount };
}

/** Pay the rent due for the most recent move. Returns the unchanged state when no rent is due. */
export function settleRent(state: GameState): { state: GameState; paid: boolean } {
	const move = state.lastMove;
	if (!move) return { state, paid: false };
	const space = BOARD_INDEX_MAP.get(move.to);
	if (!space || !isBuyable(space)) return { state, paid: false };
	const ownership = state.ownership[space.index];
	if (!ownership) return { state, paid: false };
	const amount = rentFor(state, space.index);
	if (amount <= 0) return { state, paid: false };
	return payRent(state, ownership.ownerId, amount, space.name);
}
