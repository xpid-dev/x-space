import { getSpace } from "./board";
import { getCard } from "./cards";
import type { GameState, PendingTrade, Player, TradeOffer, TradeResumePhase } from "./types";

export type TradeError =
	| "self-trade"
	| "invalid-player"
	| "invalid-bankrupt"
	| "negative-amount"
	| "insufficient-credits"
	| "invalid-space"
	| "not-owned"
	| "upgraded-space"
	| "duplicate-space"
	| "invalid-thruster"
	| "duplicate-thruster"
	| "empty-offer";

export function emptyTradeOffer(): TradeOffer {
	return {
		creditsFromProposer: 0,
		creditsFromRecipient: 0,
		spacesFromProposer: [],
		spacesFromRecipient: [],
		thrusterIdsFromProposer: [],
		thrusterIdsFromRecipient: [],
	};
}

function isNonNegInt(value: number): boolean {
	return Number.isInteger(value) && value >= 0;
}

function isOwnableIndex(index: number): boolean {
	const kind = getSpace(index).kind;
	return kind === "property" || kind === "galaxy";
}

function duplicate(values: readonly (string | number)[]): boolean {
	return new Set(values).size !== values.length;
}

/** Canonical trade validator shared by UI, proposal, acceptance, and saves. */
export function tradeOfferError(
	state: Pick<GameState, "players" | "ownership">,
	proposerId: number,
	recipientId: number,
	offer: TradeOffer,
): TradeError | null {
	if (proposerId === recipientId) return "self-trade";
	const proposer = state.players.find((player) => player.id === proposerId);
	const recipient = state.players.find((player) => player.id === recipientId);
	if (!proposer || !recipient) return "invalid-player";
	if (!proposer.active || proposer.bankrupt || !recipient.active || recipient.bankrupt) {
		return "invalid-bankrupt";
	}
	const credits = [offer.creditsFromProposer, offer.creditsFromRecipient];
	if (!credits.every(isNonNegInt)) return "negative-amount";
	if (offer.creditsFromProposer > proposer.credits) return "insufficient-credits";
	if (offer.creditsFromRecipient > recipient.credits) return "insufficient-credits";

	const allSpaces = [...offer.spacesFromProposer, ...offer.spacesFromRecipient];
	if (!allSpaces.every((index) => Number.isInteger(index) && index >= 0)) return "invalid-space";
	if (duplicate(allSpaces)) return "duplicate-space";
	const checkSpaces = (indexes: readonly number[], ownerId: number): TradeError | null => {
		for (const index of indexes) {
			if (!isOwnableIndex(index)) return "invalid-space";
			const entry = state.ownership[index];
			if (!entry || entry.ownerId !== ownerId) return "not-owned";
			if (entry.level > 0) return "upgraded-space";
		}
		return null;
	};
	const proposerSpaceError = checkSpaces(offer.spacesFromProposer, proposerId);
	if (proposerSpaceError) return proposerSpaceError;
	const recipientSpaceError = checkSpaces(offer.spacesFromRecipient, recipientId);
	if (recipientSpaceError) return recipientSpaceError;

	const allThrusters = [...offer.thrusterIdsFromProposer, ...offer.thrusterIdsFromRecipient];
	if (duplicate(allThrusters)) return "duplicate-thruster";
	const checkThrusters = (ids: readonly string[], holder: Player): TradeError | null => {
		for (const id of ids) {
			const card = getCard(id);
			if (card?.effect.kind !== "thruster") return "invalid-thruster";
			if (!holder.heldThrusters.includes(id)) return "invalid-thruster";
		}
		return null;
	};
	const proposerThrusterError = checkThrusters(offer.thrusterIdsFromProposer, proposer);
	if (proposerThrusterError) return proposerThrusterError;
	const recipientThrusterError = checkThrusters(offer.thrusterIdsFromRecipient, recipient);
	if (recipientThrusterError) return recipientThrusterError;

	const empty =
		credits.every((value) => value === 0) && allSpaces.length === 0 && allThrusters.length === 0;
	return empty ? "empty-offer" : null;
}

export function validateTradeOffer(
	state: Pick<GameState, "players" | "ownership">,
	proposerId: number,
	recipientId: number,
	offer: TradeOffer,
): boolean {
	return tradeOfferError(state, proposerId, recipientId, offer) === null;
}

function normalizeOffer(offer: TradeOffer): TradeOffer {
	return {
		creditsFromProposer: offer.creditsFromProposer,
		creditsFromRecipient: offer.creditsFromRecipient,
		spacesFromProposer: [...offer.spacesFromProposer],
		spacesFromRecipient: [...offer.spacesFromRecipient],
		thrusterIdsFromProposer: [...offer.thrusterIdsFromProposer],
		thrusterIdsFromRecipient: [...offer.thrusterIdsFromRecipient],
	};
}

/** Opens a trade review for any solvent recipient (human dialog or AI decision). */
export function proposeTrade(
	state: GameState,
	proposerId: number,
	recipientId: number,
	offer: TradeOffer,
): GameState {
	if (state.phase !== "awaiting-roll" && state.phase !== "awaiting-end-turn") return state;
	if (proposerId !== state.currentPlayerIndex) return state;
	if (state.pendingAuction || state.pendingTrade) return state;
	if (!validateTradeOffer(state, proposerId, recipientId, offer)) return state;
	const resumePhase: TradeResumePhase = state.phase;
	const pendingTrade: PendingTrade = {
		proposerId,
		recipientId,
		offer: normalizeOffer(offer),
		resumePhase,
	};
	return {
		...state,
		phase: "trade-review",
		pendingPrompt: null,
		pendingTrade,
		lastEvent: null,
	};
}

function applyAcceptedTrade(state: GameState, pending: PendingTrade): GameState {
	const { proposerId, recipientId, offer } = pending;
	const proposerGives = new Set(offer.spacesFromProposer);
	const recipientGives = new Set(offer.spacesFromRecipient);
	const ownership = state.ownership.map((entry, index) => {
		if (!entry) return entry;
		if (proposerGives.has(index)) return { ...entry, ownerId: recipientId };
		if (recipientGives.has(index)) return { ...entry, ownerId: proposerId };
		return entry;
	});
	const proposerOutThrusters = new Set(offer.thrusterIdsFromProposer);
	const recipientOutThrusters = new Set(offer.thrusterIdsFromRecipient);
	const players = state.players.map((player) => {
		if (player.id === proposerId) {
			return {
				...player,
				credits: player.credits - offer.creditsFromProposer + offer.creditsFromRecipient,
				heldThrusters: [
					...player.heldThrusters.filter((id) => !proposerOutThrusters.has(id)),
					...offer.thrusterIdsFromRecipient,
				],
			};
		}
		if (player.id === recipientId) {
			return {
				...player,
				credits: player.credits - offer.creditsFromRecipient + offer.creditsFromProposer,
				heldThrusters: [
					...player.heldThrusters.filter((id) => !recipientOutThrusters.has(id)),
					...offer.thrusterIdsFromProposer,
				],
			};
		}
		return player;
	});
	return {
		...state,
		players,
		ownership,
		phase: pending.resumePhase,
		pendingTrade: null,
		pendingPrompt: null,
		lastEvent: {
			type: "trade",
			proposerId,
			recipientId,
			creditsProposer: offer.creditsFromProposer,
			creditsRecipient: offer.creditsFromRecipient,
			spacesProposer: [...offer.spacesFromProposer],
			spacesRecipient: [...offer.spacesFromRecipient],
			thrustersProposer: [...offer.thrusterIdsFromProposer],
			thrustersRecipient: [...offer.thrusterIdsFromRecipient],
		},
	};
}

/** Resolves the pending trade atomically after revalidating the offer. */
export function respondTrade(state: GameState, accept: boolean): GameState {
	if (state.phase !== "trade-review" || !state.pendingTrade) return state;
	const pending = state.pendingTrade;
	if (!accept) {
		return {
			...state,
			phase: pending.resumePhase,
			pendingTrade: null,
			pendingPrompt: null,
			lastEvent: {
				type: "trade-declined",
				proposerId: pending.proposerId,
				recipientId: pending.recipientId,
			},
		};
	}
	if (!validateTradeOffer(state, pending.proposerId, pending.recipientId, pending.offer)) {
		return state;
	}
	return applyAcceptedTrade(state, pending);
}
