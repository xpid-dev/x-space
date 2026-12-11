import { describe, expect, it } from "vitest";
import {
	ALL_CARDS,
	ANOMALY_CARDS,
	assertDeckSizes,
	createDeckState,
	deckCardIds,
	discardCard,
	drawCard,
	getCard,
	TRANSMISSION_CARDS,
} from "./cards";
import {
	createGame,
	type DieRoller,
	dismissCard,
	endTurn,
	MISSION_GRANT,
	passPurchase,
	rollDiceAndMove,
	STARTING_CREDITS,
	skipUpgrade,
	useEscapeThrusters,
} from "./game";
import type { DeckId, GameState } from "./types";

/** Deterministic seeded RNG (mulberry32) for shuffle assertions. */
function seededRng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Deterministic die roller that returns the provided values in order. */
function roller(...values: number[]): DieRoller {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) {
			throw new Error("Die roller exhausted its scripted values.");
		}
		return value;
	};
}

function roll(state: GameState, die1: number, die2: number, rng = seededRng(1)): GameState {
	return rollDiceAndMove(state, roller(die1, die2), rng);
}

/** Place a player at a board index without triggering any movement effects. */
function place(state: GameState, playerIndex: number, position: number): GameState {
	const next = structuredClone(state);
	next.players[playerIndex].position = position;
	return next;
}

/** Force the top card of a deck so the next draw is deterministic. */
function stackDeck(state: GameState, deck: DeckId, cardId: string): GameState {
	const next = structuredClone(state);
	next.decks[deck] = { drawPile: [cardId], discardPile: [] };
	return next;
}

/** Roll onto the Cosmic Anomaly space (4) from space 2 with a 1+1 roll. */
function drawAnomaly(state: GameState, cardId: string): GameState {
	return roll(stackDeck(place(state, 0, 2), "anomaly", cardId), 1, 1);
}

/** Roll onto the Subspace Transmission space (11) from space 9 with a 1+1 roll. */
function drawTransmission(state: GameState, cardId: string): GameState {
	return roll(stackDeck(place(state, 0, 9), "transmission", cardId), 1, 1);
}

describe("card deck definitions", () => {
	it("ships 12–16 cards per deck and unique card ids", () => {
		assertDeckSizes();
		expect(ANOMALY_CARDS).toHaveLength(14);
		expect(TRANSMISSION_CARDS).toHaveLength(14);
		const ids = ALL_CARDS.map((card) => card.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("every card carries a name, icon, summary and typed effect", () => {
		for (const card of ALL_CARDS) {
			expect(card.name.length).toBeGreaterThan(0);
			expect(card.icon.length).toBeGreaterThan(0);
			expect(card.summary.length).toBeGreaterThan(0);
			expect(card.effect.type).toBeTruthy();
		}
	});

	it("getCard resolves definitions and rejects unknown ids", () => {
		expect(getCard("gravity-surge").name).toBe("Gravity Surge");
		expect(() => getCard("nope")).toThrowError(/Unknown card id/);
	});
});

describe("deck shuffling, cycling & reshuffling", () => {
	it("createDeckState contains every card exactly once, deterministically shuffled", () => {
		const a = createDeckState("anomaly", seededRng(42));
		const b = createDeckState("anomaly", seededRng(42));
		const c = createDeckState("anomaly", seededRng(7));
		expect([...a.drawPile].sort()).toEqual([...deckCardIds("anomaly")].sort());
		expect(a.drawPile).toEqual(b.drawPile); // same seed → same order
		expect(a.drawPile).not.toEqual(c.drawPile); // different seed → different order
		expect(a.discardPile).toEqual([]);
	});

	it("draws never repeat until the whole deck has cycled", () => {
		let deck = createDeckState("transmission", seededRng(9));
		const drawn: string[] = [];
		for (let i = 0; i < 14; i++) {
			const result = drawCard(deck, seededRng(100 + i));
			drawn.push(result.cardId);
			deck = discardCard(result.next, result.cardId);
		}
		expect(new Set(drawn).size).toBe(14); // no repeats in a full cycle
		expect(deck.drawPile).toHaveLength(0);
		expect(deck.discardPile).toHaveLength(14);

		// The 15th draw reshuffles the discard pile back in.
		const reshuffled = drawCard(deck, seededRng(5));
		expect(reshuffled.next.drawPile).toHaveLength(13);
		expect(reshuffled.next.discardPile).toEqual([]);
		expect(deckCardIds("transmission")).toContain(reshuffled.cardId);
	});

	it("reshuffle order is driven by the injected RNG", () => {
		const ids = deckCardIds("anomaly");
		const exhausted = { drawPile: [], discardPile: [...ids] };
		const first = drawCard(exhausted, seededRng(11));
		const sameSeed = drawCard(exhausted, seededRng(11));
		const otherSeed = drawCard(exhausted, seededRng(99));
		expect(ids).toContain(first.cardId);
		expect(sameSeed.cardId).toBe(first.cardId); // same seed → same reshuffle
		expect(sameSeed.next.drawPile).toEqual(first.next.drawPile);
		expect(otherSeed.next.drawPile).not.toEqual(first.next.drawPile);
	});

	it("draws through a live game cycle without repeats and reshuffle when exhausted", () => {
		// Deterministic: 15 consecutive anomaly draws on space 4 through real rolls.
		let state = createGame(2);
		const drawn: string[] = [];
		const all = new Set(deckCardIds("anomaly"));
		for (let i = 0; i < 15; i++) {
			// Neutralize the previous card's aftermath so the next roll can proceed.
			state = place(state, 0, 2);
			state.players[0].credits = STARTING_CREDITS;
			state.players[0].inBlackHole = false;
			state.players[0].blackHoleTurns = 0;
			if (state.pending?.kind === "buy") {
				state = passPurchase(state);
			} else if (state.pending?.kind === "upgrade") {
				state = skipUpgrade(state);
			}
			const result = rollDiceAndMove(state, roller(1, 1), seededRng(3));
			const cardId = result.lastCard?.cardId;
			expect(cardId).toBeTruthy();
			expect(all.has(cardId as string)).toBe(true);
			drawn.push(cardId as string);
			// Opponent plays a guaranteed-neutral turn (20 → 23 Pluto) so the
			// turn rotates back to P0 without touching the anomaly deck.
			state = endTurn(result);
			state = place(state, 1, 20);
			state = endTurn(rollDiceAndMove(state, roller(1, 2), seededRng(4)));
		}
		const firstCycle = drawn.slice(0, 14);
		expect(new Set(firstCycle).size).toBe(14); // full non-repeating cycle
		expect(drawn[14]).toBeTruthy(); // 15th draw came from the reshuffled pile
	});

	it("throws when both piles are empty", () => {
		expect(() => drawCard({ drawPile: [], discardPile: [] })).toThrowError(/deck is empty/);
	});
});

describe("Cosmic Anomaly effects", () => {
	it("Gravity Surge pulls the ship straight into the Black Hole", () => {
		const state = drawAnomaly(createGame(2), "gravity-surge");
		expect(state.players[0].position).toBe(14);
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.lastCard?.cardId).toBe("gravity-surge");
	});

	it("Solar Flare charges 25¢ per Outpost owned", () => {
		let state = createGame(2);
		state = structuredClone(state);
		state.ownership[5] = { owner: 0, mortgaged: false, outposts: 2, starbase: false };
		const after = drawAnomaly(state, "solar-flare");
		expect(after.players[0].credits).toBe(STARTING_CREDITS - 50);
		expect(after.log.join("\n")).toContain("25¢ × 2 Outposts");
	});

	it("Solar Flare is harmless with no Outposts", () => {
		const state = drawAnomaly(createGame(2), "solar-flare");
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("Hyperjump advances the ship to The Moon without an Earth grant", () => {
		const state = drawAnomaly(createGame(2), "hyperjump");
		expect(state.players[0].position).toBe(27);
		expect(state.players[0].credits).toBe(STARTING_CREDITS); // 4 → 27 does not pass Earth
	});

	it("Emergency Recall returns the ship to Earth with the Mission Grant", () => {
		const state = drawAnomaly(createGame(2), "emergency-recall"); // drawn from space 11? no—space 4
		expect(state.players[0].position).toBe(0);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + MISSION_GRANT);
	});

	it("Dark Matter Wake retreats 3 spaces and resolves the new landing", () => {
		const state = drawAnomaly(createGame(2), "dark-matter-wake"); // 4 → back 3 → 1 Mercury
		expect(state.players[0].position).toBe(1);
		expect(state.pending).toEqual({ kind: "buy", spaceIndex: 1 });
	});

	it("Rogue Comet advances 10 spaces into the Black Hole without chaining draws", () => {
		// 4 + 10 = 14 (Black Hole). The forced move must trap but never draw again.
		const state = drawAnomaly(createGame(2), "rogue-comet");
		expect(state.players[0].position).toBe(14);
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.lastCard?.cardId).toBe("rogue-comet"); // only one card drawn
	});

	it("Magnetar Pulse takes half of current credits (rounded down)", () => {
		let state = createGame(2);
		state = structuredClone(state);
		state.players[0].credits = 151;
		const after = drawAnomaly(state, "magnetar-pulse");
		expect(after.players[0].credits).toBe(151 - 75);
	});

	it("Pirate Freighter Raid pays 50¢ to each opponent", () => {
		const state = drawAnomaly(createGame(3), "pirate-raid");
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 100);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 50);
		expect(state.players[2].credits).toBe(STARTING_CREDITS + 50);
	});

	it("Lucky Nebula pays 60¢ from the Bank", () => {
		const state = drawAnomaly(createGame(2), "lucky-nebula");
		expect(state.players[0].credits).toBe(STARTING_CREDITS + 60);
	});

	it("moves to a fixed target (Gravitational Lens → Andromeda) with a buy prompt", () => {
		const state = drawAnomaly(createGame(2), "gravitational-lens");
		expect(state.players[0].position).toBe(3);
		expect(state.pending).toEqual({ kind: "buy", spaceIndex: 3 });
	});
});

describe("Subspace Transmission effects", () => {
	it("Mining Dividend collects 100¢", () => {
		const state = drawTransmission(createGame(2), "mining-dividend");
		expect(state.players[0].credits).toBe(STARTING_CREDITS + 100);
	});

	it("Hull Repair charges 50¢", () => {
		const state = drawTransmission(createGame(2), "hull-repair");
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 50);
	});

	it("Science Grant pays 50¢ per Galaxy owned", () => {
		let state = createGame(2);
		state = structuredClone(state);
		state.ownership[3] = { owner: 0, mortgaged: false, outposts: 0, starbase: false };
		state.ownership[10] = { owner: 0, mortgaged: false, outposts: 0, starbase: false };
		const after = drawTransmission(state, "science-grant");
		expect(after.players[0].credits).toBe(STARTING_CREDITS + 100);
	});

	it("Escape Thrusters is kept in hand and escapes the Black Hole for free", () => {
		let state = drawTransmission(createGame(2), "escape-thrusters");
		expect(state.players[0].cards).toContain("escape-thrusters");
		expect(state.players[0].credits).toBe(STARTING_CREDITS);

		// Trap the ship and play the kept card on the next turn (phase "roll").
		state = structuredClone(state);
		state.players[0].position = 14;
		state.players[0].inBlackHole = true;
		state.phase = "roll";
		const freed = useEscapeThrusters(state);
		expect(freed.players[0].inBlackHole).toBe(false);
		expect(freed.players[0].cards).not.toContain("escape-thrusters");
		expect(freed.players[0].credits).toBe(STARTING_CREDITS); // free of charge
	});

	it("useEscapeThrusters rejects players without the card or not trapped", () => {
		expect(() => useEscapeThrusters(createGame(2))).toThrowError(/not trapped/);
		let state = createGame(2);
		state = structuredClone(state);
		state.players[0].position = 14;
		state.players[0].inBlackHole = true;
		expect(() => useEscapeThrusters(state)).toThrowError(/does not hold/);
	});

	it("Trade Federation Rebate collects 40¢ from every opponent", () => {
		const state = drawTransmission(createGame(3), "trade-rebate");
		expect(state.players[0].credits).toBe(STARTING_CREDITS + 80);
		expect(state.players[1].credits).toBe(STARTING_CREDITS - 40);
		expect(state.players[2].credits).toBe(STARTING_CREDITS - 40);
	});

	it("Salvage Rights flies to the nearest unclaimed world", () => {
		const state = drawTransmission(createGame(2), "salvage-rights"); // 11 → 12 Ceres
		expect(state.players[0].position).toBe(12);
		expect(state.pending).toEqual({ kind: "buy", spaceIndex: 12 });
	});

	it("Deep Space Survey advances 6 spaces (11 → 17 Sombrero)", () => {
		// Draw from space 11 (place at 9, roll 1+1): 11 + 6 = 17 → buy prompt.
		let s2 = place(createGame(2), 0, 9);
		s2 = stackDeck(s2, "transmission", "deep-space-survey");
		const result = rollDiceAndMove(s2, roller(1, 1));
		expect(result.players[0].position).toBe(17);
		expect(result.pending).toEqual({ kind: "buy", spaceIndex: 17 });
	});

	it("Asteroid Insurance Payout pays 25¢ per Outpost", () => {
		let state = createGame(2);
		state = structuredClone(state);
		state.ownership[5] = { owner: 0, mortgaged: false, outposts: 3, starbase: false };
		const after = drawTransmission(state, "insurance-payout");
		expect(after.players[0].credits).toBe(STARTING_CREDITS + 75);
	});
});

describe("card dialog state", () => {
	it("dismissCard clears the displayed card exactly once", () => {
		const state = drawAnomaly(createGame(2), "lucky-nebula");
		expect(state.lastCard).toEqual({ deck: "anomaly", cardId: "lucky-nebula" });
		const dismissed = dismissCard(state);
		expect(dismissed.lastCard).toBeNull();
		expect(() => dismissCard(dismissed)).toThrowError(/No card/);
	});

	it("a freshly drawn card replaces any previous display", () => {
		const first = drawAnomaly(createGame(2), "lucky-nebula");
		let second = endTurn(first);
		second = place(second, 1, 2);
		second = stackDeck(second, "anomaly", "asteroid-field");
		const after = rollDiceAndMove(second, roller(1, 1));
		expect(after.lastCard?.cardId).toBe("asteroid-field");
	});
});
