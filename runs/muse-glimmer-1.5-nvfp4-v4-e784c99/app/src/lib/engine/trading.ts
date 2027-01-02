import { spaceAt } from "./board";
import { isPurchasable } from "./economy";
import type { GameState, Player, TradeOffer } from "./types";

/** Only un-upgraded, unmortgaged, owned purchasable spaces are tradable. */
export function isTradableSpace(state: GameState, spaceIndex: number, ownerId: string): boolean {
	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.ownerId !== ownerId) return false;
	if (ownership.upgradeLevel !== 0 || ownership.mortgaged) return false;
	return isPurchasable(spaceAt(spaceIndex));
}

/** Core offer validation, independent of phase / pending-trade presence. */
export function isValidTradeOffer(state: GameState, offer: TradeOffer): boolean {
	const proposer = state.players.find((p) => p.id === offer.proposerId);
	const recipient = state.players.find((p) => p.id === offer.recipientId);
	if (!proposer || !recipient || proposer.id === recipient.id) return false;
	if (proposer.bankrupt || recipient.bankrupt) return false;
	if (!Number.isInteger(offer.creditsFromProposer) || offer.creditsFromProposer < 0) return false;
	if (!Number.isInteger(offer.creditsFromRecipient) || offer.creditsFromRecipient < 0) return false;
	if (offer.creditsFromProposer > proposer.credits) return false;
	if (offer.creditsFromRecipient > recipient.credits) return false;
	if (!Array.isArray(offer.spacesFromProposer) || !Array.isArray(offer.spacesFromRecipient))
		return false;
	if (
		typeof offer.thrustersFromProposer !== "boolean" ||
		typeof offer.thrustersFromRecipient !== "boolean"
	)
		return false;
	const isEmpty =
		offer.creditsFromProposer === 0 &&
		offer.creditsFromRecipient === 0 &&
		offer.spacesFromProposer.length === 0 &&
		offer.spacesFromRecipient.length === 0 &&
		!offer.thrustersFromProposer &&
		!offer.thrustersFromRecipient;
	if (isEmpty) return false;
	const checkSide = (spaces: number[], giver: Player): boolean => {
		if (new Set(spaces).size !== spaces.length) return false;
		return spaces.every((idx) => Number.isInteger(idx) && isTradableSpace(state, idx, giver.id));
	};
	if (!checkSide(offer.spacesFromProposer, proposer)) return false;
	if (!checkSide(offer.spacesFromRecipient, recipient)) return false;
	if (offer.spacesFromProposer.some((idx) => offer.spacesFromRecipient.includes(idx))) return false;
	if (offer.thrustersFromProposer && !proposer.hasEscapeThrusters) return false;
	if (offer.thrustersFromRecipient && !recipient.hasEscapeThrusters) return false;
	// A thruster receiver must not already hold one unless they give theirs away (swap).
	if (offer.thrustersFromProposer && recipient.hasEscapeThrusters && !offer.thrustersFromRecipient)
		return false;
	if (offer.thrustersFromRecipient && proposer.hasEscapeThrusters && !offer.thrustersFromProposer)
		return false;
	return true;
}

function copyOffer(offer: TradeOffer): TradeOffer {
	return {
		...offer,
		spacesFromProposer: [...offer.spacesFromProposer],
		spacesFromRecipient: [...offer.spacesFromRecipient],
	};
}

/**
 * Open a trade proposal. Only the current player, only in awaitingRoll /
 * awaitingEndTurn, with no pending action and no other pending trade.
 * Invalid proposals are no-ops returning `state`.
 */
export function proposeTrade(state: GameState, offer: TradeOffer): GameState {
	if (state.phase !== "awaitingRoll" && state.phase !== "awaitingEndTurn") return state;
	if (state.pendingAction !== null || state.pendingTrade !== null) return state;
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer || offer.proposerId !== proposer.id) return state;
	if (!isValidTradeOffer(state, offer)) return state;
	return { ...state, pendingTrade: copyOffer(offer) };
}

/** Re-validates the pending offer, then applies it as one atomic replacement. */
export function acceptTrade(state: GameState): GameState {
	const offer = state.pendingTrade;
	if (!offer) return state;
	if (!isValidTradeOffer(state, offer)) return state;
	const proposer = state.players.find((p) => p.id === offer.proposerId);
	const recipient = state.players.find((p) => p.id === offer.recipientId);
	if (!proposer || !recipient) return state;
	const nextProposer: Player = {
		...proposer,
		credits: proposer.credits - offer.creditsFromProposer + offer.creditsFromRecipient,
		hasEscapeThrusters: offer.thrustersFromRecipient
			? true
			: offer.thrustersFromProposer
				? false
				: proposer.hasEscapeThrusters,
	};
	const nextRecipient: Player = {
		...recipient,
		credits: recipient.credits - offer.creditsFromRecipient + offer.creditsFromProposer,
		hasEscapeThrusters: offer.thrustersFromProposer
			? true
			: offer.thrustersFromRecipient
				? false
				: recipient.hasEscapeThrusters,
	};
	const ownership: GameState["ownership"] = { ...state.ownership };
	for (const idx of offer.spacesFromProposer) {
		const o = ownership[idx];
		if (o) ownership[idx] = { ...o, ownerId: recipient.id };
	}
	for (const idx of offer.spacesFromRecipient) {
		const o = ownership[idx];
		if (o) ownership[idx] = { ...o, ownerId: proposer.id };
	}
	return {
		...state,
		players: state.players.map((p) =>
			p.id === proposer.id ? nextProposer : p.id === recipient.id ? nextRecipient : p,
		),
		ownership,
		pendingTrade: null,
	};
}

/** Decline: only clears the pending offer; nothing else changes. */
export function declineTrade(state: GameState): GameState {
	if (!state.pendingTrade) return state;
	return { ...state, pendingTrade: null };
}
