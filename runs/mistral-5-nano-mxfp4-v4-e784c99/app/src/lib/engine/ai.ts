import { type ActionOptions, executeAction } from "./actions";
import { getSpace } from "./board";
import { ESCAPE_THRUSTER_ID } from "./cards";
import {
	acceptTakeover,
	canBuild,
	mortgageValue,
	purchaseProperty,
	rentFor,
	upgradeCost,
} from "./economy";
import { FUEL_ESCAPE_COST } from "./game";
import { ownedGalaxyCount, ownsPair } from "./holdings";
import { liquidationRecovery } from "./liquidation";
import { acceptTrade, validateTradeAssets } from "./trading";
import { currentPlayer, decisionPlayer, playerById } from "./turn";
import type {
	ActionExecutionResult,
	AiAction,
	AiProfile,
	GameState,
	LiquidationResolution,
	ManageResolution,
	PurchasableIndex,
	PurchaseResolution,
	TakeoverResolution,
	TradeResolution,
	UpgradeResolution,
} from "./types";
import { PURCHASABLE_INDICES } from "./types";
import { netWorth } from "./valuation";

const RESERVES: Record<AiProfile, number> = {
	conservative: 500,
	aggressive: 200,
};

function acquisitionResolution(state: GameState): PurchaseResolution | TakeoverResolution {
	if (state.phase === "purchase") return state.resolution;
	if (state.phase === "takeover") return state.resolution;
	throw new Error("Expected an acquisition resolution");
}

function managementResolution(state: GameState): UpgradeResolution | ManageResolution {
	if (state.phase === "upgrade") return state.resolution;
	if (state.phase === "manage") return state.resolution;
	throw new Error("Expected a management resolution");
}

function liquidationResolution(state: GameState): LiquidationResolution {
	if (state.phase === "liquidation") return state.resolution;
	throw new Error("Expected a liquidation resolution");
}

function ownedBy(state: GameState, index: PurchasableIndex, playerId: number) {
	const holding = state.holdings[index];
	return holding.status === "owned" && holding.ownerId === playerId ? holding : null;
}

function completesPair(state: GameState): boolean {
	const resolution = acquisitionResolution(state);
	const player = currentPlayer(state);
	const price =
		resolution.kind === "purchase" ? getSpace(resolution.space).price : resolution.price;
	if (player.credits < price) return false;
	const acquired =
		resolution.kind === "purchase" ? purchaseProperty(state).state : acceptTakeover(state).state;
	const holding = acquired.holdings[resolution.space];
	if (holding.status !== "owned" || holding.ownerId !== player.id) return false;
	return ownsPair(acquired.holdings, resolution.space);
}

function acquisitionAction(state: GameState, profile: AiProfile): AiAction {
	const resolution = acquisitionResolution(state);
	const player = currentPlayer(state);
	const index = resolution.space;
	const price = resolution.kind === "purchase" ? getSpace(index).price : resolution.price;
	const remaining = player.credits - price;
	const decline: AiAction =
		resolution.kind === "purchase" ? { type: "pass" } : { type: "takeover-decline" };
	if (remaining < 0) return decline;
	const pair = completesPair(state);
	const galaxy = getSpace(index).kind === "galaxy";
	// Conservative never spends its advertised 500 CR safety reserve. Aggressive
	// can commit to a pair or a Warp Gate, with each existing gate improving the
	// gate's strategic value without changing the deterministic tie order.
	const galaxyCount = galaxy ? ownedGalaxyCount(state.holdings, player.id) : 0;
	const strategicReserve =
		profile === "conservative"
			? RESERVES.conservative
			: pair
				? 100
				: galaxy
					? Math.max(100, RESERVES.aggressive - galaxyCount * 25)
					: RESERVES.aggressive;
	if (remaining >= strategicReserve) {
		return resolution.kind === "purchase" ? { type: "purchase" } : { type: "takeover-accept" };
	}
	return decline;
}

function managementAction(state: GameState, profile: AiProfile): AiAction {
	const resolution = managementResolution(state);
	const player = currentPlayer(state);
	const index = resolution.space;
	const holding = ownedBy(state, index, player.id);
	const space = getSpace(index);
	if (holding?.mortgaged) {
		const amount = mortgageValue(space);
		return player.credits >= amount + RESERVES[profile]
			? { type: "refinance", space: index }
			: { type: "skip" };
	}
	if (state.phase === "upgrade" && canBuild(state, index)) {
		const cost = space.kind === "property" ? upgradeCost(space) : 0;
		if (player.credits >= cost + RESERVES[profile]) return { type: "upgrade" };
	}
	if (
		holding &&
		!holding.mortgaged &&
		(space.kind === "galaxy" || (holding.kind === "property" && holding.tier === 0)) &&
		player.credits < RESERVES[profile]
	) {
		return { type: "mortgage", space: index };
	}
	return { type: "skip" };
}

function escapeAction(state: GameState, profile: AiProfile): AiAction {
	const player = currentPlayer(state);
	if (player.escapeThrusters.includes(ESCAPE_THRUSTER_ID)) return { type: "thruster" };
	const mustPay = player.blackHoleTurns >= 2;
	const reserve = mustPay ? 0 : RESERVES[profile];
	return player.credits >= FUEL_ESCAPE_COST + reserve ? { type: "pay-fuel" } : { type: "roll" };
}

function assetImpact(state: GameState, index: PurchasableIndex, playerId: number): number {
	const holding = ownedBy(state, index, playerId);
	if (!holding) return Number.POSITIVE_INFINITY;
	const space = getSpace(index);
	const rent = rentFor(state.holdings, index, state.round);
	const pair = space.kind === "property" && ownsPair(state.holdings, index) ? 1_000 : 0;
	const galaxy = space.kind === "galaxy" ? 100 : 0;
	return rent + pair + galaxy;
}

function liquidationAction(state: GameState): AiAction | null {
	const resolution = liquidationResolution(state);
	const player = currentPlayer(state);
	const recovery = liquidationRecovery(state, resolution);
	if (recovery.canUseThruster) return { type: "thruster" };
	if (recovery.canPay) return { type: "pay-debt" };
	const byImpact = (a: PurchasableIndex, b: PurchasableIndex): number =>
		assetImpact(state, a, player.id) - assetImpact(state, b, player.id) || a - b;
	const structures = [...recovery.structures].sort(byImpact);
	if (structures[0] !== undefined) return { type: "sell", space: structures[0] };
	const mortgageable = [...recovery.mortgageable].sort(byImpact);
	if (mortgageable[0] !== undefined) return { type: "mortgage", space: mortgageable[0] };
	return recovery.canBankrupt ? { type: "bankrupt" } : null;
}

function auctionAction(state: GameState, profile: AiProfile): AiAction {
	if (state.phase !== "auction") throw new Error("Expected an auction");
	const resolution = state.resolution;
	const bidder = playerById(state, resolution.currentBidderId);
	const space = getSpace(resolution.space);
	const minimum = resolution.currentBid + resolution.increment;
	const holdings = {
		...state.holdings,
		[resolution.space]:
			space.kind === "property"
				? {
						status: "owned" as const,
						ownerId: bidder.id,
						kind: "property" as const,
						tier: 0 as const,
						mortgaged: false,
					}
				: {
						status: "owned" as const,
						ownerId: bidder.id,
						kind: "galaxy" as const,
						mortgaged: false,
					},
	};
	const pair = space.kind === "property" && ownsPair(holdings, resolution.space);
	const galaxyCount = space.kind === "galaxy" ? ownedGalaxyCount(state.holdings, bidder.id) : 0;
	const reserve =
		profile === "conservative"
			? RESERVES.conservative
			: pair
				? 100
				: galaxyCount > 0
					? Math.max(100, RESERVES.aggressive - galaxyCount * 25)
					: RESERVES.aggressive;
	const strategicBudget = bidder.credits - reserve + (pair ? space.price : 0) + galaxyCount * 50;
	return minimum <= bidder.credits && minimum <= strategicBudget
		? { type: "auction-bid", amount: minimum }
		: { type: "auction-drop" };
}

function portfolioValue(state: GameState, playerId: number): number {
	let value = netWorth(state, playerId) + playerById(state, playerId).escapeThrusters.length * 250;
	for (const index of PURCHASABLE_INDICES) {
		const holding = state.holdings[index];
		if (holding.status !== "owned" || holding.ownerId !== playerId) continue;
		value += rentFor(state.holdings, index, state.round);
		if (holding.kind === "property" && ownsPair(state.holdings, index)) value += 250;
		if (holding.kind === "galaxy") value += ownedGalaxyCount(state.holdings, playerId) * 50;
	}
	return value;
}

function tradeAction(state: GameState, profile: AiProfile): AiAction {
	if (state.phase !== "trade") throw new Error("Expected a trade");
	const resolution: TradeResolution = state.resolution;
	const recipient = playerById(state, resolution.recipientId);
	const invalid = validateTradeAssets(
		state.players,
		state.holdings,
		resolution.proposerId,
		resolution.recipientId,
		resolution.give,
		resolution.receive,
	);
	if (invalid) return { type: "trade-decline" };
	const accepted = acceptTrade(state).state;
	const gain = portfolioValue(accepted, recipient.id) - portfolioValue(state, recipient.id);
	const reserve = profile === "conservative" ? 300 : 100;
	return gain >= 0 && playerById(accepted, recipient.id).credits >= reserve
		? { type: "trade-accept" }
		: { type: "trade-decline" };
}

/** Choose only from legal actions for the seat that must decide; no RNG is consumed. */
export function chooseAiAction(state: GameState, profile?: AiProfile): AiAction | null {
	if (state.phase === "victory") return null;
	const player = decisionPlayer(state);
	if (player.controller.type !== "ai") return null;
	const selected = profile ?? player.controller.profile;
	switch (state.phase) {
		case "roll":
			return player.inBlackHole ? escapeAction(state, selected) : { type: "roll" };
		case "end-turn":
			return { type: "end-turn" };
		case "purchase":
		case "takeover":
			return acquisitionAction(state, selected);
		case "upgrade":
		case "manage":
			return managementAction(state, selected);
		case "card":
			return { type: "card" };
		case "liquidation":
			return liquidationAction(state);
		case "auction":
			return auctionAction(state, selected);
		case "trade":
			return tradeAction(state, selected);
	}
}

/** Execute an AI command only for the AI-owned decision seat. */
export function applyAiAction(
	state: GameState,
	action: AiAction,
	options: ActionOptions = {},
): ActionExecutionResult {
	if (decisionPlayer(state).controller.type !== "ai") {
		throw new Error("AI actions require an AI-controlled decision player");
	}
	return executeAction(state, action, options);
}
