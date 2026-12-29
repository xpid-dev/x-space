import { getSpace } from "$lib/engine/board";
import { COSMIC_CARDS, getCardDefinition, SUBSPACE_CARDS } from "$lib/engine/cards";
import { nextUpgrade } from "$lib/engine/economy";
import type { GameState, PendingAction, PlayerId, TradeOffer } from "$lib/engine/types";
import { isFiniteNumber, isInt, isRecord } from "./validation-helpers";

/** Validate a pendingAction against a partially built draft state. */
export function validatePending(value: unknown, state: GameState): PendingAction | null {
	if (!isRecord(value) || typeof value.type !== "string") return null;
	if (!isInt(value.playerId) || value.playerId < 0 || value.playerId >= state.players.length)
		return null;
	if (value.playerId !== state.currentPlayerIndex) return null;
	const playerId = value.playerId as PlayerId;
	switch (value.type) {
		case "buy": {
			if (!isInt(value.index) || value.index < 0 || value.index > 27) return null;
			const space = getSpace(value.index);
			if (space.kind !== "property" && space.kind !== "galaxy") return null;
			if (state.ownership[value.index]) return null;
			return { type: "buy", playerId, index: value.index };
		}
		case "upgrade": {
			if (!isInt(value.index) || value.index < 0 || value.index > 27) return null;
			const space = getSpace(value.index);
			if (space.kind !== "property") return null;
			const ownership = state.ownership[value.index];
			if (!ownership || ownership.ownerId !== playerId || ownership.mortgaged) return null;
			if (nextUpgrade(state, space, ownership) === null) return null;
			return { type: "upgrade", playerId, index: value.index };
		}
		case "liquidation": {
			if (!isInt(value.creditorId) || value.creditorId === playerId) return null;
			if (!isInt(value.index) || value.index < 0 || value.index > 27) return null;
			if (!isFiniteNumber(value.amount) || value.amount <= 0) return null;
			const space = getSpace(value.index);
			if (space.kind !== "property" && space.kind !== "galaxy") return null;
			if (state.ownership[value.index]?.ownerId !== (value.creditorId as PlayerId)) return null;
			return {
				type: "liquidation",
				playerId,
				creditorId: value.creditorId as PlayerId,
				amount: value.amount,
				index: value.index,
			};
		}
		case "card": {
			if (value.deck !== "cosmic-anomaly" && value.deck !== "subspace") return null;
			const deckCards = value.deck === "cosmic-anomaly" ? COSMIC_CARDS : SUBSPACE_CARDS;
			if (typeof value.cardId !== "string" || !deckCards.some((c) => c.id === value.cardId))
				return null;
			return { type: "card", playerId, deck: value.deck, cardId: value.cardId };
		}
		case "takeover": {
			if (!isInt(value.creditorId) || value.creditorId === playerId) return null;
			if (!isInt(value.index) || value.index < 0 || value.index > 27) return null;
			const space = getSpace(value.index);
			if (space.kind !== "property" || !isFiniteNumber(value.amount)) return null;
			if (value.amount !== space.price * 2) return null;
			const ownership = state.ownership[value.index];
			if (!ownership || ownership.ownerId !== (value.creditorId as PlayerId)) return null;
			if (ownership.mortgaged || ownership.outposts !== 0 || ownership.starbase) return null;
			return {
				type: "takeover",
				playerId,
				creditorId: value.creditorId as PlayerId,
				index: value.index,
				amount: value.amount,
			};
		}
		case "auction": {
			if (!isInt(value.index) || value.index < 0 || value.index > 27) return null;
			const space = getSpace(value.index);
			if (space.kind !== "property" && space.kind !== "galaxy") return null;
			if (state.ownership[value.index]) return null;
			const openingBid = Math.max(10, Math.floor(space.price / 10));
			if (value.openingBid !== openingBid || value.increment !== 10) return null;
			if (!isInt(value.currentBid) || value.currentBid < 0) return null;
			if (!Array.isArray(value.activeBidders) || value.activeBidders.length === 0) return null;
			const active = new Set<number>();
			for (const id of value.activeBidders) {
				if (!isInt(id) || id < 0 || id >= state.players.length) return null;
				if (id === playerId) return null; // the lander never bids on their own auction
				if (active.has(id)) return null;
				active.add(id);
				const bidder = state.players[id];
				if (!bidder || bidder.bankrupt || bidder.credits < openingBid) return null;
			}
			if (!isInt(value.currentBidderId) || !active.has(value.currentBidderId)) return null;
			const nextMin = value.currentBid === 0 ? openingBid : value.currentBid + 10;
			const currentBidder = state.players[value.currentBidderId as PlayerId];
			if (!currentBidder || currentBidder.credits < nextMin) return null;
			if (value.highBidderId === null) {
				if (value.currentBid !== 0) return null;
			} else {
				if (!isInt(value.highBidderId) || !active.has(value.highBidderId)) return null;
				if (value.currentBid < openingBid) return null;
			}
			return {
				type: "auction",
				playerId,
				index: value.index,
				openingBid,
				increment: 10,
				currentBid: value.currentBid,
				highBidderId: value.highBidderId as PlayerId | null,
				currentBidderId: value.currentBidderId as PlayerId,
				activeBidders: value.activeBidders as PlayerId[],
			};
		}
		default:
			return null;
	}
}

function isKeepCard(id: string): boolean {
	try {
		return getCardDefinition(id).effect.kind === "keep";
	} catch {
		return false;
	}
}

/** Validate a pendingTrade against a partially built draft state. */
export function validatePendingTrade(value: unknown, state: GameState): TradeOffer | null {
	if (!isRecord(value)) return null;
	if (!isInt(value.proposerId) || value.proposerId !== state.currentPlayerIndex) return null;
	if (!isInt(value.recipientId) || value.recipientId === value.proposerId) return null;
	if (value.recipientId < 0 || value.recipientId >= state.players.length) return null;
	const proposer = state.players[value.proposerId as PlayerId];
	const recipient = state.players[value.recipientId as PlayerId];
	if (!proposer || !recipient || proposer.bankrupt || recipient.bankrupt) return null;
	for (const key of ["proposerCredits", "recipientCredits"] as const) {
		if (!isInt(value[key]) || value[key] < 0) return null;
	}
	if ((value.proposerCredits as number) > proposer.credits) return null;
	if ((value.recipientCredits as number) > recipient.credits) return null;
	// Shape-check every field before dereferencing it: a corrupt save may
	// omit or null any of these, and validation must return null, never throw.
	if (!Array.isArray(value.proposerIndices) || !Array.isArray(value.recipientIndices)) return null;
	if (!isInt(value.proposerThrusters) || value.proposerThrusters < 0) return null;
	if (!isInt(value.recipientThrusters) || value.recipientThrusters < 0) return null;
	const offer = {
		proposerId: value.proposerId as PlayerId,
		recipientId: value.recipientId as PlayerId,
		proposerCredits: value.proposerCredits as number,
		recipientCredits: value.recipientCredits as number,
		proposerIndices: value.proposerIndices,
		recipientIndices: value.recipientIndices,
		proposerThrusters: value.proposerThrusters,
		recipientThrusters: value.recipientThrusters,
	};
	if (
		offer.proposerIndices.length === 0 &&
		offer.recipientIndices.length === 0 &&
		offer.proposerCredits === 0 &&
		offer.recipientCredits === 0 &&
		offer.proposerThrusters === 0 &&
		offer.recipientThrusters === 0
	)
		return null;
	if (offer.proposerThrusters > (state.heldCards[offer.proposerId] ?? []).filter(isKeepCard).length)
		return null;
	if (
		offer.recipientThrusters > (state.heldCards[offer.recipientId] ?? []).filter(isKeepCard).length
	)
		return null;
	for (const [indices, giverId] of [
		[offer.proposerIndices, offer.proposerId],
		[offer.recipientIndices, offer.recipientId],
	] as const) {
		if (!Array.isArray(indices)) return null;
		if (new Set(indices).size !== indices.length) return null;
		for (const index of indices) {
			if (!isInt(index) || index < 0 || index > 27) return null;
			const space = getSpace(index);
			if (space.kind !== "property" && space.kind !== "galaxy") return null;
			const ownership = state.ownership[index];
			if (!ownership || ownership.ownerId !== giverId) return null;
			if (ownership.mortgaged || ownership.outposts > 0 || ownership.starbase) return null;
		}
	}
	return offer;
}
