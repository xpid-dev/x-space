import { BOARD, getSpace } from "./board";
import type { GameState, Holding, Holdings, PurchasableIndex } from "./types";
import { PURCHASABLE_INDICES } from "./types";

export function isPurchasableIndex(index: number): index is PurchasableIndex {
	return PURCHASABLE_INDICES.some((candidate) => candidate === index);
}

export function createHoldings(): Holdings {
	return Object.fromEntries(
		PURCHASABLE_INDICES.map((index) => [index, { status: "unowned" }]),
	) as Holdings;
}

export function setHolding(state: GameState, index: PurchasableIndex, holding: Holding): Holdings {
	return { ...state.holdings, [index]: holding };
}

export function ownedHolding(
	state: GameState,
	index: PurchasableIndex,
): Exclude<Holding, { status: "unowned" }> {
	const holding = state.holdings[index];
	if (holding.status !== "owned") throw new Error(`Sector ${index} is not owned`);
	return holding;
}

export function ownsPair(holdings: Holdings, index: PurchasableIndex): boolean {
	const space = getSpace(index);
	if (space.kind !== "property") return false;
	const holding = holdings[index];
	if (holding.status !== "owned") return false;
	return BOARD.filter(
		(candidate) =>
			candidate.index !== index && candidate.kind === "property" && candidate.group === space.group,
	).every((candidate) => {
		if (candidate.kind !== "property" || !isPurchasableIndex(candidate.index)) return false;
		const pairHolding = holdings[candidate.index];
		return pairHolding.status === "owned" && pairHolding.ownerId === holding.ownerId;
	});
}

export function ownedGalaxyCount(holdings: Holdings, ownerId: number): number {
	return PURCHASABLE_INDICES.filter((index) => {
		const space = getSpace(index);
		const holding = holdings[index];
		return space.kind === "galaxy" && holding.status === "owned" && holding.ownerId === ownerId;
	}).length;
}

/** A Starbase occupies the place of three Outposts for card income/fees. */
export function outpostCount(state: GameState, playerId: number): number {
	return PURCHASABLE_INDICES.reduce((total, index) => {
		const holding = state.holdings[index];
		if (holding.status !== "owned" || holding.ownerId !== playerId) return total;
		if (getSpace(index).kind !== "property" || holding.kind !== "property") return total;
		return total + (holding.tier === 4 ? 3 : holding.tier);
	}, 0);
}
