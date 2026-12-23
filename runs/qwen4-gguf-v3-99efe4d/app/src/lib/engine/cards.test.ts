/**
 * Milestone 3 card decks: composition, seeded shuffling, the non-repeating
 * draw/discard/reshuffle cycle, keepable Escape Thrusters, and every card
 * effect applied through the real roll path. Pure engine — no DOM, no timers.
 */
import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	CARDS_BY_ID,
	COSMIC_ANOMALY_CARDS,
	consumeEscapeThruster,
	DECK_LABELS,
	drawCard,
	freshDecks,
	hasEscapeThrusters,
	SUBSPACE_TRANSMISSION_CARDS,
	shuffle,
} from "./cards";
import { createGame, rollDiceAndMove, START_CREDITS } from "./game";
import type { CardDeck, CardId, DeckState, GameState, RollOutcome } from "./types";

const roll = (d1: number, d2: number): [number, number] => [d1, d2];

/** Deterministic LCG so shuffle tests never flake. */
function seededRng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 0x100000000;
	};
}

/** Stages a deck's draw pile (discard cleared) for deterministic draws. */
function withDeck(state: GameState, deck: CardDeck, drawPile: CardId[]): GameState {
	const piles: Record<CardDeck, DeckState> = { ...state.decks };
	piles[deck] = { drawPile, discardPile: [] };
	return { ...state, decks: piles };
}

function active(state: GameState) {
	return state.players[state.currentPlayerIndex];
}

function outcomeOf(state: GameState): RollOutcome {
	const outcome = state.lastRoll;
	if (!outcome) throw new Error("expected a roll outcome");
	return outcome;
}

describe("deck composition", () => {
	it.each([
		["cosmicAnomaly", COSMIC_ANOMALY_CARDS, DECK_LABELS.cosmicAnomaly],
		["subspaceTransmission", SUBSPACE_TRANSMISSION_CARDS, DECK_LABELS.subspaceTransmission],
	] as const)("%s holds 12–16 well-formed cards", (_deck, cards, _label) => {
		expect(cards.length).toBeGreaterThanOrEqual(12);
		expect(cards.length).toBeLessThanOrEqual(16);
		const ids = new Set<CardId>();
		for (const card of cards) {
			expect(ids.has(card.id)).toBe(false);
			ids.add(card.id);
			expect(card.title.length).toBeGreaterThan(0);
			expect(card.summary.length).toBeGreaterThan(0);
			expect(CARDS_BY_ID[card.id]).toBe(card);
			expect(["credits", "payPerUpgrade", "moveTo", "gainKeepable"]).toContain(card.effect.kind);
		}
	});

	it("keeps the two decks independent", () => {
		const decks = freshDecks(seededRng(7));
		expect(decks.cosmicAnomaly.drawPile).toHaveLength(COSMIC_ANOMALY_CARDS.length);
		expect(decks.subspaceTransmission.drawPile).toHaveLength(SUBSPACE_TRANSMISSION_CARDS.length);
		expect(decks.cosmicAnomaly.discardPile).toEqual([]);
		expect(decks.subspaceTransmission.discardPile).toEqual([]);
		// No card id is shared between the decks.
		const cosmic = new Set(decks.cosmicAnomaly.drawPile);
		for (const id of decks.subspaceTransmission.drawPile) {
			expect(cosmic.has(id)).toBe(false);
		}
	});
});

describe("shuffle", () => {
	it("is deterministic under a seeded rng and permutes the input", () => {
		const items = [1, 2, 3, 4, 5, 6, 7, 8];
		const a = shuffle(items, seededRng(42));
		const b = shuffle(items, seededRng(42));
		const c = shuffle(items, seededRng(1337));
		expect(a).toEqual(b);
		expect([...a].sort()).toEqual(items);
		expect([...c].sort()).toEqual(items);
		// A different seed almost surely produces a different order.
		expect(a).not.toEqual(c);
	});

	it("never mutates the source array", () => {
		const items = [10, 20, 30];
		const copy = items.slice();
		shuffle(items, seededRng(1));
		expect(items).toEqual(copy);
	});
});

describe("draw / discard / reshuffle cycle", () => {
	it("cycles a full deck without repeats, then reshuffles", () => {
		let state = createGame(2);
		const order = COSMIC_ANOMALY_CARDS.map((c) => c.id);
		state = withDeck(state, "cosmicAnomaly", order);
		const total = order.length;

		// The discard pile accumulates in draw order — one entry per draw.
		for (let i = 0; i < total; i += 1) {
			state = drawCard(state, "cosmicAnomaly");
		}
		expect(state.decks.cosmicAnomaly.discardPile).toEqual(order);
		expect(new Set(state.decks.cosmicAnomaly.discardPile).size).toBe(total);
		expect(state.decks.cosmicAnomaly.drawPile).toHaveLength(0);

		// Next draw reshuffles the discard back in — still no repeat until drained.
		state = drawCard(state, "cosmicAnomaly");
		expect(state.decks.cosmicAnomaly.drawPile).toHaveLength(total - 1);
		expect(state.decks.cosmicAnomaly.discardPile).toHaveLength(1);
		expect(state.log.some((entry) => entry.text.includes("reshuffled"))).toBe(true);
	});

	it("draws from the staged pile in order", () => {
		let state = createGame(2);
		state = withDeck(state, "subspaceTransmission", ["relayBonus", "hullRepair"]);
		state = drawCard(state, "subspaceTransmission");
		state = drawCard(state, "subspaceTransmission");
		expect(state.decks.subspaceTransmission.discardPile).toEqual(["relayBonus", "hullRepair"]);
		expect(state.decks.subspaceTransmission.drawPile).toEqual([]);
	});

	it("keeps keepable cards with the player instead of discarding them", () => {
		let state = createGame(2);
		state = withDeck(state, "subspaceTransmission", ["escapeThrusters"]);
		state = drawCard(state, "subspaceTransmission");
		expect(active(state).heldCards).toEqual(["escapeThrusters"]);
		expect(hasEscapeThrusters(active(state))).toBe(true);
		// The kept card is in neither pile — total conservation still holds.
		expect(state.decks.subspaceTransmission.drawPile).toHaveLength(0);
		expect(state.decks.subspaceTransmission.discardPile).toHaveLength(0);
	});

	it("conserves every card across draw, discard, and held piles", () => {
		let state = createGame(2);
		state = withDeck(state, "subspaceTransmission", [
			...SUBSPACE_TRANSMISSION_CARDS.map((c) => c.id),
		]);
		for (let i = 0; i < SUBSPACE_TRANSMISSION_CARDS.length; i += 1) {
			state = drawCard(state, "subspaceTransmission");
		}
		const piles = state.decks.subspaceTransmission;
		const held = active(state).heldCards;
		expect(piles.drawPile.length + piles.discardPile.length + held.length).toBe(
			SUBSPACE_TRANSMISSION_CARDS.length,
		);
	});
});

describe("consumeEscapeThruster", () => {
	it("burns a held card into the Subspace discard pile", () => {
		let state = createGame(2);
		state = withDeck(state, "subspaceTransmission", ["escapeThrusters"]);
		state = drawCard(state, "subspaceTransmission");
		const burned = consumeEscapeThruster(state);
		expect(active(burned).heldCards).toEqual([]);
		expect(hasEscapeThrusters(active(burned))).toBe(false);
		expect(burned.decks.subspaceTransmission.discardPile).toContain("escapeThrusters");
	});

	it("throws when the player holds no thrusters", () => {
		expect(() => consumeEscapeThruster(createGame(2))).toThrow();
	});
});

describe("card effects through the real roll path", () => {
	/** P0 sits on Earth and rolls [2,2] onto the Cosmic Anomaly space (4). */
	function drawCosmic(cardId: CardId): GameState {
		let state = createGame(2);
		state = withDeck(state, "cosmicAnomaly", [cardId]);
		return rollDiceAndMove(state, roll(2, 2));
	}

	it("records the drawn card on lastRoll for the view", () => {
		const state = drawCosmic("solarSail");
		const outcome = outcomeOf(state);
		expect(outcome.drawn?.cardId).toBe("solarSail");
		expect(outcome.drawn?.deck).toBe("cosmicAnomaly");
		expect(outcome.drawn?.playerId).toBe(0);
		expect(outcome.cardFrom).toBe(4);
	});

	it("credit grants pay out and never touch the dice grant", () => {
		const state = drawCosmic("darkMatterCache");
		expect(active(state).credits).toBe(START_CREDITS + 150);
		expect(outcomeOf(state).cardGrant).toBe(150);
		expect(outcomeOf(state).grant).toBe(0);
		expect(state.decks.cosmicAnomaly.discardPile).toContain("darkMatterCache");
	});

	it("credit payments debit credits", () => {
		const state = drawCosmic("asteroidField");
		expect(active(state).credits).toBe(START_CREDITS - 100);
		expect(state.decks.cosmicAnomaly.discardPile).toContain("asteroidField");
	});

	it("unpayable card costs open a bank liquidation", () => {
		let state = createGame(2);
		state = withDeck(state, "cosmicAnomaly", ["quasarBeam"]);
		state = withCreditsAt(state, 0, 50);
		state = rollDiceAndMove(state, roll(2, 2));
		expect(state.liquidation).toEqual({ owed: 200, creditorId: null, source: "card" });
		expect(active(state).credits).toBe(50);
	});

	it("Solar Flare charges per Outpost (Starbase counts as 3)", () => {
		let state = createGame(2);
		state = withDeck(state, "cosmicAnomaly", ["solarFlare"]);
		state = {
			...state,
			owners: { 1: 0, 2: 0 },
			upgrades: { 1: 2, 2: 4 },
		};
		state = rollDiceAndMove(state, roll(2, 2));
		// 2 outposts + a Starbase (counted as 3) = 5 × 25₡.
		expect(active(state).credits).toBe(START_CREDITS - 125);
	});

	it("Solar Flare is a no-op with no Outposts", () => {
		const state = drawCosmic("solarFlare");
		expect(active(state).credits).toBe(START_CREDITS);
		expect(state.liquidation).toBeNull();
	});

	it("Hyperjump moves to The Moon without an Earth grant", () => {
		const state = drawCosmic("hyperjump");
		expect(active(state).position).toBe(27);
		expect(active(state).credits).toBe(START_CREDITS);
		const outcome = outcomeOf(state);
		expect(outcome.cardTo).toBe(27);
		expect(outcome.cardTrap).toBe(false);
		expect(outcome.grant).toBe(0);
	});

	it("Gravity Surge traps the ship in the Black Hole", () => {
		const state = drawCosmic("gravitySurge");
		expect(active(state).position).toBe(14);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(0);
		const outcome = outcomeOf(state);
		expect(outcome.cardTrap).toBe(true);
		expect(outcome.trapped).toBe(true);
	});

	it("Escape Thrusters join the hand through a Subspace draw", () => {
		let state = createGame(2);
		state = withDeck(state, "subspaceTransmission", ["escapeThrusters"]);
		state = {
			...state,
			players: state.players.map((p, i) => (i === 0 ? { ...p, position: 9 } : p)),
		};
		// 9 + [1,1] = 11 — the Subspace Transmission space.
		state = rollDiceAndMove(state, roll(1, 1));
		expect(active(state).heldCards).toEqual(["escapeThrusters"]);
		expect(state.decks.subspaceTransmission.discardPile).toHaveLength(0);
	});

	it("a card that lands on another card space does not chain-draw", () => {
		// No card in either deck moves the ship onto 4/11/18/25 except
		// Hyperjump (27) and Gravity Surge (14), so the no-chain rule holds by
		// construction; assert the engine never draws twice per roll.
		const state = drawCosmic("hyperjump");
		const logDraws = state.log.filter((entry) => entry.text.includes(" drew "));
		expect(logDraws).toHaveLength(1);
	});

	it("every card's effect kind is exercised by the registry", () => {
		const kinds = new Set(Object.values(CARDS_BY_ID).map((card) => card.effect.kind));
		expect(kinds).toEqual(new Set(["credits", "payPerUpgrade", "moveTo", "gainKeepable"]));
	});

	it("moveTo targets are never card or wormhole spaces", () => {
		for (const card of Object.values(CARDS_BY_ID)) {
			if (card.effect.kind !== "moveTo") continue;
			const space = BOARD[card.effect.index];
			expect(space.kind).not.toBe("card");
			expect(space.kind).not.toBe("wormhole");
		}
	});
});

/** Local credit stager (mirrors the store seam without touching it). */
function withCreditsAt(state: GameState, playerId: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
	};
}
