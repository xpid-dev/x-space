import type { AiStrategy } from "./ai";
import { getSpace, propertyGroupIndexes } from "./board";
import { ownedGalaxiesCount, ownsPair } from "./economy";
import type { GameState, PendingTrade, Player, PropertySpace } from "./types";

function completesPairFor(state: GameState, playerId: number, space: PropertySpace): boolean {
	const indexes = propertyGroupIndexes(space.colorGroup);
	if (indexes.length !== 2) return false;
	const other = indexes.find((index) => index !== space.index);
	return other !== undefined && state.ownership[other]?.ownerId === playerId;
}

/** Deterministic ceiling for an AI bid, always bounded by liquid credits. */
export function aiAuctionMaxBid(state: GameState, player: Player, strategy: AiStrategy): number {
	const auction = state.pendingAuction;
	if (!auction) return 0;
	const space = getSpace(auction.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return 0;
	let value = space.price * strategy.auctionValueMultiplier;
	if (space.kind === "property" && completesPairFor(state, player.id, space)) {
		value *= strategy.auctionPairBonus;
	}
	if (space.kind === "galaxy" && ownedGalaxiesCount(state, player.id) > 0) {
		value *= strategy.auctionGalaxyBonus;
	}
	const budget = Math.max(0, player.credits - strategy.auctionReserve);
	return Math.min(player.credits, budget, Math.floor(value));
}

/** Net value of an incoming trade from the recipient's perspective. */
export function tradeValueForRecipient(
	state: GameState,
	pending: PendingTrade,
	recipient: Player,
	strategy: AiStrategy,
): number {
	const { offer } = pending;
	let value = offer.creditsFromProposer - offer.creditsFromRecipient;
	for (const index of offer.spacesFromProposer) {
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		let assetValue = space.price;
		if (space.kind === "property" && completesPairFor(state, recipient.id, space)) {
			assetValue *= 1 + strategy.tradePairBonus;
		} else if (space.kind === "galaxy" && ownedGalaxiesCount(state, recipient.id) > 0) {
			assetValue *= 1.12;
		}
		value += assetValue;
	}
	for (const index of offer.spacesFromRecipient) {
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		let assetValue = space.price;
		if (space.kind === "property" && ownsPair(state, recipient.id, space.colorGroup)) {
			assetValue *= 1 + strategy.tradePairPenalty;
		}
		value -= assetValue;
	}
	const thrustersIn = offer.thrusterIdsFromProposer.length;
	const thrustersOut = offer.thrusterIdsFromRecipient.length;
	value += (thrustersIn - thrustersOut) * strategy.thrusterValue;
	return value;
}
