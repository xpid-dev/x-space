import type { AiAction } from "./ai";
import {
	auctionBid,
	auctionDropOut,
	buildUpgrade,
	buyProperty,
	buyTakeover,
	declareBankruptcy,
	dismissCard,
	endTurn,
	mortgageProperty,
	passProperty,
	passTakeover,
	payBlackHoleEscape,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
	useEscapeThrusters,
} from "./game";
import type { GameState } from "./types";

/**
 * Map one AI decision onto exactly one engine transition, guarded by the
 * same preconditions the view layer checks before committing. Returns
 * null for an illegal action (wrong pending type, already rolled,
 * pending trade, game over) so callers never commit a no-op and never
 * consume a scripted dice/deck stream on a rejected roll. Pure: no
 * Svelte, DOM, or storage — the simulation and the view share it.
 */
export function applyAiAction(
	state: GameState,
	action: AiAction,
	diceRng: () => number,
	deckRng: () => number,
): GameState | null {
	if (state.winnerId !== null || state.pendingTrade) return null;
	switch (action.type) {
		case "roll":
			if (state.hasRolled || state.pendingAction) return null;
			return rollDiceAndMove(state, diceRng, deckRng);
		case "end-turn":
			if (state.pendingAction) return null;
			return endTurn(state);
		case "buy":
			if (state.pendingAction?.type !== "buy") return null;
			return buyProperty(state);
		case "pass":
			if (state.pendingAction?.type !== "buy") return null;
			return passProperty(state);
		case "build":
			if (state.pendingAction?.type !== "upgrade") return null;
			return buildUpgrade(state);
		case "skip":
			if (state.pendingAction?.type !== "upgrade") return null;
			return skipUpgrade(state);
		case "dismiss-card":
			if (state.pendingAction?.type !== "card") return null;
			return dismissCard(state);
		case "takeover":
			if (state.pendingAction?.type !== "takeover") return null;
			return buyTakeover(state);
		case "pass-takeover":
			if (state.pendingAction?.type !== "takeover") return null;
			return passTakeover(state);
		case "use-thrusters":
			if (state.pendingAction) return null;
			return useEscapeThrusters(state);
		case "pay-fuel":
			if (state.pendingAction) return null;
			return payBlackHoleEscape(state);
		case "auction-bid":
			if (state.pendingAction?.type !== "auction") return null;
			return auctionBid(state, action.amount);
		case "auction-drop":
			if (state.pendingAction?.type !== "auction") return null;
			return auctionDropOut(state);
		case "sell-upgrade":
			if (state.pendingAction?.type !== "liquidation") return null;
			return sellUpgrade(state, action.index);
		case "mortgage":
			if (state.pendingAction?.type !== "liquidation") return null;
			return mortgageProperty(state, action.index);
		case "bankrupt":
			if (state.pendingAction?.type !== "liquidation") return null;
			return declareBankruptcy(state);
	}
}
