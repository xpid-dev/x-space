import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX } from "./board";
import {
	applyCardEffect,
	COSMIC_ANOMALY_CARDS,
	createDecks,
	discardCard,
	drawCard,
	ESCAPE_THRUSTERS_CARD_ID,
	getCardDef,
	SUBSPACE_TRANSMISSION_CARDS,
	shuffle,
} from "./cards";
import { continueCard, createGame, keepCard, rollDiceAndMove, useEscapeThrusters } from "./game";
import type { GameState, PropertyOwnership, Rng } from "./types";

function dice(d1: number, d2: number): Rng {
	const values = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01];
	let call = 0;
	return () => values[call++ % values.length];
}

function constRng(value = 0.42): Rng {
	return () => value;
}

function placeAt(
	state: GameState,
	position: number,
	properties: Record<number, PropertyOwnership> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === state.currentPlayerIndex ? { ...p, position } : p)),
		properties: { ...state.properties, ...properties },
	};
}

/** Force the draw pile for a card type (deck order is normally shuffled). */
function stateWithDeck(
	state: GameState,
	cardType: "cosmic-anomaly" | "subspace-transmission",
	drawPile: string[],
	discardPile: string[] = [],
): GameState {
	return {
		...state,
		decks: { ...state.decks, [cardType]: { drawPile, discardPile } },
	};
}

describe("card definitions", () => {
	it("provides 12–16 cards per deck", () => {
		expect(COSMIC_ANOMALY_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(COSMIC_ANOMALY_CARDS.length).toBeLessThanOrEqual(16);
		expect(SUBSPACE_TRANSMISSION_CARDS.length).toBeGreaterThanOrEqual(12);
		expect(SUBSPACE_TRANSMISSION_CARDS.length).toBeLessThanOrEqual(16);
	});

	it("has unique ids, summaries and valid effects", () => {
		const ids = new Set<string>();
		for (const card of [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS]) {
			expect(ids.has(card.id)).toBe(false);
			ids.add(card.id);
			expect(card.name.length).toBeGreaterThan(0);
			expect(card.summary.length).toBeGreaterThan(0);
			expect(card.effect.kind).toBeTruthy();
		}
	});

	it("only Escape Thrusters is keepable", () => {
		const keepables = [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS].filter(
			(c) => c.keepable,
		);
		expect(keepables).toHaveLength(1);
		expect(keepables[0].id).toBe(ESCAPE_THRUSTERS_CARD_ID);
	});

	it("contains the milestone example cards", () => {
		const names = COSMIC_ANOMALY_CARDS.map((c) => c.name);
		expect(names).toContain("Gravity Surge");
		expect(names).toContain("Solar Flare");
		expect(names).toContain("Hyperjump");
		const subNames = SUBSPACE_TRANSMISSION_CARDS.map((c) => c.name);
		expect(subNames).toContain("Mining Dividend");
		expect(subNames).toContain("Escape Thrusters");
		expect(subNames).toContain("Hull Repair");
	});
});

describe("shuffling & cycling", () => {
	it("draws every card once before the discard pile is reshuffled", () => {
		const rng = constRng(0.42);
		let deck = createDecks(rng)["subspace-transmission"];
		const drawn = new Set<string>();
		for (let i = 0; i < SUBSPACE_TRANSMISSION_CARDS.length; i++) {
			const { cardId, deck: next } = drawCard(deck, rng);
			expect(drawn.has(cardId)).toBe(false);
			drawn.add(cardId);
			deck = discardCard(next, cardId);
		}
		expect(drawn.size).toBe(SUBSPACE_TRANSMISSION_CARDS.length);
		// The cycle is complete: the next draw reshuffles the discard pile.
		const { cardId } = drawCard(deck, rng);
		expect(drawn.has(cardId)).toBe(true);
	});

	it("shuffles deterministically with an injected rng", () => {
		const a = createDecks(constRng(0.42))["cosmic-anomaly"].drawPile;
		const b = createDecks(constRng(0.42))["cosmic-anomaly"].drawPile;
		expect(a).toEqual(b);
		expect(a).toHaveLength(COSMIC_ANOMALY_CARDS.length);
		expect(new Set(a).size).toBe(COSMIC_ANOMALY_CARDS.length);
	});

	it("shuffle returns a permutation of the input", () => {
		const rng = constRng(0.42);
		const input = Array.from({ length: 16 }, (_, i) => i);
		const out = shuffle(input, rng);
		expect([...out].sort((x, y) => x - y)).toEqual(input);
		expect(input).toEqual([...Array(16).keys()]);
	});

	it("discardCard appends a drawn card to the discard pile (drawPile is unchanged)", () => {
		const deck = { drawPile: ["b"], discardPile: ["c"] }; // "a" was already popped
		const next = discardCard(deck, "a");
		expect(next.discardPile).toEqual(["c", "a"]);
		expect(next.drawPile).toEqual(["b"]);
	});
});

describe("applyCardEffect", () => {
	it("puts the active player into the Black Hole (Gravity Surge)", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		const texts: string[] = [];
		applyCardEffect(state, players, 0, getCardDef("anomaly.gravity-surge"), texts);
		expect(players[0].position).toBe(BLACK_HOLE_INDEX);
		expect(players[0].inBlackHole).toBe(true);
	});

	it("advances to The Moon (Hyperjump)", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p, position: 5 }));
		applyCardEffect(state, players, 0, getCardDef("anomaly.hyperjump"), []);
		expect(players[0].position).toBe(27);
	});

	it("moves forward and backward with wrap-around", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p, position: 26 }));
		applyCardEffect(state, players, 0, getCardDef("anomaly.micro-gravity-drift"), []);
		expect(players[0].position).toBe(1); // 26 + 3 → wraps 29 → 1

		const players2 = state.players.map((p) => ({ ...p, position: 1 }));
		applyCardEffect(state, players2, 0, getCardDef("anomaly.ion-storm"), []);
		expect(players2[0].position).toBe(26); // 1 - 3 → wraps → 26
	});

	it("pays lost credits clamped at zero", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p, credits: 20 }));
		applyCardEffect(state, players, 0, getCardDef("anomaly.asteroid-field"), []);
		expect(players[0].credits).toBe(0);
	});

	it("collects flat credits", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		applyCardEffect(state, players, 0, getCardDef("subspace.mining-dividend"), []);
		expect(players[0].credits).toBe(1100);
	});

	it("pays per owned space", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		const stateWithSpace: GameState = {
			...state,
			properties: { 1: { ownerId: 1, upgrades: 0, mortgaged: false } },
		};
		applyCardEffect(stateWithSpace, players, 0, getCardDef("anomaly.cosmic-radiation"), []);
		expect(players[0].credits).toBe(1000 - 15);
	});

	it("collects per owned galaxy", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		const stateWithGalaxy: GameState = {
			...state,
			properties: {
				3: { ownerId: 1, upgrades: 0, mortgaged: false },
				10: { ownerId: 1, upgrades: 0, mortgaged: false },
			},
		};
		applyCardEffect(stateWithGalaxy, players, 0, getCardDef("subspace.research-bonus"), []);
		expect(players[0].credits).toBe(1000 + 2 * 40);
	});

	it("collects per owned upgrade", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		const stateWithUpgrades: GameState = {
			...state,
			properties: { 1: { ownerId: 1, upgrades: 3, mortgaged: false } },
		};
		applyCardEffect(stateWithUpgrades, players, 0, getCardDef("subspace.salvage-rights"), []);
		expect(players[0].credits).toBe(1000 + 3 * 30);
	});

	it("is a no-op narrated line for keep-card", () => {
		const state = createGame(2);
		const players = state.players.map((p) => ({ ...p }));
		const texts: string[] = [];
		applyCardEffect(state, players, 0, getCardDef("subspace.escape-thrusters"), texts);
		expect(players[0].credits).toBe(1000);
		expect(texts.some((t) => t.includes("Escape Thrusters"))).toBe(true);
	});
});

describe("card landing flow", () => {
	it("draws a card on an anomaly space and applies its effect", () => {
		const state = stateWithDeck(placeAt(createGame(2), 2), "cosmic-anomaly", [
			"anomaly.asteroid-field",
		]);
		// Roll (1,1) → 2 spaces → lands on Anomaly (4)
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.players[0].position).toBe(4);
		expect(next.players[0].credits).toBe(960); // lost 40 CR
		expect(next.pendingInteraction).toMatchObject({
			kind: "card",
			cardId: "anomaly.asteroid-field",
		});
		// The card was removed from the draw pile
		expect(next.decks["cosmic-anomaly"].drawPile).toHaveLength(0);
	});

	it("keeps the Escape Thrusters card out of the discard pile", () => {
		// Space 11 is a Subspace Transmission space; place the player at 8
		// and roll (1,2) → 3 spaces → lands on 11.
		const subspaceState = stateWithDeck(placeAt(createGame(2), 8), "subspace-transmission", [
			"subspace.escape-thrusters",
		]);
		const next = rollDiceAndMove(subspaceState, dice(1, 2));
		expect(next.pendingInteraction).toMatchObject({
			kind: "card",
			cardId: "subspace.escape-thrusters",
		});

		const kept = keepCard(next);
		expect(kept.players[0].keptCards).toEqual(["subspace.escape-thrusters"]);
		expect(kept.decks["subspace-transmission"].drawPile).toEqual([]);
		expect(kept.decks["subspace-transmission"].discardPile).toEqual([]);
		expect(kept.pendingInteraction).toBeNull();
	});

	it("discards a drawn card on continue", () => {
		const state = stateWithDeck(placeAt(createGame(2), 2), "cosmic-anomaly", [
			"anomaly.asteroid-field",
		]);
		const next = rollDiceAndMove(state, dice(1, 1));
		const discarded = continueCard(next);
		expect(discarded.decks["cosmic-anomaly"].discardPile).toEqual(["anomaly.asteroid-field"]);
		expect(discarded.pendingInteraction).toBeNull();
	});

	it("a Hyperjump lands on The Moon without buying or renting", () => {
		const state = stateWithDeck(placeAt(createGame(2), 2), "cosmic-anomaly", ["anomaly.hyperjump"]);
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.players[0].position).toBe(27);
		expect(next.pendingInteraction?.kind).toBe("card");
		expect(next.pendingInteraction).toMatchObject({ kind: "card" });
	});

	it("blocks play while a card is pending", () => {
		const state = stateWithDeck(placeAt(createGame(2), 2), "cosmic-anomaly", [
			"anomaly.asteroid-field",
		]);
		const next = rollDiceAndMove(state, dice(1, 1));
		// rollDiceAndMove with a pending interaction is a no-op
		const after = rollDiceAndMove(next, dice(1, 1));
		expect(after).toBe(next);
	});
});

describe("escape thrusters", () => {
	it("frees a trapped player and consumes the kept card", () => {
		const base = createGame(2);
		const state: GameState = {
			...base,
			players: base.players.map((p, i) =>
				i === 0
					? { ...p, position: 14, inBlackHole: true, keptCards: [ESCAPE_THRUSTERS_CARD_ID] }
					: p,
			),
		};
		const next = useEscapeThrusters(state);
		expect(next.players[0].inBlackHole).toBe(false);
		expect(next.players[0].keptCards).toEqual([]);
		expect(next.players[0].blackHoleTurns).toBe(0);
	});

	it("does nothing without a kept card", () => {
		const base = createGame(2);
		const state: GameState = {
			...base,
			players: base.players.map((p, i) =>
				i === 0 ? { ...p, position: 14, inBlackHole: true } : p,
			),
		};
		const next = useEscapeThrusters(state);
		expect(next.players[0].inBlackHole).toBe(true);
		expect(next).toBe(state);
	});

	it("does nothing for a player that is not trapped", () => {
		const base = createGame(2);
		const state: GameState = {
			...base,
			players: base.players.map((p, i) =>
				i === 0 ? { ...p, keptCards: [ESCAPE_THRUSTERS_CARD_ID] } : p,
			),
		};
		expect(useEscapeThrusters(state)).toBe(state);
	});
});
