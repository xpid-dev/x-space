import { getSpace } from "$lib/engine/board";
import { COSMIC_CARDS, SUBSPACE_CARDS } from "$lib/engine/cards";
import { PLAYER_COLORS, SHIP_ICONS } from "$lib/engine/players";
import type { DeckId, GameState, LogKind, Ownership, Player, PlayerId } from "$lib/engine/types";
import { validatePending, validatePendingTrade } from "./pending-validation";
import { isFiniteNumber, isInt, isRecord } from "./validation-helpers";

/* Pure structural + cross-field validation of an untrusted save. Returns a usable GameState or null; never throws for malformed input (callers additionally route through validateSafely). Deck conservation (draw + discard + held + in-flight pending card === canonical set, no duplicates) is enforced so a resumed deck can never resurrect or lose cards. */

const LOG_KINDS: readonly LogKind[] = [
	"move",
	"buy",
	"pass",
	"rent",
	"upgrade",
	"liquidate",
	"bankruptcy",
	"system",
	"card",
	"takeover",
	"auction",
	"trade",
];

const CANONICAL_IDS: Record<DeckId, ReadonlySet<string>> = {
	"cosmic-anomaly": new Set(COSMIC_CARDS.map((c) => c.id)),
	subspace: new Set(SUBSPACE_CARDS.map((c) => c.id)),
};

function validatePlayer(value: unknown, expectedId: PlayerId): Player | null {
	if (!isRecord(value)) return null;
	if (value.id !== expectedId) return null;
	if (typeof value.name !== "string" || value.name.trim() === "") return null;
	if (typeof value.color !== "string" || !PLAYER_COLORS.includes(value.color)) return null;
	if (typeof value.icon !== "string" || !SHIP_ICONS.includes(value.icon as never)) return null;
	if (!isInt(value.position) || value.position < 0 || value.position > 27) return null;
	if (!isFiniteNumber(value.credits) || value.credits < 0) return null;
	if (typeof value.inBlackHole !== "boolean") return null;
	if (!isInt(value.blackHoleTurns) || value.blackHoleTurns < 0) return null;
	if (typeof value.bankrupt !== "boolean") return null;
	// v2 seat metadata: AI seats need a known profile, human seats none.
	if (value.controller === "ai") {
		if (value.aiProfile !== "conservative" && value.aiProfile !== "aggressive") return null;
	} else if (value.controller === "human") {
		if (value.aiProfile !== null) return null;
	} else {
		return null;
	}
	return {
		id: expectedId,
		name: value.name,
		color: value.color,
		icon: value.icon as Player["icon"],
		controller: value.controller,
		aiProfile: value.aiProfile,
		position: value.position,
		credits: value.credits,
		inBlackHole: value.inBlackHole,
		blackHoleTurns: value.blackHoleTurns,
		bankrupt: value.bankrupt,
	};
}

/**
 * Pure structural + cross-field validation. Returns a usable GameState or
 * null. Deck conservation (draw + discard + held + in-flight pending card
 * === canonical set, no duplicates) is enforced so a resumed deck can never
 * resurrect or lose cards.
 */
export function validateSavedState(value: unknown): GameState | null {
	if (!isRecord(value)) return null;
	if (!Array.isArray(value.players) || value.players.length < 2 || value.players.length > 4)
		return null;
	const players: Player[] = [];
	const names = new Set<string>();
	const colors = new Set<string>();
	const icons = new Set<string>();
	for (let i = 0; i < value.players.length; i++) {
		const player = validatePlayer(value.players[i], i as PlayerId);
		if (!player) return null;
		const key = player.name.trim().toLowerCase();
		if (names.has(key) || colors.has(player.color) || icons.has(player.icon)) return null;
		names.add(key);
		colors.add(player.color);
		icons.add(player.icon);
		players.push(player);
	}
	if (
		!isInt(value.currentPlayerIndex) ||
		value.currentPlayerIndex < 0 ||
		value.currentPlayerIndex >= players.length
	) {
		return null;
	}
	if (
		value.lastRoll !== null &&
		(!Array.isArray(value.lastRoll) ||
			value.lastRoll.length !== 2 ||
			!value.lastRoll.every((d) => isInt(d) && d >= 1 && d <= 6))
	) {
		return null;
	}
	if (typeof value.hasRolled !== "boolean") return null;
	if (!isRecord(value.modifiers)) return null;
	if (
		typeof value.modifiers.quickStart !== "boolean" ||
		typeof value.modifiers.turnLimit !== "boolean" ||
		typeof value.modifiers.hostileTakeover !== "boolean"
	) {
		return null;
	}
	if (!isInt(value.round) || value.round < 1) return null;
	if (!isInt(value.logSeq) || value.logSeq < 0) return null;
	if (!Array.isArray(value.log)) return null;
	let previousSeq = 0;
	for (const entry of value.log) {
		if (!isRecord(entry)) return null;
		if (!isInt(entry.seq) || entry.seq <= previousSeq) return null;
		previousSeq = entry.seq;
		if (
			entry.playerId !== null &&
			(!isInt(entry.playerId) || entry.playerId < 0 || entry.playerId >= players.length)
		) {
			return null;
		}
		if (typeof entry.kind !== "string" || !LOG_KINDS.includes(entry.kind as LogKind)) return null;
		if (typeof entry.message !== "string") return null;
	}
	if (value.log.length > 0 && previousSeq !== value.logSeq) return null;
	if (value.log.length === 0 && value.logSeq !== 0) return null;
	if (!isRecord(value.decks)) return null;
	const decks = {} as GameState["decks"];
	for (const deckId of ["cosmic-anomaly", "subspace"] as const) {
		const deck = value.decks[deckId];
		if (!isRecord(deck) || !Array.isArray(deck.drawPile) || !Array.isArray(deck.discardPile))
			return null;
		if (!deck.drawPile.every((id) => typeof id === "string" && CANONICAL_IDS[deckId].has(id)))
			return null;
		if (!deck.discardPile.every((id) => typeof id === "string" && CANONICAL_IDS[deckId].has(id)))
			return null;
		decks[deckId] = {
			drawPile: deck.drawPile as string[],
			discardPile: deck.discardPile as string[],
		};
	}
	if (!isRecord(value.heldCards)) return null;
	const heldCards: GameState["heldCards"] = {};
	for (const [key, held] of Object.entries(value.heldCards)) {
		const playerId = Number(key);
		if (
			!Number.isInteger(playerId) ||
			playerId < 0 ||
			playerId >= players.length ||
			String(playerId) !== key
		)
			return null;
		if (!Array.isArray(held) || !held.every((id) => typeof id === "string")) return null;
		heldCards[playerId as PlayerId] = held;
	}
	// Deck conservation, accounting for the one in-flight pending card.
	const pendingRaw = value.pendingAction;
	const pendingCard =
		isRecord(pendingRaw) && pendingRaw.type === "card" && typeof pendingRaw.cardId === "string"
			? { deck: pendingRaw.deck, cardId: pendingRaw.cardId }
			: null;
	for (const deckId of ["cosmic-anomaly", "subspace"] as const) {
		const seen = new Set<string>();
		const piles: string[][] = [decks[deckId].drawPile, decks[deckId].discardPile];
		for (const id of Object.values(heldCards).flat()) {
			if (CANONICAL_IDS[deckId].has(id)) piles.push([id]);
		}
		if (pendingCard?.deck === deckId) piles.push([pendingCard.cardId]);
		for (const pile of piles) {
			for (const id of pile) {
				if (seen.has(id)) return null;
				seen.add(id);
			}
		}
		if (seen.size !== CANONICAL_IDS[deckId].size) return null;
	}
	if (!isRecord(value.ownership)) return null;
	const ownership: GameState["ownership"] = {};
	for (const [key, raw] of Object.entries(value.ownership)) {
		const index = Number(key);
		if (!Number.isInteger(index) || index < 0 || index > 27 || String(index) !== key) return null;
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") return null;
		if (!isRecord(raw)) return null;
		if (!isInt(raw.ownerId) || raw.ownerId < 0 || raw.ownerId >= players.length) return null;
		if (!isInt(raw.outposts) || raw.outposts < 0 || raw.outposts > 3) return null;
		if (typeof raw.starbase !== "boolean" || typeof raw.mortgaged !== "boolean") return null;
		if (raw.starbase && raw.outposts !== 3) return null;
		if (raw.mortgaged && (raw.outposts !== 0 || raw.starbase)) return null;
		if (space.kind === "galaxy" && (raw.outposts !== 0 || raw.starbase)) return null;
		ownership[index] = {
			ownerId: raw.ownerId as PlayerId,
			outposts: raw.outposts as Ownership["outposts"],
			starbase: raw.starbase,
			mortgaged: raw.mortgaged,
		};
	}
	if (
		value.winnerId !== null &&
		(!isInt(value.winnerId) || value.winnerId < 0 || value.winnerId >= players.length)
	) {
		return null;
	}
	const draft: GameState = {
		players,
		currentPlayerIndex: value.currentPlayerIndex,
		lastRoll: value.lastRoll as GameState["lastRoll"],
		hasRolled: value.hasRolled,
		decks,
		modifiers: {
			quickStart: value.modifiers.quickStart,
			turnLimit: value.modifiers.turnLimit,
			hostileTakeover: value.modifiers.hostileTakeover,
		},
		round: value.round,
		heldCards,
		ownership,
		pendingAction: null,
		pendingTrade: null,
		winnerId: value.winnerId as GameState["winnerId"],
		log: value.log as GameState["log"],
		logSeq: value.logSeq,
	};
	if (pendingRaw !== null) {
		const pending = validatePending(pendingRaw, draft);
		if (!pending) return null;
		draft.pendingAction = pending;
	}
	if (value.pendingTrade !== null && value.pendingTrade !== undefined) {
		const trade = validatePendingTrade(value.pendingTrade, draft);
		if (!trade) return null;
		draft.pendingTrade = trade;
	}
	return draft;
}
