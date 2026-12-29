import { playerNetWorth } from "./economy";
import { TURN_LIMIT_ROUNDS } from "./rules";
import type { GameState, Player } from "./types";

export function turnLimitWinner(state: GameState): Player {
	const active = state.players.filter((player) => !player.bankrupt);
	return active.reduce((best, player) => {
		const playerWorth = playerNetWorth(state, player.id);
		const bestWorth = playerNetWorth(state, best.id);
		if (playerWorth > bestWorth || (playerWorth === bestWorth && player.id < best.id)) {
			return player;
		}
		return best;
	});
}

export function advanceTurn(state: GameState): GameState {
	const active = state.players.filter((player) => !player.bankrupt);
	if (active.length === 0) throw new RangeError("A game requires an active player");
	if (active.length === 1) {
		const winnerIndex = state.players.findIndex((player) => player.id === active[0].id);
		return {
			...state,
			currentPlayerIndex: winnerIndex,
			cardDebtProvenance: undefined,
			phase: { status: "victory", winnerId: active[0].id, reason: "elimination" },
		};
	}
	let nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	while (state.players[nextIndex]?.bankrupt) {
		nextIndex = (nextIndex + 1) % state.players.length;
	}
	const round = state.round + (nextIndex <= state.currentPlayerIndex ? 1 : 0);
	const next: GameState = {
		...state,
		players: [...state.players],
		currentPlayerIndex: nextIndex,
		round,
		cardDebtProvenance: undefined,
		phase: { status: "awaiting-roll" },
	};
	if (state.modifiers.turnLimit && round >= TURN_LIMIT_ROUNDS) {
		const winner = turnLimitWinner(next);
		return {
			...next,
			currentPlayerIndex: next.players.findIndex((player) => player.id === winner.id),
			phase: { status: "victory", winnerId: winner.id, reason: "turn-limit" },
		};
	}
	return next;
}
