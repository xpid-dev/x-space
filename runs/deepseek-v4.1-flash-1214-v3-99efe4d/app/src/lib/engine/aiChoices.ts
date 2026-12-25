import { activeActor } from "./actor";
import type { AiAction, AiStrategy } from "./aiTypes";
import { aiAuctionMaxBid, tradeValueForRecipient } from "./aiValuation";
import { nextAuctionMinimum } from "./auction";
import { getSpace, propertyGroupIndexes } from "./board";
import { getCard } from "./cards";
import {
	isOwnableSpace,
	mortgageValue,
	ownedGalaxiesCount,
	ownsPair,
	upgradeBlockReason,
	upgradeCost,
	upgradeSellValue,
} from "./economy";
import { BLACK_HOLE_FUEL_COST } from "./game";
import { HOSTILE_TAKEOVER_MULTIPLIER } from "./modifiers";
import { DEFAULT_AI_PROFILE } from "./setup";
import type { AiProfile, GameState, Player, PropertySpace } from "./types";

export const AI_STRATEGIES: Record<AiProfile, AiStrategy> = {
	conservative: {
		baseReserve: 250,
		pairReserve: 120,
		galaxyReserve: 180,
		upgradeReserve: 220,
		takeoverReserve: 320,
		takeoverPairReserve: 140,
		takeoverMinPrice: 200,
		blackHoleReserve: 160,
		preservePairsInLiquidation: true,
		auctionValueMultiplier: 0.9,
		auctionPairBonus: 1.35,
		auctionGalaxyBonus: 1.15,
		auctionReserve: 120,
		thrusterValue: 80,
		tradePairBonus: 0.25,
		tradePairPenalty: 0.25,
	},
	aggressive: {
		baseReserve: 60,
		pairReserve: 0,
		galaxyReserve: 0,
		upgradeReserve: 40,
		takeoverReserve: 0,
		takeoverPairReserve: 0,
		takeoverMinPrice: 0,
		blackHoleReserve: 0,
		preservePairsInLiquidation: false,
		auctionValueMultiplier: 1.15,
		auctionPairBonus: 1.5,
		auctionGalaxyBonus: 1.25,
		auctionReserve: 0,
		thrusterValue: 100,
		tradePairBonus: 0.35,
		tradePairPenalty: 0.2,
	},
};

function strategyFor(player: Player | null): AiStrategy {
	const profile = player?.aiProfile ?? DEFAULT_AI_PROFILE;
	return AI_STRATEGIES[profile];
}

/** True when the player already owns the other planet in this color pair. */
function wouldCompletePair(state: GameState, playerId: number, space: PropertySpace): boolean {
	const indexes = propertyGroupIndexes(space.colorGroup);
	if (indexes.length !== 2) return false;
	const other = indexes.find((index) => index !== space.index);
	return other !== undefined && state.ownership[other]?.ownerId === playerId;
}

function chooseBuyAction(state: GameState, player: Player): AiAction {
	const prompt = state.pendingPrompt;
	if (!prompt) return { type: "buy", buy: false };
	const space = getSpace(prompt.spaceIndex);
	if (!isOwnableSpace(space) || player.credits < space.price) {
		return { type: "buy", buy: false };
	}
	const reserve = strategyFor(player);
	const remaining = player.credits - space.price;

	if (space.kind === "property") {
		if (wouldCompletePair(state, player.id, space)) {
			return { type: "buy", buy: remaining >= reserve.pairReserve };
		}
		return { type: "buy", buy: remaining >= reserve.baseReserve };
	}

	const galaxiesOwned = ownedGalaxiesCount(state, player.id);
	const galaxyReserve =
		galaxiesOwned > 0 ? Math.floor(reserve.galaxyReserve / 2) : reserve.galaxyReserve;
	return { type: "buy", buy: remaining >= galaxyReserve };
}

function chooseUpgradeAction(state: GameState, player: Player): AiAction {
	const prompt = state.pendingPrompt;
	if (!prompt || upgradeBlockReason(state, prompt.spaceIndex, player.id) !== null) {
		return { type: "upgrade", build: false };
	}
	const space = getSpace(prompt.spaceIndex);
	if (space.kind !== "property") return { type: "upgrade", build: false };
	const remaining = player.credits - upgradeCost(space);
	return { type: "upgrade", build: remaining >= strategyFor(player).upgradeReserve };
}

function chooseBlackHoleAction(player: Player): AiAction {
	if (player.heldThrusters.length > 0) {
		return { type: "black-hole", action: "thruster" };
	}
	if (player.credits >= BLACK_HOLE_FUEL_COST) {
		const remaining = player.credits - BLACK_HOLE_FUEL_COST;
		if (remaining >= strategyFor(player).blackHoleReserve) {
			return { type: "black-hole", action: "pay" };
		}
	}
	return { type: "black-hole", action: "stay" };
}

function chooseTakeoverAction(state: GameState, player: Player): AiAction {
	const prompt = state.pendingPrompt;
	if (!prompt) return { type: "takeover", accept: false };
	const space = getSpace(prompt.spaceIndex);
	if (space.kind !== "property") return { type: "takeover", accept: false };
	const price = space.price * HOSTILE_TAKEOVER_MULTIPLIER;
	if (player.credits < price) return { type: "takeover", accept: false };
	const reserve = strategyFor(player);
	const remaining = player.credits - price;
	if (wouldCompletePair(state, player.id, space)) {
		return { type: "takeover", accept: remaining >= reserve.takeoverPairReserve };
	}
	if (space.price < reserve.takeoverMinPrice) {
		return { type: "takeover", accept: false };
	}
	return { type: "takeover", accept: remaining >= reserve.takeoverReserve };
}

function chooseAuctionAction(state: GameState, player: Player): AiAction {
	if (!state.pendingAuction) return { type: "auction-drop" };
	const space = getSpace(state.pendingAuction.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return { type: "auction-drop" };
	const minimum = nextAuctionMinimum(state.pendingAuction, space.price);
	const maximum = aiAuctionMaxBid(state, player, strategyFor(player));
	if (minimum <= maximum && minimum <= player.credits) {
		return { type: "auction-bid", amount: minimum };
	}
	return { type: "auction-drop" };
}

function chooseTradeAction(state: GameState, player: Player): AiAction {
	if (!state.pendingTrade || state.pendingTrade.recipientId !== player.id) {
		return { type: "trade", accept: false };
	}
	const value = tradeValueForRecipient(state, state.pendingTrade, player, strategyFor(player));
	return { type: "trade", accept: value >= 0 };
}

function chooseCardAction(state: GameState): AiAction {
	const pending = state.pendingCard;
	if (pending && getCard(pending.cardId)?.effect.kind === "thruster") {
		return { type: "card", choice: "keep" };
	}
	return { type: "card", choice: "acknowledge" };
}

interface LiquidationOption {
	action: Extract<AiAction, { type: "sell-upgrade" | "mortgage" }>;
	pair: boolean;
	price: number;
	rank: number;
}

function pairFlagFor(state: GameState, ownerId: number, index: number): boolean {
	const space = getSpace(index);
	return space.kind === "property" && ownsPair(state, ownerId, space.colorGroup);
}

/** Lists every legal sell/mortgage move in deterministic order for a debtor. */
export function legalLiquidationOptions(
	state: GameState,
	debtor: Player,
	strategy: AiStrategy,
): LiquidationOption[] {
	const options: LiquidationOption[] = [];
	state.ownership.forEach((entry, index) => {
		if (!entry || entry.ownerId !== debtor.id || entry.mortgaged) return;
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") return;
		const pair = pairFlagFor(state, debtor.id, index);
		if (space.kind === "property" && entry.level > 0) {
			options.push({
				action: { type: "sell-upgrade", index },
				pair,
				price: space.price,
				rank: upgradeSellValue(space),
			});
		}
		if (space.kind === "galaxy" || entry.level === 0) {
			options.push({
				action: { type: "mortgage", index },
				pair,
				price: space.price,
				rank: mortgageValue(space),
			});
		}
	});
	options.sort((a, b) => {
		if (strategy.preservePairsInLiquidation && a.pair !== b.pair) {
			return a.pair ? 1 : -1;
		}
		if (a.price !== b.price) return a.price - b.price;
		if (a.rank !== b.rank) return a.rank - b.rank;
		const aType = a.action.type === "sell-upgrade" ? 0 : 1;
		const bType = b.action.type === "sell-upgrade" ? 0 : 1;
		if (aType !== bType) return aType - bType;
		return a.action.index - b.action.index;
	});
	return options;
}

function chooseLiquidationAction(state: GameState, player: Player): AiAction {
	const option = legalLiquidationOptions(state, player, strategyFor(player))[0];
	return option ? option.action : { type: "bankruptcy" };
}

/**
 * Pure, deterministic decision function for the active AI seat. Returns an
 * action that maps 1:1 to a canonical engine transition; never mutates state.
 */
export function chooseAiAction(state: GameState, _rng: () => number = Math.random): AiAction {
	const player = activeActor(state);
	if (!player) return { type: "game-over" };
	switch (state.phase) {
		case "awaiting-roll":
			return { type: "roll" };
		case "black-hole-choice":
			return chooseBlackHoleAction(player);
		case "buy-decision":
			return chooseBuyAction(state, player);
		case "upgrade-decision":
			return chooseUpgradeAction(state, player);
		case "takeover-decision":
			return chooseTakeoverAction(state, player);
		case "auction":
			return chooseAuctionAction(state, player);
		case "trade-review":
			return chooseTradeAction(state, player);
		case "card-draw":
			return chooseCardAction(state);
		case "liquidation":
			return chooseLiquidationAction(state, player);
		case "awaiting-end-turn":
			return { type: "end-turn" };
		case "game-over":
			return { type: "game-over" };
	}
}
