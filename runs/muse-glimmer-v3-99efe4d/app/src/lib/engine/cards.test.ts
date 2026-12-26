import { describe, expect, it } from "vitest";
import {
	ANOMALY_CARDS,
	CARD_DECKS,
	createDeckState,
	type DeckId,
	drawCard,
	ESCAPE_THRUSTERS_ID,
	TRANSMISSION_CARDS,
} from "./cards";
import { createGame, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

/** Deterministic rng cycling through a fixed sequence. */
function seq(values: number[]): () => number {
	let i = 0;
	return () => values[i++ % values.length] ?? 0;
}
const zeroRng = () => 0;
const oneRng = () => 0.999;

function stateWithDeck(deck: DeckId, draw: string[], discard: string[]): GameState {
	const state = createGame(2, undefined, { rng: zeroRng });
	return { ...state, decks: { ...state.decks, [deck]: { draw, discard } } };
}

function withPlayerPatch(
	state: GameState,
	patch: Partial<GameState["players"][number]>,
): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === state.currentPlayerIndex ? { ...p, ...patch } : p)),
	};
}

describe("deck construction", () => {
	it("ships 12–16 unique cards per deck, including Escape Thrusters", () => {
		for (const deck of ["anomaly", "transmission"] as const) {
			const cards = CARD_DECKS[deck];
			expect(cards.length).toBeGreaterThanOrEqual(12);
			expect(cards.length).toBeLessThanOrEqual(16);
			expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
			expect(cards.every((c) => c.deck === deck)).toBe(true);
			expect(cards.every((c) => c.summary.length > 0)).toBe(true);
		}
		expect(TRANSMISSION_CARDS.find((c) => c.id === ESCAPE_THRUSTERS_ID)).toMatchObject({
			keepable: true,
		});
	});

	it("createDeckState shuffles into a permutation with an empty discard", () => {
		const deck = createDeckState(
			"anomaly",
			seq([0.1, 0.9, 0.4, 0.7, 0.2, 0.5, 0.3, 0.8, 0.6, 0.0, 0.45, 0.15, 0.85]),
		);
		expect(deck.discard).toEqual([]);
		expect([...deck.draw].sort()).toEqual(ANOMALY_CARDS.map((c) => c.id).sort());
		expect(deck.draw).not.toEqual(ANOMALY_CARDS.map((c) => c.id));
		const identity = createDeckState("transmission", oneRng);
		expect(identity.draw).toEqual(TRANSMISSION_CARDS.map((c) => c.id));
	});

	it("createGame deals fresh decks and defaults all modifiers off", () => {
		const state = createGame(2, undefined, { rng: zeroRng });
		expect(state.decks.anomaly.draw).toHaveLength(ANOMALY_CARDS.length);
		expect(state.decks.transmission.draw).toHaveLength(TRANSMISSION_CARDS.length);
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state.round).toBe(1);
		expect(state.players[0]?.heldCards).toEqual([]);
		expect(state.players[0]?.icon).toBe("rocket");
	});
});

describe("drawCard cycling", () => {
	it("pops from the draw pile and discards non-keepables", () => {
		const state = stateWithDeck("anomaly", ["plasma-bloom", "solar-flare"], []);
		const { state: next, card } = drawCard(state, 0, "anomaly");
		expect(card.id).toBe("solar-flare");
		expect(next.decks.anomaly).toEqual({ draw: ["plasma-bloom"], discard: ["solar-flare"] });
	});

	it("reshuffles the discard pile when the draw pile is empty (non-repeating cycle)", () => {
		const state = stateWithDeck("anomaly", ["plasma-bloom"], []);
		const first = drawCard(state, 0, "anomaly");
		expect(first.state.decks.anomaly).toEqual({ draw: [], discard: ["plasma-bloom"] });
		const second = drawCard(first.state, 0, "anomaly", oneRng);
		expect(second.card.id).toBe("plasma-bloom");
		expect(second.state.decks.anomaly).toEqual({ draw: [], discard: ["plasma-bloom"] });
	});

	it("draws every card once before any repeat over a full cycle", () => {
		let state = createGame(2, undefined, { rng: zeroRng });
		const seen: string[] = [];
		for (let i = 0; i < ANOMALY_CARDS.length; i++) {
			const r = drawCard(state, 0, "anomaly", oneRng);
			seen.push(r.card.id);
			state = r.state;
		}
		expect(new Set(seen).size).toBe(ANOMALY_CARDS.length);
		expect(state.decks.anomaly.draw).toEqual([]);
		expect(state.decks.anomaly.discard).toHaveLength(ANOMALY_CARDS.length);
	});

	it("keeps Escape Thrusters in heldCards and never discards it", () => {
		const state = stateWithDeck("transmission", [ESCAPE_THRUSTERS_ID], ["hull-repair"]);
		const { state: next, card } = drawCard(state, 0, "transmission");
		expect(card.keepable).toBe(true);
		expect(next.players[0]?.heldCards).toEqual([ESCAPE_THRUSTERS_ID]);
		expect(next.decks.transmission).toEqual({ draw: [], discard: ["hull-repair"] });
	});

	it("never returns undefined when the only card left is held", () => {
		const state = withPlayerPatch(stateWithDeck("transmission", [], []), {
			heldCards: [ESCAPE_THRUSTERS_ID],
		});
		const { card } = drawCard(state, 0, "transmission", oneRng);
		expect(card.id).toBe("emergency-tax"); // last of the held-free shuffled pile
		expect(card.id).not.toBe(ESCAPE_THRUSTERS_ID);
	});
});

describe("card effects", () => {
	it("collect adds credits; pay deducts and clamps at 0", () => {
		const collected = drawCard(
			stateWithDeck("transmission", ["mining-dividend"], []),
			0,
			"transmission",
		);
		expect(collected.state.players[0]?.credits).toBe(1600);
		const broke = withPlayerPatch(stateWithDeck("transmission", ["emergency-tax"], []), {
			credits: 10,
		});
		const paid = drawCard(broke, 0, "transmission");
		expect(paid.state.players[0]?.credits).toBe(0);
	});

	it("payPerOutpost charges per total tier across unmortgaged properties only", () => {
		let state = stateWithDeck("anomaly", ["solar-flare"], []);
		state = {
			...state,
			properties: {
				5: { ownerId: 0, tier: 2, mortgaged: false },
				6: { ownerId: 0, tier: 1, mortgaged: true },
				8: { ownerId: 1, tier: 3, mortgaged: false },
			},
		};
		const { state: next } = drawCard(state, 0, "anomaly");
		expect(next.players[0]?.credits).toBe(1450); // ¢25 × 2 tiers
	});

	it("moveTo sets position with no Earth payout and no chain", () => {
		const state = withPlayerPatch(stateWithDeck("anomaly", ["hyperjump"], []), {
			position: 26,
			credits: 100,
		});
		const { state: next } = drawCard(state, 0, "anomaly");
		expect(next.players[0]?.position).toBe(27);
		expect(next.players[0]?.credits).toBe(100);
		const earth = drawCard(stateWithDeck("anomaly", ["rogue-comet"], []), 0, "anomaly");
		expect(earth.state.players[0]?.position).toBe(0);
		expect(earth.state.players[0]?.credits).toBe(1500);
	});

	it("moveForward wraps without payout", () => {
		const state = withPlayerPatch(stateWithDeck("anomaly", ["warp-distortion"], []), {
			position: 26,
			credits: 100,
		});
		const { state: next } = drawCard(state, 0, "anomaly");
		expect(next.players[0]?.position).toBe(4); // (26 + 6) % 28
		expect(next.players[0]?.credits).toBe(100);
	});

	it("moveTo the Black Hole traps unless Escape Thrusters are held (consumed)", () => {
		const trapped = drawCard(stateWithDeck("anomaly", ["gravity-surge"], []), 0, "anomaly");
		expect(trapped.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		const armed = withPlayerPatch(stateWithDeck("anomaly", ["gravity-surge"], []), {
			heldCards: [ESCAPE_THRUSTERS_ID],
		});
		const freed = drawCard(armed, 0, "anomaly");
		expect(freed.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(freed.state.players[0]?.heldCards).toEqual([]);
	});

	it("dice landing on the Black Hole also consumes Escape Thrusters", () => {
		const state = withPlayerPatch(createGame(2), {
			position: 11,
			heldCards: [ESCAPE_THRUSTERS_ID],
		});
		const { state: next, result } = rollDiceAndMove(state, () => [1, 2]);
		expect(result.finalPosition).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.heldCards).toEqual([]);
	});

	it("does not mutate the input state", () => {
		const state = stateWithDeck("anomaly", ["solar-flare"], []);
		const before = JSON.stringify(state);
		drawCard(state, 0, "anomaly");
		expect(JSON.stringify(state)).toBe(before);
	});
});
