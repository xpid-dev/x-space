import { type CardEffect, cardsForDeck, getCard } from "./cardCatalog";
import { shuffleWithRng } from "./rng";
import type {
	CardDeck,
	CardId,
	DeckState,
	GameState,
	Ownership,
	PendingCard,
	Player,
} from "./types";

export type { CardDefinition, CardEffect, CardIcon } from "./cardCatalog";
export {
	CARD_BY_ID,
	CARD_DECKS,
	CARD_DEFINITIONS,
	cardsForDeck,
	DECK_LABELS,
	getCard,
} from "./cardCatalog";

export function createDeck(deck: CardDeck, rng: () => number = Math.random): DeckState {
	const ids = cardsForDeck(deck).map((card) => card.id);
	return { drawPile: shuffleWithRng(ids, rng), discardPile: [] };
}

export function createDecks(rng: () => number = Math.random): Record<CardDeck, DeckState> {
	return {
		"cosmic-anomaly": createDeck("cosmic-anomaly", rng),
		"subspace-transmission": createDeck("subspace-transmission", rng),
	};
}

export interface DrawnCard {
	cardId: CardId;
	deckState: DeckState;
}

/** Draws the top card, reshuffling the discard pile once the draw pile empties. */
export function drawCard(deckState: DeckState, rng: () => number = Math.random): DrawnCard | null {
	let drawPile = deckState.drawPile;
	let discardPile = deckState.discardPile;
	if (drawPile.length === 0) {
		if (discardPile.length === 0) {
			return null;
		}
		drawPile = shuffleWithRng(discardPile, rng);
		discardPile = [];
	}
	const cardId = drawPile[drawPile.length - 1];
	if (cardId === undefined) {
		return null;
	}
	return {
		cardId,
		deckState: { drawPile: drawPile.slice(0, -1), discardPile },
	};
}

export function addCardToDiscard(deckState: DeckState, cardId: CardId): DeckState {
	return {
		drawPile: deckState.drawPile,
		discardPile: [...deckState.discardPile, cardId],
	};
}

/** Begins a card draw for a landed card space, entering the `card-draw` phase. */
export function beginCardDraw(
	state: GameState,
	playerId: number,
	deck: CardDeck,
	rng: () => number = Math.random,
): GameState {
	const drawn = drawCard(state.decks[deck], rng);
	if (!drawn) {
		return { ...state, phase: "awaiting-end-turn", pendingPrompt: null, debt: null };
	}
	const pending: PendingCard = { cardId: drawn.cardId, playerId, deck };
	return {
		...state,
		decks: { ...state.decks, [deck]: drawn.deckState },
		phase: "card-draw",
		pendingCard: pending,
		lastCard: pending,
		pendingPrompt: null,
		debt: null,
		lastEvent: null,
	};
}

export function cardFeeAmount(
	effect: CardEffect,
	ownership: readonly (Ownership | null)[],
	playerId: number,
): number {
	if (effect.kind === "fee") {
		return effect.amount;
	}
	if (effect.kind === "per-level-fee") {
		return ownership.reduce((total, entry) => {
			if (!entry || entry.ownerId !== playerId) return total;
			return total + entry.level * effect.perLevel;
		}, 0);
	}
	return 0;
}

export function takeHeldThruster(
	player: Player,
	decks: Record<CardDeck, DeckState>,
): { player: Player; decks: Record<CardDeck, DeckState> } | null {
	const cardId = player.heldThrusters[0];
	if (!cardId) {
		return null;
	}
	const deck = getCard(cardId)?.deck ?? "subspace-transmission";
	return {
		player: { ...player, heldThrusters: player.heldThrusters.slice(1) },
		decks: { ...decks, [deck]: addCardToDiscard(decks[deck], cardId) },
	};
}

export function releaseHeldThrusters(
	player: Player,
	decks: Record<CardDeck, DeckState>,
): { player: Player; decks: Record<CardDeck, DeckState> } {
	if (player.heldThrusters.length === 0) {
		return { player, decks };
	}
	let nextDecks = decks;
	for (const cardId of player.heldThrusters) {
		const deck = getCard(cardId)?.deck ?? "subspace-transmission";
		nextDecks = { ...nextDecks, [deck]: addCardToDiscard(nextDecks[deck], cardId) };
	}
	return { player: { ...player, heldThrusters: [] }, decks: nextDecks };
}
