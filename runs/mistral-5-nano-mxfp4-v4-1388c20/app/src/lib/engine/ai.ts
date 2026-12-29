import { auctionMinimumBid } from "./auction-rules";
import { BOARD } from "./board";
import { cardById } from "./cards";
import { randomDice } from "./dice";
import {
	assetAt,
	canDeclareBankruptcy,
	ownedGalaxyCount,
	spaceAt,
	wouldInvalidateUpgrade,
} from "./economy";
import { BLACK_HOLE_MAX_TURNS, FUEL_COST, upgradeCost } from "./rules";
import { actingPlayer } from "./state";
import { shouldAcceptTrade } from "./trading";
import type { AiProfile, AssetState, Dice, GameState, Player, RandomSource } from "./types";

export type AiAction =
	| { readonly kind: "roll"; readonly dice: Dice }
	| { readonly kind: "end-turn" }
	| { readonly kind: "buy" }
	| { readonly kind: "pass" }
	| { readonly kind: "build" }
	| { readonly kind: "skip-upgrade" }
	| { readonly kind: "pay-fuel" }
	| { readonly kind: "use-thrusters" }
	| { readonly kind: "decline-fuel" }
	| { readonly kind: "resolve-card"; readonly keep: boolean }
	| { readonly kind: "buy-takeover" }
	| { readonly kind: "pass-takeover" }
	| { readonly kind: "pay-debt" }
	| { readonly kind: "sell"; readonly spaceIndex: number }
	| { readonly kind: "mortgage"; readonly spaceIndex: number }
	| { readonly kind: "cancel-upgrade" }
	| { readonly kind: "bankrupt" }
	| { readonly kind: "auction-bid"; readonly amount: number }
	| { readonly kind: "auction-drop" }
	| { readonly kind: "accept-trade" }
	| { readonly kind: "decline-trade" };

interface AiPolicy {
	readonly reserve: number;
	readonly strategicReserve: number;
}

const POLICIES: Record<AiProfile, AiPolicy> = {
	conservative: { reserve: 600, strategicReserve: 150 },
	aggressive: { reserve: 100, strategicReserve: 0 },
};

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	return player;
}

function completesPair(state: GameState, player: Player, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	return BOARD.some(
		(candidate) =>
			candidate.kind === "property" &&
			candidate.group === space.group &&
			candidate.index !== spaceIndex &&
			assetAt(state, candidate.index).ownerId === player.id,
	);
}

function purchaseAction(state: GameState, player: Player, profile: AiProfile): AiAction {
	const phase = state.phase;
	if (phase.status !== "purchase")
		throw new RangeError("Purchase action requires a purchase phase");
	const space = spaceAt(phase.spaceIndex);
	const price = space.basePrice;
	const policy = POLICIES[profile];
	const remaining = player.credits - price;
	const strategic =
		completesPair(state, player, space.index) ||
		(space.kind === "galaxy" && ownedGalaxyCount(state, player.id) > 0);
	if (
		remaining >= policy.reserve ||
		(strategic && remaining >= policy.strategicReserve) ||
		(profile === "aggressive" && remaining >= 0)
	) {
		return { kind: "buy" };
	}
	return { kind: "pass" };
}

function upgradeAction(state: GameState, player: Player, profile: AiProfile): AiAction {
	const phase = state.phase;
	if (phase.status !== "upgrade") throw new RangeError("Upgrade action requires an upgrade phase");
	const space = spaceAt(phase.spaceIndex);
	const cost = upgradeCost(space.basePrice);
	const remaining = player.credits - cost;
	const policy = POLICIES[profile];
	const strategic = completesPair(state, player, space.index) || phase.targetTier === 4;
	if (
		remaining >= policy.reserve ||
		(strategic && remaining >= policy.strategicReserve) ||
		(profile === "aggressive" && remaining >= 0)
	) {
		return { kind: "build" };
	}
	return { kind: "skip-upgrade" };
}

function blackHoleAction(state: GameState, player: Player, profile: AiProfile): AiAction {
	const phase = state.phase;
	if (phase.status !== "black-hole-payment") {
		throw new RangeError("Black Hole action requires a payment phase");
	}
	const finalRoll = player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS;
	const hasThrusters = player.heldCards.includes("escape-thrusters");
	const canPay = player.credits >= FUEL_COST;
	if (hasThrusters && (profile === "aggressive" || finalRoll || !canPay)) {
		return { kind: "use-thrusters" };
	}
	if (canPay) return { kind: "pay-fuel" };
	if (hasThrusters) return { kind: "use-thrusters" };
	if (!finalRoll) return { kind: "decline-fuel" };
	throw new RangeError("Final Black Hole roll has no legal escape");
}

function takeoverAction(state: GameState, player: Player, profile: AiProfile): AiAction {
	const phase = state.phase;
	if (phase.status !== "takeover")
		throw new RangeError("Takeover action requires a takeover phase");
	const remaining = player.credits - phase.price;
	const policy = POLICIES[profile];
	const strategic = completesPair(state, player, phase.spaceIndex);
	if (
		remaining >= 0 &&
		(remaining >= policy.reserve ||
			(strategic && remaining >= policy.strategicReserve) ||
			profile === "aggressive")
	) {
		return { kind: "buy-takeover" };
	}
	return { kind: "pass-takeover" };
}

function liquidationCandidate(state: GameState, player: Player): AssetState | null {
	const candidates = state.assets.filter((asset) => {
		if (asset.ownerId !== player.id || wouldInvalidateUpgrade(state, asset.spaceIndex))
			return false;
		return asset.tier > 0 || !asset.mortgaged;
	});
	return (
		[...candidates].sort((first, second) => {
			const firstSpace = spaceAt(first.spaceIndex);
			const secondSpace = spaceAt(second.spaceIndex);
			const firstPair =
				firstSpace.kind === "property" && completesPair(state, player, first.spaceIndex);
			const secondPair =
				secondSpace.kind === "property" && completesPair(state, player, second.spaceIndex);
			if (firstPair !== secondPair) return firstPair ? 1 : -1;
			if (firstSpace.basePrice !== secondSpace.basePrice) {
				return firstSpace.basePrice - secondSpace.basePrice;
			}
			return first.spaceIndex - second.spaceIndex;
		})[0] ?? null
	);
}

function liquidationAction(state: GameState, player: Player): AiAction {
	const phase = state.phase;
	if (phase.status !== "liquidation")
		throw new RangeError("Liquidation action requires liquidation");
	if (phase.continuation.kind === "upgrade" && !phase.mutated && player.credits < phase.debt) {
		return { kind: "cancel-upgrade" };
	}
	if (player.credits >= phase.debt) return { kind: "pay-debt" };
	const candidate = liquidationCandidate(state, player);
	if (candidate) {
		return candidate.tier > 0
			? { kind: "sell", spaceIndex: candidate.spaceIndex }
			: { kind: "mortgage", spaceIndex: candidate.spaceIndex };
	}
	if (canDeclareBankruptcy(state)) return { kind: "bankrupt" };
	if (phase.continuation.kind === "upgrade" && !phase.mutated) return { kind: "cancel-upgrade" };
	throw new RangeError("Liquidation has no legal resolution");
}

function auctionAction(state: GameState, player: Player, profile: AiProfile): AiAction {
	const minimum = auctionMinimumBid(state);
	const space = spaceAt(state.phase.status === "auction" ? state.phase.spaceIndex : 0);
	const strategic =
		completesPair(state, player, space.index) ||
		(space.kind === "galaxy" && ownedGalaxyCount(state, player.id) > 0);
	const policy = POLICIES[profile];
	const reserve = strategic ? policy.strategicReserve : policy.reserve;
	const cap = profile === "aggressive" ? player.credits : Math.max(0, player.credits - reserve);
	return minimum <= cap ? { kind: "auction-bid", amount: minimum } : { kind: "auction-drop" };
}

function tradeAction(state: GameState, player: Player): AiAction {
	return shouldAcceptTrade(state, player.id) ? { kind: "accept-trade" } : { kind: "decline-trade" };
}

export function chooseAiAction(
	state: GameState,
	rng: RandomSource = () => 0,
	profile?: AiProfile,
	injectedDice?: Dice,
	actorId?: number,
): AiAction | null {
	const phase = state.phase;
	if (phase.status === "victory") return null;
	const phasePlayer =
		phase.status === "auction" || phase.status === "trade"
			? actingPlayer(state)
			: activePlayer(state);
	if (actorId !== undefined && actorId !== phasePlayer.id) {
		throw new RangeError("AI actor does not match the pending phase");
	}
	const player = phasePlayer;
	const selectedProfile = profile ?? player.aiProfile ?? "conservative";
	switch (phase.status) {
		case "awaiting-roll":
			return { kind: "roll", dice: injectedDice ?? randomDice(rng) };
		case "awaiting-end":
			return { kind: "end-turn" };
		case "black-hole-payment":
			return blackHoleAction(state, player, selectedProfile);
		case "purchase":
			return purchaseAction(state, player, selectedProfile);
		case "upgrade":
			return upgradeAction(state, player, selectedProfile);
		case "card": {
			const keep =
				cardById(phase.cardId).keepable === true &&
				(selectedProfile === "conservative" || player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS - 1);
			return { kind: "resolve-card", keep };
		}
		case "takeover":
			return takeoverAction(state, player, selectedProfile);
		case "liquidation":
			return liquidationAction(state, player);
		case "auction":
			return auctionAction(state, player, selectedProfile);
		case "trade":
			return tradeAction(state, player);
		default: {
			const _exhaustive: never = phase;
			throw new RangeError(`Unknown turn phase: ${String(_exhaustive)}`);
		}
	}
}
