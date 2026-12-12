import { describe, expect, it } from "vitest";
import {
	addToDiscard,
	COSMIC_ANOMALY_CARDS,
	createDeckState,
	drawFromDeck,
	ESCAPE_THRUSTERS_ID,
	getCard,
	getDeckCards,
	removeFromDiscard,
	SUBSPACE_TRANSMISSION_CARDS,
	shuffleArray,
} from "./cards";
import type { CardDeck } from "./types";

function seeded(seed = 1_234_567): () => number {
	let value = seed >>> 0;
	return () => {
		value = (value * 1_664_525 + 1_013_904_223) >>> 0;
		return value / 4_294_967_296;
	};
}

function drawEvery(deckId: CardDeck): string[] {
	let deck = createDeckState(deckId);
	const random = seeded(deckId === "cosmic-anomaly" ? 11 : 29);
	const drawn: string[] = [];
	for (let index = 0; index < getDeckCards(deckId).length; index += 1) {
		const result = drawFromDeck(deck, deckId, random);
		if (!result) throw new Error(`Deck ${deckId} exhausted after ${index} draws.`);
		drawn.push(result.card.id);
		deck = result.deck;
	}
	return drawn;
}

describe("card definitions", () => {
	it.each<CardDeck>(["cosmic-anomaly", "subspace-transmission"])(
		"%s contains 12–16 uniquely identified cards",
		(deckId) => {
			const cards = getDeckCards(deckId);
			expect(cards.length).toBeGreaterThanOrEqual(12);
			expect(cards.length).toBeLessThanOrEqual(16);
			expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
			for (const card of cards) {
				expect(card.deck).toBe(deckId);
				expect(card.title.length).toBeGreaterThan(0);
				expect(card.description.length).toBeGreaterThan(0);
				expect(getCard(card.id)).toEqual(card);
			}
		},
	);

	it("places the keepable Escape Thrusters in the Subspace deck", () => {
		expect(COSMIC_ANOMALY_CARDS).toHaveLength(14);
		expect(SUBSPACE_TRANSMISSION_CARDS).toHaveLength(14);
		expect(SUBSPACE_TRANSMISSION_CARDS.some((card) => card.id === ESCAPE_THRUSTERS_ID)).toBe(true);
		expect(COSMIC_ANOMALY_CARDS.some((card) => card.id === ESCAPE_THRUSTERS_ID)).toBe(false);
		expect(getCard(ESCAPE_THRUSTERS_ID).effect.kind).toBe("keep-escape");
	});

	it("includes every effect family across the two decks", () => {
		const kinds = new Set(
			[...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].map((card) => card.effect.kind),
		);
		expect(kinds).toEqual(
			new Set([
				"credit",
				"credit-per-upgrade",
				"credit-per-property",
				"credit-per-galaxy",
				"move-to",
				"move-steps",
				"trap",
				"keep-escape",
			]),
		);
	});
});

describe("deck cycling", () => {
	it("starts in definition order and shuffles the first time a card is drawn", () => {
		const deck = createDeckState("cosmic-anomaly");
		expect(deck.shuffled).toBe(false);
		expect(deck.drawPile).toEqual(COSMIC_ANOMALY_CARDS.map((card) => card.id));
		expect(deck.discardPile).toEqual([]);

		const result = drawFromDeck(deck, "cosmic-anomaly", seeded());
		expect(result).not.toBeNull();
		expect(result?.deck.shuffled).toBe(true);
		expect(result?.deck.drawPile).toHaveLength(COSMIC_ANOMALY_CARDS.length - 1);
		expect(result?.deck.discardPile).toEqual([result?.card.id]);
	});

	it.each<CardDeck>(["cosmic-anomaly", "subspace-transmission"])(
		"draws every %s card once before cycling",
		(deckId) => {
			const cards = getDeckCards(deckId);
			const drawn = drawEvery(deckId);
			expect(drawn).toHaveLength(cards.length);
			expect(new Set(drawn).size).toBe(cards.length);
			expect(new Set(drawn)).toEqual(new Set(cards.map((card) => card.id)));
		},
	);

	it("reshuffles the discard pile after the draw pile is exhausted", () => {
		let deck = createDeckState("subspace-transmission");
		const random = seeded(99);
		for (let index = 0; index < SUBSPACE_TRANSMISSION_CARDS.length; index += 1) {
			const result = drawFromDeck(deck, "subspace-transmission", random);
			if (!result) throw new Error("Unexpected exhausted deck.");
			deck = result.deck;
		}

		expect(deck.drawPile).toHaveLength(0);
		expect(deck.discardPile).toHaveLength(SUBSPACE_TRANSMISSION_CARDS.length);

		const next = drawFromDeck(deck, "subspace-transmission", random);
		expect(next).not.toBeNull();
		expect(next?.deck.drawPile).toHaveLength(SUBSPACE_TRANSMISSION_CARDS.length - 1);
		expect(next?.deck.discardPile).toEqual([next?.card.id]);
	});

	it("keeps retained cards out of the discard pile until returned", () => {
		const drawn = drawFromDeck(
			createDeckState("subspace-transmission"),
			"subspace-transmission",
			seeded(),
		);
		if (!drawn) throw new Error("Expected a card draw.");

		const retained = removeFromDiscard(drawn.deck, drawn.card.id);
		expect(retained.discardPile).not.toContain(drawn.card.id);

		const returned = addToDiscard(retained, drawn.card.id);
		expect(returned.discardPile).toContain(drawn.card.id);
	});
});

describe("shuffleArray", () => {
	it("returns a deterministic permutation without mutating the source", () => {
		const source = [1, 2, 3, 4, 5, 6, 7, 8];
		const first = shuffleArray(source, seeded(7));
		const second = shuffleArray(source, seeded(7));

		expect(first).toEqual(second);
		expect(first).not.toEqual(source);
		expect([...first].sort((a, b) => a - b)).toEqual(source);
		expect(source).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});
});
