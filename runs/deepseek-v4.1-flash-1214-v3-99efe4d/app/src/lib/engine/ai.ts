import { activeActor } from "./actor";
import { AI_STRATEGIES, legalLiquidationOptions } from "./aiChoices";
import type { AiAction } from "./aiTypes";
import { dropBidder, placeBid } from "./auction";
import { resolveCard } from "./cardResolution";
import { buyProperty, resolveTakeover, upgradeProperty } from "./economy";
import { endTurn, resolveBlackHole, rollDiceAndMove } from "./game";
import { declareBankruptcy, mortgageProperty, sellUpgrade } from "./liquidation";
import { respondTrade } from "./trade";
import type { GameState } from "./types";

export { AI_STRATEGIES, chooseAiAction } from "./aiChoices";
export type { AiAction, AiStrategy } from "./aiTypes";

function executeAction(state: GameState, action: AiAction, rng: () => number): GameState {
	switch (action.type) {
		case "roll":
			return rollDiceAndMove(state, { rng });
		case "black-hole":
			return resolveBlackHole(state, action.action, rng);
		case "buy":
			return buyProperty(state, action.buy);
		case "upgrade":
			return upgradeProperty(state, action.build);
		case "takeover":
			return resolveTakeover(state, action.accept);
		case "auction-bid":
			return placeBid(state, action.amount);
		case "auction-drop":
			return dropBidder(state);
		case "trade":
			return respondTrade(state, action.accept);
		case "card":
			return resolveCard(state, action.choice, rng);
		case "sell-upgrade":
			return sellUpgrade(state, action.index, rng);
		case "mortgage":
			return mortgageProperty(state, action.index, rng);
		case "bankruptcy":
			return declareBankruptcy(state);
		case "end-turn":
			return endTurn(state);
		case "game-over":
			return state;
	}
}

/** Safe phase-advancing fallback used when a chosen action is rejected by a guard. */
export function fallbackAiAction(state: GameState): AiAction {
	switch (state.phase) {
		case "awaiting-roll":
			return { type: "roll" };
		case "black-hole-choice":
			return { type: "black-hole", action: "stay" };
		case "buy-decision":
			return { type: "buy", buy: false };
		case "upgrade-decision":
			return { type: "upgrade", build: false };
		case "takeover-decision":
			return { type: "takeover", accept: false };
		case "auction":
			return { type: "auction-drop" };
		case "trade-review":
			return { type: "trade", accept: false };
		case "card-draw":
			return { type: "card", choice: "acknowledge" };
		case "liquidation": {
			const debtor = activeActor(state);
			if (!debtor) return { type: "bankruptcy" };
			const option = legalLiquidationOptions(state, debtor, AI_STRATEGIES.conservative)[0];
			return option ? option.action : { type: "bankruptcy" };
		}
		case "awaiting-end-turn":
			return { type: "end-turn" };
		case "game-over":
			return { type: "game-over" };
	}
}

/**
 * Applies an AI action through the canonical engine transitions. If a guard
 * rejects it, retries once with the safe phase-advancing fallback and fails
 * loudly if the phase still cannot move (never deadlocks silently).
 */
export function applyAiAction(
	state: GameState,
	action: AiAction,
	rng: () => number = Math.random,
): GameState {
	const next = executeAction(state, action, rng);
	if (next !== state || state.phase === "game-over") return next;
	const fallback = fallbackAiAction(state);
	const recovered = executeAction(state, fallback, rng);
	if (recovered === state) {
		throw new Error(`AI action made no progress in phase ${state.phase}`);
	}
	return recovered;
}
