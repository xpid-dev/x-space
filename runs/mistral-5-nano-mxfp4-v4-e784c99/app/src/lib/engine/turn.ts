import type { GameState, Holdings, Player, VictoryReason } from "./types";
import { netWorth } from "./valuation";

export function playerById(state: GameState, playerId: number): Player {
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player) throw new Error(`Unknown player ${playerId}`);
	return player;
}

export function isActive(player: Player): boolean {
	return player.active && !player.bankrupt;
}

export function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player || !isActive(player)) throw new Error("Current player is not active");
	return player;
}

/** The seat that must act now; auctions and trades can involve another seat. */
export function decisionPlayer(state: GameState): Player {
	if (state.phase === "auction") return playerById(state, state.resolution.currentBidderId);
	if (state.phase === "trade") return playerById(state, state.resolution.recipientId);
	return currentPlayer(state);
}

export function withPlayers(state: GameState, players: Player[]): GameState {
	return { ...state, players };
}

export function withHoldings(state: GameState, holdings: Holdings): GameState {
	return { ...state, holdings };
}

export function endState(
	state: GameState,
	players: Player[] = state.players,
	holdings: Holdings = state.holdings,
	currentPlayerIndex = state.currentPlayerIndex,
): GameState {
	return { ...state, players, holdings, currentPlayerIndex, phase: "end-turn", resolution: null };
}

export function rollState(
	state: GameState,
	players: Player[] = state.players,
	holdings: Holdings = state.holdings,
	currentPlayerIndex = state.currentPlayerIndex,
): GameState {
	return { ...state, players, holdings, currentPlayerIndex, phase: "roll", resolution: null };
}

export function nextActiveIndex(state: GameState, from = state.currentPlayerIndex): number {
	for (let offset = 1; offset <= state.players.length; offset += 1) {
		const index = (from + offset) % state.players.length;
		const player = state.players[index];
		if (player && isActive(player)) return index;
	}
	throw new Error("No active player is available");
}

export function victoryState(
	state: GameState,
	winner: Player,
	reason: VictoryReason = "elimination",
): GameState {
	const index = state.players.findIndex((player) => player.id === winner.id);
	if (index < 0) throw new Error("Victory winner is missing");
	return {
		...state,
		currentPlayerIndex: index,
		phase: "victory",
		resolution: { kind: "victory", winnerId: winner.id, reason },
	};
}

function turnLimitWinner(state: GameState): Player {
	const active = state.players.filter(isActive);
	const ranked = [...active].sort(
		(a, b) => netWorth(state, b.id) - netWorth(state, a.id) || a.id - b.id,
	);
	const winner = ranked[0];
	if (!winner) throw new Error("Turn Limit requires an active commander");
	return winner;
}

export function advanceTurn(state: GameState): GameState {
	if (state.phase !== "end-turn") throw new Error(`Cannot end turn during ${state.phase}`);
	const active = state.players.filter(isActive);
	if (active.length === 0) throw new Error("No active players remain");
	if (active.length === 1) return victoryState(state, active[0] as Player, "elimination");
	const nextIndex = nextActiveIndex(state);
	const wrapped = nextIndex <= state.currentPlayerIndex;
	if (state.modifiers.turnLimit && wrapped && state.round >= 20) {
		return victoryState(state, turnLimitWinner(state), "turn-limit");
	}
	const next = wrapped ? { ...state, round: state.round + 1 } : state;
	return rollState(next, state.players, state.holdings, nextIndex);
}
