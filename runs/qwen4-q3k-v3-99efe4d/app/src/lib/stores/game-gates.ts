import {
	FUEL_COST,
	type GameState,
	type LandingPrompt,
	type Player,
	type SeatController,
} from "$lib/engine/types";

/**
 * Pure turn-gate predicates, split out of the `GameStore` getters against the
 * LOC ratchet. Each is a leaf over engine state — no Svelte, no DOM — so the
 * store's reactive getters stay one-liners and the gating logic is unit
 * testable on its own. Behaviour is identical to the inline getters these
 * replace (M8 RFC review: cohesive extraction, not a size hedge).
 */

/** True when the active player may roll: no dice/debt/auction/trade/prompt pending. */
export function rollGate(state: GameState | null, prompt: LandingPrompt | null): boolean {
	return (
		state !== null &&
		state.dice === null &&
		state.debt === null &&
		state.phase === "playing" &&
		// Milestone 7: an auction or a pending trade owns the turn.
		state.auction === null &&
		state.pendingTrade === null &&
		prompt === null
	);
}

/** True when the turn may be ended (dice settled, no pending decision or debt). */
export function endGate(state: GameState | null, prompt: LandingPrompt | null): boolean {
	return (
		state !== null &&
		state.dice !== null &&
		state.debt === null &&
		state.phase === "playing" &&
		state.auction === null &&
		state.pendingTrade === null &&
		prompt === null
	);
}

/** True when trading is allowed: playing phase, no dice/debt/auction/prompt. */
export function tradeGate(state: GameState | null): boolean {
	return (
		state !== null &&
		state.phase === "playing" &&
		state.dice === null &&
		state.debt === null &&
		state.auction === null &&
		state.pendingTrade === null
	);
}

/** True when a manual fuel escape is offered: in the Black Hole, solvent, pre-roll. */
export function fuelGate(state: GameState | null, active: Player | null): boolean {
	return (
		state !== null &&
		active?.inBlackHole === true &&
		(active?.credits ?? 0) >= FUEL_COST &&
		state.dice === null &&
		state.debt === null
	);
}

/** True when the seat currently to move is AI-controlled. */
export function activeSeatIsAi(
	state: GameState | null,
	controllers: readonly SeatController[],
): boolean {
	return state !== null && controllers[state.currentPlayerIndex] === "ai";
}

/** True when at least one seat in the current match is an AI Pilot. */
export function crewHasAi(controllers: readonly SeatController[]): boolean {
	return controllers.some((c) => c === "ai");
}
