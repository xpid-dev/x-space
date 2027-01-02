import { bidAuction, dropAuctionBidder } from "./auction";
import { resolveCard, useEscapeThruster } from "./cards";
import {
	acceptTakeover,
	declineTakeover,
	passPurchase,
	purchaseProperty,
	skipLanding,
	upgradeProperty,
} from "./economy";
import { endTurn, FUEL_ESCAPE_COST, payFuelEscape, rollDiceAndMove } from "./game";
import {
	declareBankruptcy,
	mortgageAsset,
	payDebt,
	refinanceAsset,
	sellStructure,
} from "./liquidation";
import { acceptTrade, declineTrade, offerTrade } from "./trading";
import type {
	ActionExecutionResult,
	AiAction,
	DiceRoll,
	GameActionResult,
	GameState,
} from "./types";

export interface ActionOptions {
	dice?: DiceRoll;
	rng?: () => number;
}

function fromGameAction(action: GameActionResult): ActionExecutionResult {
	return result(action.state, action.events);
}

function result(
	state: GameState,
	events: ActionExecutionResult["events"] = [],
	flight: ActionExecutionResult["flight"] = null,
	dice: ActionExecutionResult["dice"] = null,
	movementEvents: ActionExecutionResult["movementEvents"] = [],
): ActionExecutionResult {
	return { state, events, movementEvents, flight, dice };
}

/** Canonical pure dispatcher shared by Human controls and autonomous pilots. */
export function executeAction(
	game: GameState,
	action: AiAction,
	options: ActionOptions = {},
): ActionExecutionResult {
	switch (action.type) {
		case "roll": {
			const rolled = rollDiceAndMove(game, options.dice, options.rng);
			return result(rolled.state, [], rolled, rolled.dice);
		}
		case "end-turn": {
			const next = endTurn(game);
			if (next.phase === "victory") {
				return result(next, [
					{
						type: "victory",
						winnerId: next.resolution.winnerId,
						reason: next.resolution.reason,
					},
				]);
			}
			return result(next);
		}
		case "pay-fuel": {
			const player = game.players[game.currentPlayerIndex];
			if (!player) throw new Error("Missing current player");
			const next = payFuelEscape(game);
			return result(next, [], null, null, [
				{ type: "fuel-paid", playerId: player.id, amount: FUEL_ESCAPE_COST },
				{
					type: "black-hole-escape",
					playerId: player.id,
					method: "fuel",
					position: player.position,
				},
			]);
		}
		case "purchase":
			return fromGameAction(purchaseProperty(game));
		case "pass":
			return fromGameAction(passPurchase(game));
		case "upgrade":
			return fromGameAction(upgradeProperty(game));
		case "skip":
			return fromGameAction(skipLanding(game));
		case "sell":
			return fromGameAction(sellStructure(game, action.space));
		case "mortgage":
			return fromGameAction(mortgageAsset(game, action.space));
		case "refinance":
			return fromGameAction(refinanceAsset(game, action.space));
		case "pay-debt":
			return fromGameAction(payDebt(game));
		case "bankrupt":
			return fromGameAction(declareBankruptcy(game));
		case "card": {
			const card = resolveCard(game);
			return result(card.state, card.events, card.flight);
		}
		case "takeover-accept":
			return fromGameAction(acceptTakeover(game));
		case "takeover-decline":
			return fromGameAction(declineTakeover(game));
		case "thruster": {
			const thruster = useEscapeThruster(game);
			return result(thruster.state, thruster.events, thruster.flight);
		}
		case "auction-bid":
			return fromGameAction(bidAuction(game, action.amount));
		case "auction-drop":
			return fromGameAction(dropAuctionBidder(game));
		case "trade-offer":
			return fromGameAction(offerTrade(game, action.recipientId, action.give, action.receive));
		case "trade-accept":
			return fromGameAction(acceptTrade(game));
		case "trade-decline":
			return fromGameAction(declineTrade(game));
	}
}
