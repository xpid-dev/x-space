import { AI_PROFILES } from "./ai";
import { getSpace } from "./board";
import { getCardDefinition } from "./cards";
import { galaxyCount, pairIndices } from "./economy";
import { appendLog, playerById, withPlayer } from "./helpers";
import type { GameState, PlayerId, TradeOffer } from "./types";

/** Fixed trade value of one kept Escape Thrusters card. */
export const THRUSTER_TRADE_VALUE = 50;
/** Bonus when a trade completes a color pair for the recipient. */
export const TRADE_PAIR_BONUS = 150;
/** Bonus when a trade gives away a pair-completing asset (giver-side penalty). */
export const TRADE_PAIR_LOSS_PENALTY = 100;
/** Per-Galaxy-already-owned synergy bonus for receiving a Galaxy. */
export const TRADE_GALAXY_SYNERGY = 40;

function isKeepCard(id: string): boolean {
	try {
		return getCardDefinition(id).effect.kind === "keep";
	} catch {
		return false;
	}
}

export function thrusterCount(state: GameState, playerId: PlayerId): number {
	return (state.heldCards[playerId] ?? []).filter(isKeepCard).length;
}

/** Validate an offer against state without mutating anything. Throws on any violation. */
export function validateTradeOffer(state: GameState, offer: TradeOffer): void {
	if (state.winnerId !== null) throw new Error("Game is over");
	if (offer.proposerId !== state.currentPlayerIndex)
		throw new Error("Only the current player can propose a trade");
	const proposer = playerById(state, offer.proposerId);
	const recipient = playerById(state, offer.recipientId);
	if (offer.proposerId === offer.recipientId) throw new Error("Cannot trade with yourself");
	if (proposer.bankrupt || recipient.bankrupt) throw new Error("Bankrupt players cannot trade");
	const empty =
		offer.proposerCredits === 0 &&
		offer.recipientCredits === 0 &&
		offer.proposerIndices.length === 0 &&
		offer.recipientIndices.length === 0 &&
		offer.proposerThrusters === 0 &&
		offer.recipientThrusters === 0;
	if (empty) throw new Error("Trade offer is empty");
	for (const credits of [offer.proposerCredits, offer.recipientCredits]) {
		if (!Number.isInteger(credits) || credits < 0)
			throw new Error("Trade credits must be a whole number ≥ 0");
	}
	if (offer.proposerCredits > proposer.credits)
		throw new Error("Proposer cannot afford that many credits");
	if (offer.recipientCredits > recipient.credits)
		throw new Error("Recipient cannot afford that many credits");
	for (const [indices, giverId, label] of [
		[offer.proposerIndices, proposer.id, "proposer"],
		[offer.recipientIndices, recipient.id, "recipient"],
	] as const) {
		if (new Set(indices).size !== indices.length)
			throw new Error(`Duplicate ${label} property in trade`);
		for (const index of indices) {
			if (!Number.isInteger(index) || index < 0 || index > 27)
				throw new Error(`Invalid ${label} property index`);
			const space = getSpace(index);
			if (space.kind !== "property" && space.kind !== "galaxy")
				throw new Error(`${space.name} is not tradable`);
			const ownership = state.ownership[index];
			if (!ownership || ownership.ownerId !== giverId)
				throw new Error(`${space.name} is not owned by the ${label}`);
			if (ownership.mortgaged) throw new Error(`${space.name} is mortgaged and cannot be traded`);
			if (ownership.outposts > 0 || ownership.starbase)
				throw new Error(`${space.name} is upgraded and cannot be traded`);
		}
	}
	if (!Number.isInteger(offer.proposerThrusters) || offer.proposerThrusters < 0)
		throw new Error("Invalid proposer thruster count");
	if (!Number.isInteger(offer.recipientThrusters) || offer.recipientThrusters < 0)
		throw new Error("Invalid recipient thruster count");
	if (offer.proposerThrusters > thrusterCount(state, proposer.id))
		throw new Error("Proposer does not hold that many Escape Thrusters");
	if (offer.recipientThrusters > thrusterCount(state, recipient.id))
		throw new Error("Recipient does not hold that many Escape Thrusters");
}

/** Value of an index to `receiverId` (price plus pair/Galaxy synergy), from the receiver's perspective. */
function assetValueTo(state: GameState, index: number, receiverId: PlayerId): number {
	const space = getSpace(index);
	if (space.kind === "galaxy")
		return space.price + TRADE_GALAXY_SYNERGY * galaxyCount(state, receiverId);
	if (space.kind === "property") {
		let value = space.price;
		const mate = pairIndices(space).find((idx) => idx !== index);
		const mateOwned =
			mate !== undefined &&
			state.ownership[mate]?.ownerId === receiverId &&
			!state.ownership[mate]?.mortgaged;
		if (mateOwned) value += TRADE_PAIR_BONUS;
		return value;
	}
	return 0;
}

/** Value `giverId` gives up: assets are valued to the receiver, plus a penalty for breaking a pair. */
function assetValueGiven(
	state: GameState,
	index: number,
	giverId: PlayerId,
	receiverId: PlayerId,
): number {
	let value = assetValueTo(state, index, receiverId);
	const space = getSpace(index);
	if (space.kind === "property") {
		const mate = pairIndices(space).find((idx) => idx !== index);
		if (
			mate !== undefined &&
			state.ownership[mate]?.ownerId === giverId &&
			!state.ownership[mate]?.mortgaged
		) {
			value += TRADE_PAIR_LOSS_PENALTY;
		}
	}
	return value;
}

function offerValue(state: GameState, offer: TradeOffer, receiverId: PlayerId): number {
	const indices = receiverId === offer.proposerId ? offer.recipientIndices : offer.proposerIndices;
	const credits = receiverId === offer.proposerId ? offer.recipientCredits : offer.proposerCredits;
	const thrusters =
		receiverId === offer.proposerId ? offer.recipientThrusters : offer.proposerThrusters;
	return (
		credits +
		thrusters * THRUSTER_TRADE_VALUE +
		indices.reduce((sum, index) => sum + assetValueTo(state, index, receiverId), 0)
	);
}

function givenValue(
	state: GameState,
	offer: TradeOffer,
	giverId: PlayerId,
	receiverId: PlayerId,
): number {
	const indices = giverId === offer.proposerId ? offer.proposerIndices : offer.recipientIndices;
	const credits = giverId === offer.proposerId ? offer.proposerCredits : offer.recipientCredits;
	const thrusters =
		giverId === offer.proposerId ? offer.proposerThrusters : offer.recipientThrusters;
	return (
		credits +
		thrusters * THRUSTER_TRADE_VALUE +
		indices.reduce((sum, index) => sum + assetValueGiven(state, index, giverId, receiverId), 0)
	);
}

/**
 * Deterministic AI valuation. Never throws: invalid offers are rejected.
 * Accepts iff what the AI receives minus what it gives is at least
 * `-profile.tradeTolerance` (conservative 0 = fair-or-better only).
 */
export function evaluateAiTrade(state: GameState, offer: TradeOffer): boolean {
	try {
		validateTradeOffer(state, offer);
	} catch {
		return false;
	}
	const recipient = state.players[offer.recipientId];
	const profile = AI_PROFILES[recipient?.aiProfile ?? "conservative"];
	const received = offerValue(state, offer, offer.recipientId);
	const given = givenValue(state, offer, offer.recipientId, offer.proposerId);
	return received - given >= -profile.tradeTolerance;
}

function moveThrusters(
	state: GameState,
	fromId: PlayerId,
	toId: PlayerId,
	count: number,
): GameState {
	if (count === 0) return state;
	const held = state.heldCards[fromId] ?? [];
	const moving: string[] = [];
	const remaining: string[] = [];
	for (const id of held) {
		if (moving.length < count && isKeepCard(id)) moving.push(id);
		else remaining.push(id);
	}
	return {
		...state,
		heldCards: {
			...state.heldCards,
			[fromId]: remaining,
			[toId]: [...(state.heldCards[toId] ?? []), ...moving],
		},
	};
}

function describeOffer(state: GameState, offer: TradeOffer): string {
	const proposer = playerById(state, offer.proposerId);
	const recipient = playerById(state, offer.recipientId);
	const parts: string[] = [];
	if (offer.proposerCredits) parts.push(`${proposer.name} gives ${offer.proposerCredits} CR`);
	if (offer.recipientCredits) parts.push(`${recipient.name} gives ${offer.recipientCredits} CR`);
	for (const index of offer.proposerIndices)
		parts.push(`${proposer.name} gives ${getSpace(index).name}`);
	for (const index of offer.recipientIndices)
		parts.push(`${recipient.name} gives ${getSpace(index).name}`);
	if (offer.proposerThrusters)
		parts.push(`${proposer.name} gives ${offer.proposerThrusters} Escape Thrusters`);
	if (offer.recipientThrusters)
		parts.push(`${recipient.name} gives ${offer.recipientThrusters} Escape Thrusters`);
	return parts.join("; ");
}

/** Apply a validated offer atomically: credits, ownership, and thruster cards. */
export function applyTrade(state: GameState, offer: TradeOffer): GameState {
	validateTradeOffer(state, offer);
	const proposer = playerById(state, offer.proposerId);
	const recipient = playerById(state, offer.recipientId);
	let next = withPlayer(state, {
		...proposer,
		credits: proposer.credits - offer.proposerCredits + offer.recipientCredits,
	});
	next = withPlayer(next, {
		...recipient,
		credits: recipient.credits - offer.recipientCredits + offer.proposerCredits,
	});
	const ownership = { ...next.ownership };
	for (const index of offer.proposerIndices) {
		const o = ownership[index];
		if (o) ownership[index] = { ...o, ownerId: offer.recipientId };
	}
	for (const index of offer.recipientIndices) {
		const o = ownership[index];
		if (o) ownership[index] = { ...o, ownerId: offer.proposerId };
	}
	next = { ...next, ownership };
	next = moveThrusters(next, offer.proposerId, offer.recipientId, offer.proposerThrusters);
	next = moveThrusters(next, offer.recipientId, offer.proposerId, offer.recipientThrusters);
	return appendLog(
		next,
		offer.proposerId,
		"trade",
		`Trade accepted: ${describeOffer(next, offer)}`,
	);
}

/**
 * Propose a trade. AI recipients are evaluated synchronously (accept applies
 * atomically, decline just logs). Human recipients get a `pendingTrade`.
 */
export function proposeTrade(state: GameState, offer: TradeOffer): GameState {
	if (state.pendingAction) throw new Error("Resolve the pending action first");
	if (state.pendingTrade) throw new Error("A trade is already awaiting a decision");
	validateTradeOffer(state, offer);
	const recipient = playerById(state, offer.recipientId);
	if (recipient.controller === "ai") {
		if (evaluateAiTrade(state, offer)) {
			return applyTrade(state, offer);
		}
		return appendLog(
			state,
			offer.proposerId,
			"trade",
			`${recipient.name} declined the trade: ${describeOffer(state, offer)}`,
		);
	}
	return appendLog(
		{ ...state, pendingTrade: offer },
		offer.proposerId,
		"trade",
		`Trade proposed to ${recipient.name}: ${describeOffer(state, offer)}`,
	);
}

export function acceptTrade(state: GameState): GameState {
	const offer = state.pendingTrade;
	if (!offer) throw new Error("No trade awaiting a decision");
	const applied = applyTrade(state, offer);
	return { ...applied, pendingTrade: null };
}

export function declineTrade(state: GameState): GameState {
	const offer = state.pendingTrade;
	if (!offer) throw new Error("No trade awaiting a decision");
	const recipient = playerById(state, offer.recipientId);
	return appendLog(
		{ ...state, pendingTrade: null },
		offer.proposerId,
		"trade",
		`${recipient.name} declined the trade: ${describeOffer(state, offer)}`,
	);
}
