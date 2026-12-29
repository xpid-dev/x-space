import { FUEL_ESCAPE_COST } from "./board";
import { getCardDefinition } from "./cards";
import { appendLog, requirePending, withPlayer } from "./helpers";
import { resolveLanding } from "./landing";
import type { GameState } from "./types";

export function payBlackHoleEscape(state: GameState): GameState {
	if (state.pendingAction) throw new Error("Resolve the pending action first");
	if (state.pendingTrade) throw new Error("Resolve the pending trade first");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player");
	if (!player.inBlackHole) throw new Error("Current player is not trapped in the Black Hole");
	if (player.credits < FUEL_ESCAPE_COST) {
		throw new Error(`Insufficient credits to pay ${FUEL_ESCAPE_COST} fuel`);
	}
	// hasRolled is left untouched: paying early still allows a roll this turn.
	return withPlayer(state, {
		...player,
		credits: player.credits - FUEL_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

/** Free escape using a kept Escape Thrusters card; consumes one and discards it. */
export function useEscapeThrusters(state: GameState): GameState {
	if (state.pendingAction) throw new Error("Resolve the pending action first");
	if (state.pendingTrade) throw new Error("Resolve the pending trade first");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player");
	if (!player.inBlackHole) throw new Error("Current player is not trapped in the Black Hole");
	const held = state.heldCards[player.id] ?? [];
	const thruster = held.find((id) => getCardDefinition(id).effect.kind === "keep");
	if (!thruster) throw new Error("No Escape Thrusters card in hand");
	let next: GameState = {
		...state,
		heldCards: {
			...state.heldCards,
			[player.id]: held.filter((id) => id !== thruster),
		},
		decks: {
			...state.decks,
			subspace: {
				...state.decks.subspace,
				discardPile: [...state.decks.subspace.discardPile, thruster],
			},
		},
	};
	next = withPlayer(next, { ...player, inBlackHole: false, blackHoleTurns: 0 });
	return appendLog(
		next,
		player.id,
		"card",
		`${player.name} used Escape Thrusters to leave the Black Hole free`,
	);
}

/** Acknowledge a drawn card, then resolve the (possibly new) landing without redrawing. */
export function dismissCard(state: GameState): GameState {
	requirePending(state, "card");
	return resolveLanding({ ...state, pendingAction: null }, Math.random, false);
}
