/**
 * Milestone 3 — Interstellar Card Decks unit tests.
 *
 * Covers deck cycling (non-repeats → discard → reshuffle), the kept-card
 * carve-out (Escape Thrusters), and the effect application that flows through
 * the headless engine when a ship lands on a card space.
 */
import { describe, expect, it } from "vitest";
import type { CardDef } from "./cards";
import { CARD_BY_ID, cardsFor, drawCard, initDecks, shuffleDeck } from "./cards";
import { createGame, rollDiceAndMove } from "./game";
import type { GameState, Rng } from "./types";

/** Build an RNG that cycles through the given dice values (1..6). */
const rngForDice = (...dice: number[]): Rng => {
	let i = 0;
	return () => {
		const d = dice[i % dice.length];
		i++;
		return (d - 1) / 6 + 0.01;
	};
};

const makeDeck = (cardIds: string[]) => ({
	name: "cosmic-anomaly" as const,
	deck: cardIds.map((id) => structuredClone(CARD_BY_ID[id])),
	discard: [] as CardDef[],
});

const makeSubspaceDeck = (cardIds: string[]) => ({
	name: "subspace-transmission" as const,
	deck: cardIds.map((id) => structuredClone(CARD_BY_ID[id])),
	discard: [] as CardDef[],
});

/** Overwrite a fresh match's decks with a controlled one-card deck. */
const withForcedDeck = (
	state: GameState,
	deck: { name: "cosmic-anomaly" | "subspace-transmission"; deck: CardDef[]; discard: CardDef[] },
): GameState => {
	const copy = structuredClone(state);
	copy.decks[deck.name] = deck;
	// Restore the untouched deck — it was shuffled at createGame time.
	const fresh = structuredClone(createGame(copy.playerCount));
	const other = deck.name === "cosmic-anomaly" ? "subspace-transmission" : "cosmic-anomaly";
	copy.decks[other] = fresh.decks[other];
	return copy;
};

describe("deck construction", () => {
	it("builds decks with the documented card counts (12–16)", () => {
		const decks = initDecks(() => 0.5);
		expect(decks["cosmic-anomaly"].deck).toHaveLength(14);
		expect(decks["subspace-transmission"].deck).toHaveLength(14);
		expect(decks["cosmic-anomaly"].discard).toHaveLength(0);
		expect(decks["subspace-transmission"].discard).toHaveLength(0);
	});

	it("keeps card ids unique per deck", () => {
		for (const deck of Object.values(initDecks(() => 0.5))) {
			const ids = deck.deck.map((c) => c.id);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});

	it("cards reference a deck that matches the card space's deck", () => {
		for (const card of cardsFor("cosmic-anomaly")) {
			expect(card.deck).toBe("cosmic-anomaly");
		}
		for (const card of cardsFor("subspace-transmission")) {
			expect(card.deck).toBe("subspace-transmission");
		}
	});
});

describe("shuffleDeck", () => {
	it("preserves the multiset of cards", () => {
		const cards = cardsFor("cosmic-anomaly");
		const shuffled = shuffleDeck(cards, rngForDice(1, 2, 3, 4, 5, 6));
		expect(shuffled).toHaveLength(cards.length);
		expect(new Set(shuffled.map((c) => c.id)).size).toBe(cards.length);
	});

	it("does not mutate the input array", () => {
		const cards = cardsFor("subspace-transmission");
		const before = [...cards];
		shuffleDeck(cards, rngForDice(1, 2));
		expect(cards).toEqual(before);
	});
});

describe("deck cycling", () => {
	it("draws every card exactly once, then reshuffles the discard", () => {
		const deck = initDecks(rngForDice(1, 2, 3, 4, 5, 6))["cosmic-anomaly"];
		const drawn: string[] = [];
		let current = { ...deck };
		for (let i = 0; i < 14; i++) {
			const result = drawCard(current, rngForDice(1, 2, 3, 4));
			if (!result.card) throw new Error("expected a card — deck must survive each draw");
			drawn.push(result.card.id);
			current = result.deck;
		}
		// No card is drawn twice until the full pool has been seen.
		expect(new Set(drawn).size).toBe(14);
		// The 15th draw comes from the reshuffled discard — the deck must still be non-empty
		// and the drawn card is one of the 14 cards already seen (with the repeat guarantee
		// applying only to the first full cycle).
		const next = drawCard(current, rngForDice(1, 2));
		expect(next.card).not.toBeNull();
		expect(drawn).toContain(next.card?.id);
	});

	it("never discards a kept card (Escape Thrusters lives in the hold)", () => {
		const kept = makeSubspaceDeck(["escape-thrusters"]);
		const result = drawCard(kept, () => 0.5);
		expect(result.card?.id).toBe("escape-thrusters");
		expect(result.deck.discard).toHaveLength(0);
	});
});

describe("card effects through the headless engine", () => {
	it("applies a flat grant (Comet Kiss +75)", () => {
		const state = withForcedDeck(createGame(2), makeDeck(["comet-kiss"]));
		const result = rollDiceAndMove(state, rngForDice(2, 2)); // → position 4
		expect(result.state.players[0].position).toBe(4);
		expect(result.state.players[0].credits).toBe(1500 + 75);
		expect(result.state.pendingCard?.cardId).toBe("comet-kiss");
	});

	it("applies a flat pay (Asteroid Storm −50)", () => {
		const state = withForcedDeck(createGame(2), makeDeck(["asteroid-storm"]));
		const result = rollDiceAndMove(state, rngForDice(2, 2));
		expect(result.state.players[0].credits).toBe(1500 - 50);
	});

	it("teleports into the Black Hole (Gravity Surge) and traps", () => {
		const state = withForcedDeck(createGame(2), makeDeck(["gravity-surge"]));
		const result = rollDiceAndMove(state, rngForDice(2, 2));
		expect(result.state.players[0].position).toBe(14);
		expect(result.state.players[0].inBlackHole).toBe(true);
		expect(result.state.awaitingEscape).not.toBeNull();
		// The trap resolution is unchanged from the fuel path.
		expect(result.state.awaitingEscape?.fuelCost).toBe(150);
	});

	it("teleports directly to The Moon (Hyperjump)", () => {
		const state = withForcedDeck(createGame(2), makeDeck(["hyperjump"]));
		const result = rollDiceAndMove(state, rngForDice(2, 2));
		expect(result.state.players[0].position).toBe(27);
	});

	it("moves along the loop on a move card (Warp Distortion +3)", () => {
		const state = withForcedDeck(createGame(2), makeDeck(["warp-distortion"]));
		const result = rollDiceAndMove(state, rngForDice(2, 2)); // → 4, then card moves +3
		// Lands on 7 (Wormhole Alpha) — the ship warps to 21.
		expect(result.state.players[0].position).toBe(21);
	});

	it("keeps Escape Thrusters and surfaces the card dialog", () => {
		const state = withForcedDeck(createGame(2), makeSubspaceDeck(["escape-thrusters"]));
		const result = rollDiceAndMove(state, rngForDice(5, 6)); // → position 11 (Subspace Transmission)
		expect(result.state.pendingCard?.cardId).toBe("escape-thrusters");
		expect(result.state.pendingCard?.kept).toBe(true);
		expect(result.state.players[0].keepCards).toContain("escape-thrusters");
	});
});
