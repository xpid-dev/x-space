import { getSpace } from "./board";
import { cardById, ESCAPE_THRUSTER_ID } from "./cards";
import { mortgageValue, saleRefund } from "./economy";
import { setHolding } from "./holdings";
import { advanceTurn, currentPlayer, endState, isActive } from "./turn";
import {
	type GameActionResult,
	type GameState,
	type Holding,
	type LiquidationResolution,
	PURCHASABLE_INDICES,
	type PurchasableIndex,
	type StructureTier,
} from "./types";

export interface LiquidationRecovery {
	assets: PurchasableIndex[];
	structures: PurchasableIndex[];
	mortgageable: PurchasableIndex[];
	canLiquidate: boolean;
	canPay: boolean;
	canUseThruster: boolean;
	canBankrupt: boolean;
}

/** Canonical recovery eligibility shared by AI, saves, and the liquidation HUD. */
export function liquidationRecovery(
	state: GameState,
	resolution: LiquidationResolution,
): LiquidationRecovery {
	const debtor = state.players.find((player) => player.id === resolution.debtorId);
	const assets = PURCHASABLE_INDICES.filter((index) => {
		const holding = state.holdings[index];
		return holding.status === "owned" && holding.ownerId === resolution.debtorId;
	});
	const structures = assets.filter((index) => {
		const holding = state.holdings[index];
		return holding.status === "owned" && holding.kind === "property" && holding.tier > 0;
	});
	const mortgageable = assets.filter((index) => {
		const holding = state.holdings[index];
		if (holding.status !== "owned" || holding.mortgaged) return false;
		const space = getSpace(index);
		return space.kind === "galaxy" || (holding.kind === "property" && holding.tier === 0);
	});
	const canLiquidate = structures.length > 0 || mortgageable.length > 0;
	const credits = debtor?.credits ?? 0;
	const canPay = debtor !== undefined && credits >= resolution.amount;
	const canUseThruster =
		resolution.space === 14 &&
		resolution.reason === "fee" &&
		debtor?.escapeThrusters.includes(ESCAPE_THRUSTER_ID) === true;
	const canBankrupt =
		debtor !== undefined &&
		credits < resolution.amount &&
		state.players.some(
			(player) => player.id !== resolution.debtorId && player.active && !player.bankrupt,
		);
	return { assets, structures, mortgageable, canLiquidate, canPay, canUseThruster, canBankrupt };
}

function requireLiquidation(state: GameState): LiquidationResolution {
	if (state.phase !== "liquidation")
		throw new Error(`Cannot resolve liquidation during ${state.phase}`);
	const player = currentPlayer(state);
	if (state.resolution.debtorId !== player.id)
		throw new Error("Liquidation belongs to another player");
	return state.resolution;
}

function requireAssetOwner(state: GameState, index: PurchasableIndex) {
	if (state.phase === "liquidation") {
		const resolution = requireLiquidation(state);
		const player = currentPlayer(state);
		if (resolution.debtorId !== player.id) throw new Error("Liquidation belongs to another player");
		return player;
	}
	if (state.phase === "upgrade" || state.phase === "manage") {
		const player = currentPlayer(state);
		if (state.resolution.playerId !== player.id || state.resolution.space !== index) {
			throw new Error("Asset action does not match the landing resolution");
		}
		return player;
	}
	throw new Error(`Asset actions are unavailable during ${state.phase}`);
}

function ownedFor(
	state: GameState,
	index: PurchasableIndex,
	playerId: number,
): Exclude<Holding, { status: "unowned" }> {
	const holding = state.holdings[index];
	if (holding.status !== "owned" || holding.ownerId !== playerId) {
		throw new Error("Asset action requires debtor ownership");
	}
	return holding;
}

function assetState(
	state: GameState,
	players: GameState["players"],
	holdings: GameState["holdings"],
): GameState {
	// A partial action is a new resolution revision. Retained buttons from the
	// previous revision must not become valid again after one tick.
	if (state.phase === "upgrade")
		return { ...state, players, holdings, resolution: { ...state.resolution } };
	if (state.phase === "manage")
		return { ...state, players, holdings, resolution: { ...state.resolution } };
	if (state.phase === "liquidation")
		return { ...state, players, holdings, resolution: { ...state.resolution } };
	return { ...state, players, holdings };
}

export function sellStructure(state: GameState, index: PurchasableIndex): GameActionResult {
	const player = requireAssetOwner(state, index);
	const holding = ownedFor(state, index, player.id);
	const space = getSpace(index);
	if (space.kind !== "property" || holding.kind !== "property" || holding.tier === 0) {
		throw new Error("No structure is available to sell");
	}
	const refund = saleRefund(space);
	const players = state.players.map((candidate) =>
		candidate.id === player.id ? { ...candidate, credits: candidate.credits + refund } : candidate,
	);
	const holdings = setHolding(state, index, {
		...holding,
		tier: (holding.tier - 1) as StructureTier,
	});
	return {
		state: assetState(state, players, holdings),
		events: [
			{ type: "structure-sold", playerId: player.id, space: index, tier: holding.tier, refund },
		],
	};
}

export function mortgageAsset(state: GameState, index: PurchasableIndex): GameActionResult {
	const player = requireAssetOwner(state, index);
	const holding = ownedFor(state, index, player.id);
	if (holding.mortgaged) throw new Error("Asset is already mortgaged");
	const space = getSpace(index);
	if (space.kind === "property" && holding.kind === "property" && holding.tier !== 0) {
		throw new Error("Sell structures before mortgaging this sector");
	}
	const amount = mortgageValue(space);
	const players = state.players.map((candidate) =>
		candidate.id === player.id ? { ...candidate, credits: candidate.credits + amount } : candidate,
	);
	const holdings = setHolding(state, index, { ...holding, mortgaged: true });
	return {
		state: assetState(state, players, holdings),
		events: [{ type: "asset-mortgaged", playerId: player.id, space: index, amount }],
	};
}

export function refinanceAsset(state: GameState, index: PurchasableIndex): GameActionResult {
	if (state.phase !== "upgrade" && state.phase !== "manage") {
		throw new Error("Refinance is available from an owned landing");
	}
	const player = requireAssetOwner(state, index);
	const holding = ownedFor(state, index, player.id);
	if (!holding.mortgaged) throw new Error("Asset is not mortgaged");
	const amount = mortgageValue(getSpace(index));
	if (player.credits < amount) throw new Error("Insufficient credits to refinance asset");
	const players = state.players.map((candidate) =>
		candidate.id === player.id ? { ...candidate, credits: candidate.credits - amount } : candidate,
	);
	const holdings = setHolding(state, index, { ...holding, mortgaged: false });
	return {
		state: assetState(state, players, holdings),
		events: [{ type: "asset-refinanced", playerId: player.id, space: index, amount }],
	};
}

export function payDebt(state: GameState): GameActionResult {
	const resolution = requireLiquidation(state);
	const debtor = currentPlayer(state);
	if (debtor.credits < resolution.amount) throw new Error("Debt is not yet affordable");
	const fuelFee = resolution.reason === "fee" && resolution.space === 14;
	const players = state.players.map((candidate) => {
		if (candidate.id === debtor.id) {
			return {
				...candidate,
				credits: candidate.credits - resolution.amount,
				inBlackHole: fuelFee ? false : candidate.inBlackHole,
				blackHoleTurns: fuelFee ? 0 : candidate.blackHoleTurns,
			};
		}
		if (candidate.id === resolution.creditorId) {
			return { ...candidate, credits: candidate.credits + resolution.amount };
		}
		return candidate;
	});
	return {
		state: endState(state, players),
		events: [
			{
				type: "debt-paid",
				debtorId: debtor.id,
				creditorId: resolution.creditorId,
				space: resolution.space,
				amount: resolution.amount,
				reason: resolution.reason,
			},
		],
	};
}

export function declareBankruptcy(state: GameState): GameActionResult {
	const resolution = requireLiquidation(state);
	const debtor = currentPlayer(state);
	if (debtor.credits >= resolution.amount) throw new Error("Debt can still be paid");
	if (!state.players.some((candidate) => isActive(candidate) && candidate.id !== debtor.id)) {
		throw new Error("Bankruptcy requires another active player");
	}

	const remaining = debtor.credits;
	let decks = state.decks;
	for (const cardId of debtor.escapeThrusters) {
		const card = cardById(cardId);
		const pile = decks[card.deck];
		decks = {
			...decks,
			[card.deck]: { ...pile, discard: [...pile.discard, cardId] },
		};
	}
	const players = state.players.map((candidate) => {
		if (candidate.id === debtor.id) {
			return {
				...candidate,
				credits: 0,
				active: false,
				bankrupt: true,
				inBlackHole: false,
				blackHoleTurns: 0,
				escapeThrusters: [],
			};
		}
		if (candidate.id === resolution.creditorId) {
			return { ...candidate, credits: candidate.credits + remaining };
		}
		return candidate;
	});
	const holdings = { ...state.holdings };
	for (const index of PURCHASABLE_INDICES) {
		const holding = holdings[index];
		if (holding.status === "owned" && holding.ownerId === debtor.id) {
			holdings[index] = { status: "unowned" };
		}
	}
	const events: GameActionResult["events"] = [
		{
			type: "player-bankrupt",
			playerId: debtor.id,
			creditorId: resolution.creditorId,
			amount: remaining,
		},
	];
	const next = advanceTurn({
		...state,
		players,
		holdings,
		decks,
		phase: "end-turn",
		resolution: null,
	});
	if (next.phase === "victory") {
		events.push({
			type: "victory",
			winnerId: next.resolution.winnerId,
			reason: next.resolution.reason,
		});
	}
	return { state: next, events };
}
