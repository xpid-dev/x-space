import { dropBidder, placeBid } from "$lib/engine/auction";
import { getSpaceName } from "$lib/engine/game";
import { proposeTrade, respondTrade } from "$lib/engine/trade";
import type { TradeOffer } from "$lib/engine/types";
import { type ActionBridge, type ActionBridgeHost, createActionBridge } from "./actionGuard";

export type TradingBridge = ActionBridge;
export type TradingBridgeHost = ActionBridgeHost;

export function createTradingBridge(host: TradingBridgeHost): TradingBridge {
	return createActionBridge(host);
}

export function storeBid(bridge: TradingBridge, amount: number): void {
	const state = bridge.actionFor(["auction"]);
	if (!state) return;
	const next = placeBid(state, amount);
	if (next === state) return;
	bridge.logEvent(next);
	bridge.commit(next);
}

export function storeDropOut(bridge: TradingBridge): void {
	const state = bridge.actionFor(["auction"]);
	if (!state) return;
	const next = dropBidder(state);
	if (next === state) return;
	bridge.logEvent(next);
	const opening = state.pendingAuction;
	const noBids =
		opening !== null &&
		opening.highBidderId === null &&
		next.pendingAuction === null &&
		next.phase === "awaiting-end-turn";
	if (noBids && opening) {
		bridge.addLog(`No bids — ${getSpaceName(opening.spaceIndex)} remains unclaimed.`, "move");
	}
	bridge.commit(next);
}

export function storeProposeTrade(
	bridge: TradingBridge,
	recipientId: number,
	offer: TradeOffer,
): void {
	const state = bridge.actionFor(["awaiting-roll", "awaiting-end-turn"]);
	if (!state) return;
	const next = proposeTrade(state, state.currentPlayerIndex, recipientId, offer);
	if (next === state) return;
	const proposer = state.players[state.currentPlayerIndex];
	const recipient = state.players.find((player) => player.id === recipientId);
	bridge.addLog(
		`${proposer?.name ?? "Commander"} sent a trade offer to ${recipient?.name ?? "Commander"}.`,
		"trade",
	);
	bridge.commit(next);
}

export function storeRespondTrade(bridge: TradingBridge, accept: boolean): void {
	const state = bridge.actionFor(["trade-review"]);
	if (!state) return;
	const next = respondTrade(state, accept);
	if (next === state) return;
	bridge.logEvent(next);
	bridge.commit(next);
}
