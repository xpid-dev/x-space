import { startAuction } from "./auction";
import { getSpace } from "./board";
import {
	isPurchasableIndex,
	ownedGalaxyCount,
	ownedHolding,
	ownsPair,
	setHolding,
} from "./holdings";
import { currentPlayer, endState, playerById } from "./turn";
import { upgradeCost } from "./valuation";

export { netWorth, upgradeCost } from "./valuation";

import type {
	GalaxySpace,
	GameActionResult,
	GameState,
	Holding,
	Holdings,
	PropertySpace,
	PurchasableIndex,
	SpaceIndex,
	StructureTier,
} from "./types";

export const RENT_ESCALATION_START_ROUND = 8;
export const RENT_ESCALATION_PERIOD = 4;

/** ×1 through round 7, ×2 in rounds 8–11, then one step every four rounds. */
export function rentMultiplier(round: number): number {
	if (!Number.isSafeInteger(round) || round < 1)
		throw new Error("Round must be a positive integer");
	if (round < RENT_ESCALATION_START_ROUND) return 1;
	return 2 + Math.floor((round - RENT_ESCALATION_START_ROUND) / RENT_ESCALATION_PERIOD);
}

export type RentConfiguration =
	| { kind: "property"; tier: StructureTier; pair: boolean }
	| { kind: "galaxy"; count: number };

/** Canonical rent for a hypothetical configuration, shared by play and dossiers. */
export function rentForConfiguration(
	space: PropertySpace | GalaxySpace,
	configuration: RentConfiguration,
	round = 1,
): number {
	const multiplier = rentMultiplier(round);
	if (space.kind === "property" && configuration.kind === "property") {
		return space.rents[configuration.tier] * (configuration.pair ? 2 : 1) * multiplier;
	}
	if (space.kind === "galaxy" && configuration.kind === "galaxy") {
		if (
			!Number.isInteger(configuration.count) ||
			configuration.count < 1 ||
			configuration.count > 4
		) {
			throw new Error("Galaxy rent requires one through four owned gates");
		}
		return (space.rentByOwnership[configuration.count - 1] ?? 0) * multiplier;
	}
	throw new Error("Rent configuration does not match the sector kind");
}

/** Rent uses canonical holdings and the visible round-based escalation curve. */
export function rentFor(holdings: Holdings, index: PurchasableIndex, round = 1): number {
	const space = getSpace(index);
	const holding = holdings[index];
	if (holding.status !== "owned" || holding.mortgaged) return 0;
	if (space.kind === "property" && holding.kind === "property") {
		return rentForConfiguration(
			space,
			{ kind: "property", tier: holding.tier, pair: ownsPair(holdings, index) },
			round,
		);
	}
	if (space.kind === "galaxy" && holding.kind === "galaxy") {
		return rentForConfiguration(
			space,
			{ kind: "galaxy", count: ownedGalaxyCount(holdings, holding.ownerId) },
			round,
		);
	}
	throw new Error(`Holding kind does not match sector ${index}`);
}

/** One tier is sold at a time; the refund is half of that tier's build cost. */
export function saleRefund(space: PropertySpace): number {
	return upgradeCost(space) / 2;
}

export function mortgageValue(space: { price: number }): number {
	return space.price / 2;
}

export function canBuild(state: GameState, index: PurchasableIndex): boolean {
	if (state.phase !== "upgrade" || state.resolution.space !== index) return false;
	const player = currentPlayer(state);
	const space = getSpace(index);
	const holding = state.holdings[index];
	if (space.kind !== "property" || holding.status !== "owned" || holding.ownerId !== player.id) {
		return false;
	}
	if (holding.kind !== "property" || holding.mortgaged || holding.tier >= 4) return false;
	if (player.credits < upgradeCost(space)) return false;
	return holding.tier < 3 || ownsPair(state.holdings, index);
}

export function resolveDebt(
	state: GameState,
	debtorId: number,
	creditorId: number | null,
	space: SpaceIndex,
	amount: number,
	reason: "rent" | "fee",
): GameActionResult {
	playerById(state, debtorId);
	if (amount < 0) throw new Error("Debt cannot be negative");
	if (amount === 0) {
		return {
			state: endState(state),
			events: [{ type: "debt-paid", debtorId, creditorId, space, amount, reason }],
		};
	}
	return {
		state: {
			...state,
			phase: "liquidation",
			resolution: { kind: "liquidation", debtorId, creditorId, space, amount, reason },
		},
		events: [{ type: "debt-due", debtorId, creditorId, space, amount, reason }],
	};
}

export function resolveLanding(state: GameState, playerId: number): GameActionResult {
	const player = playerById(state, playerId);
	const index = player.position;
	if (!isPurchasableIndex(index)) return { state: endState(state), events: [] };
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		return { state: endState(state), events: [] };
	}
	const holding = state.holdings[index];
	if (holding.status === "unowned") {
		if (player.credits < space.price) return startAuction(state, playerId, index, "unaffordable");
		return {
			state: {
				...state,
				phase: "purchase",
				resolution: { kind: "purchase", playerId, space: index },
			},
			events: [],
		};
	}
	if (holding.ownerId === playerId) {
		if (space.kind === "galaxy") {
			return {
				state: {
					...state,
					phase: "manage",
					resolution: { kind: "manage", playerId, space: index },
				},
				events: [],
			};
		}
		return {
			state: {
				...state,
				phase: "upgrade",
				resolution: { kind: "upgrade", playerId, space: index },
			},
			events: [],
		};
	}

	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		holding.kind === "property" &&
		holding.tier === 0
	) {
		return {
			state: {
				...state,
				phase: "takeover",
				resolution: {
					kind: "takeover",
					playerId,
					sellerId: holding.ownerId,
					space: index,
					price: space.price * 2,
				},
			},
			events: [],
		};
	}
	return resolveRent(state, playerId, holding.ownerId, index);
}

/** Resolve rent after a normal landing or a declined Hostile Takeover. */
export function resolveRent(
	state: GameState,
	playerId: number,
	sellerId: number,
	index: PurchasableIndex,
): GameActionResult {
	const player = playerById(state, playerId);
	ownedHolding(state, index);
	const amount = rentFor(state.holdings, index, state.round);
	if (player.credits < amount) return resolveDebt(state, playerId, sellerId, index, amount, "rent");
	const players = state.players.map((candidate) => {
		if (candidate.id === playerId) return { ...candidate, credits: candidate.credits - amount };
		if (candidate.id === sellerId) return { ...candidate, credits: candidate.credits + amount };
		return candidate;
	});
	return {
		state: endState(state, players),
		events: [{ type: "rent-paid", debtorId: playerId, creditorId: sellerId, space: index, amount }],
	};
}

function requireResolution(state: GameState, kind: "purchase" | "upgrade" | "manage") {
	if (state.phase !== kind) throw new Error(`Cannot resolve ${kind} during ${state.phase}`);
	const player = currentPlayer(state);
	if (state.resolution.playerId !== player.id)
		throw new Error("Resolution belongs to another player");
	return { player, space: state.resolution.space };
}

export function purchaseProperty(state: GameState): GameActionResult {
	const { player, space: index } = requireResolution(state, "purchase");
	const space = getSpace(index);
	const holding = state.holdings[index];
	if (holding.status !== "unowned") throw new Error("Sector is already owned");
	if (player.credits < space.price) throw new Error("Insufficient credits to purchase sector");
	const players = state.players.map((candidate) =>
		candidate.id === player.id
			? { ...candidate, credits: candidate.credits - space.price }
			: candidate,
	);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("Only planets, moons, and galaxies can be purchased");
	}
	const owned: Holding =
		space.kind === "property"
			? { status: "owned", ownerId: player.id, kind: "property", tier: 0, mortgaged: false }
			: { status: "owned", ownerId: player.id, kind: "galaxy", mortgaged: false };
	const holdings = setHolding(state, index, owned);
	return {
		state: endState(state, players, holdings),
		events: [{ type: "property-purchased", playerId: player.id, space: index, price: space.price }],
	};
}

export function passPurchase(state: GameState): GameActionResult {
	const { player, space: index } = requireResolution(state, "purchase");
	const reason = player.credits < getSpace(index).price ? "unaffordable" : "passed";
	const auction = startAuction(state, player.id, index, reason);
	return {
		state: auction.state,
		events: [{ type: "purchase-passed", playerId: player.id, space: index }, ...auction.events],
	};
}

export function upgradeProperty(state: GameState): GameActionResult {
	const { player, space: index } = requireResolution(state, "upgrade");
	const space = getSpace(index);
	if (space.kind !== "property") throw new Error("Galaxies cannot be upgraded");
	const holding = state.holdings[index];
	if (holding.status !== "owned" || holding.ownerId !== player.id || holding.kind !== "property") {
		throw new Error("Upgrade requires current ownership");
	}
	if (holding.mortgaged) throw new Error("Mortgaged sectors cannot be upgraded");
	if (holding.tier >= 4) throw new Error("Starbase is already at maximum tier");
	if (holding.tier === 3 && !ownsPair(state.holdings, index)) {
		throw new Error("Starbase requires the full color pair");
	}
	const cost = upgradeCost(space);
	if (player.credits < cost) throw new Error("Insufficient credits for upgrade");
	const tier = (holding.tier + 1) as StructureTier;
	const players = state.players.map((candidate) =>
		candidate.id === player.id ? { ...candidate, credits: candidate.credits - cost } : candidate,
	);
	const holdings = setHolding(state, index, { ...holding, tier });
	return {
		state: endState(state, players, holdings),
		events: [{ type: "upgrade-built", playerId: player.id, space: index, tier, cost }],
	};
}

export function skipLanding(state: GameState): GameActionResult {
	if (state.phase !== "upgrade" && state.phase !== "manage") {
		throw new Error(`Cannot skip landing during ${state.phase}`);
	}
	const { player, space: index } = requireResolution(state, state.phase);
	return {
		state: endState(state),
		events: [{ type: "landing-skipped", playerId: player.id, space: index }],
	};
}

function requireTakeover(state: GameState) {
	if (state.phase !== "takeover") throw new Error(`Cannot resolve takeover during ${state.phase}`);
	const player = currentPlayer(state);
	if (state.resolution.playerId !== player.id)
		throw new Error("Takeover belongs to another player");
	const holding = state.holdings[state.resolution.space];
	if (holding.status !== "owned" || holding.ownerId !== state.resolution.sellerId) {
		throw new Error("Takeover seller no longer owns the sector");
	}
	return { player, resolution: state.resolution, holding };
}

export function acceptTakeover(state: GameState): GameActionResult {
	const { player, resolution, holding } = requireTakeover(state);
	if (!state.modifiers.hostileTakeover) throw new Error("Hostile Takeover is disabled");
	if (holding.kind !== "property" || holding.tier !== 0) {
		throw new Error("Only un-upgraded planets can be taken over");
	}
	if (player.credits < resolution.price) throw new Error("Insufficient credits for takeover");
	const players = state.players.map((candidate) => {
		if (candidate.id === player.id)
			return { ...candidate, credits: candidate.credits - resolution.price };
		if (candidate.id === resolution.sellerId)
			return { ...candidate, credits: candidate.credits + resolution.price };
		return candidate;
	});
	const holdings = setHolding(state, resolution.space, { ...holding, ownerId: player.id });
	return {
		state: endState(state, players, holdings),
		events: [
			{
				type: "takeover-completed",
				playerId: player.id,
				sellerId: resolution.sellerId,
				space: resolution.space,
				price: resolution.price,
			},
		],
	};
}

export function declineTakeover(state: GameState): GameActionResult {
	const { player, resolution } = requireTakeover(state);
	const rent = resolveRent(state, player.id, resolution.sellerId, resolution.space);
	return {
		state: rent.state,
		events: [
			{
				type: "takeover-declined",
				playerId: player.id,
				sellerId: resolution.sellerId,
				space: resolution.space,
				price: resolution.price,
			},
			...rent.events,
		],
	};
}
