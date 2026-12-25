import type { GameState, Player } from "./types";

/** The player who owns the current decision, including auction/trade turns. */
export function activeActorId(state: GameState): number {
	if (state.phase === "auction" && state.pendingAuction) {
		return state.pendingAuction.currentBidderId;
	}
	if (state.phase === "trade-review" && state.pendingTrade) {
		return state.pendingTrade.recipientId;
	}
	return state.currentPlayerIndex;
}

export function activeActor(state: GameState): Player | null {
	return state.players.find((player) => player.id === activeActorId(state)) ?? null;
}
