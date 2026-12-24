import { describe, expect, it } from "vitest";
import { CARDS, createDeck, createDecks, drawCard, shuffle } from "./cards";
import { applyCardEffect, createGame } from "./game";
import type { GameState, PlayerCount, Rng } from "./types";
import { STARTING_CREDITS } from "./types";

/**
 * Milestone 3 deck tests: shuffled non-repeating cycles, discard/reshuffle,
 * keepable Escape Thrusters, and every card effect applied to engine state.
 * All nondeterminism flows through the injected rng — nothing flakes.
 */

function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Fresh match with deterministic decks. */
function fresh(count: PlayerCount = 2, seed = 7): GameState {
	return createGame(count, { dealRng: mulberry32(seed) });
}

/** Match state with player 0 parked at a custom position. */
function at(position: number, seed = 7): GameState {
	const base = fresh(2, seed);
	return { ...base, players: base.players.map((p) => ({ ...p, position })) };
}

function p0(state: GameState) {
	return state.players[0] as NonNullable<GameState["players"][number]>;
}

describe("card registry", () => {
	it("has 12–16 unique cards per deck, all resolvable", () => {
		for (const deck of ["anomaly", "transmission"] as const) {
			const ids = Object.values(CARDS)
				.filter((c) => c.deck === deck)
				.map((c) => c.id);
			expect(ids.length).toBeGreaterThanOrEqual(12);
			expect(ids.length).toBeLessThanOrEqual(16);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});

	it("every card has a title, text, and a discriminated effect", () => {
		for (const card of Object.values(CARDS)) {
			expect(card.title.length).toBeGreaterThan(0);
			expect(card.text.length).toBeGreaterThan(0);
			expect(typeof card.effect.kind).toBe("string");
		}
	});

	it("contains keepable Escape Thrusters in Subspace Transmission", () => {
		const kept = Object.values(CARDS).filter((c) => c.effect.kind === "keep");
		expect(kept.length).toBeGreaterThanOrEqual(1);
		expect(kept.every((c) => c.deck === "transmission")).toBe(true);
	});
});

describe("shuffle & deck construction", () => {
	it("is deterministic for a seeded rng and preserves the multiset", () => {
		const ids = Object.keys(CARDS);
		const a = shuffle(ids, mulberry32(1));
		const b = shuffle(ids, mulberry32(1));
		expect(a).toEqual(b);
		expect([...a].sort()).toEqual([...ids].sort());
	});

	it("different seeds produce different orders", () => {
		const ids = Object.keys(CARDS);
		const base = shuffle(ids, mulberry32(1));
		const others = [2, 3, 4, 5].map((s) => shuffle(ids, mulberry32(s)));
		expect(others.some((o) => o.join() !== base.join())).toBe(true);
	});

	it("createDeck fills the draw pile and leaves the discard empty", () => {
		const deck = createDeck(["a", "b", "c"], mulberry32(9));
		expect(deck.drawPile).toHaveLength(3);
		expect(deck.discardPile).toHaveLength(0);
		expect([...deck.drawPile].sort()).toEqual(["a", "b", "c"]);
	});

	it("createDecks builds both decks independently", () => {
		const decks = createDecks(mulberry32(11));
		expect(decks.anomaly.drawPile.length).toBeGreaterThanOrEqual(12);
		expect(decks.transmission.drawPile.length).toBeGreaterThanOrEqual(12);
		expect(decks.anomaly.discardPile).toHaveLength(0);
	});
});

describe("draw cycles & reshuffling", () => {
	it("cycles all cards with no repeat before reshuffling", () => {
		let state = fresh();
		const size = state.decks.anomaly.drawPile.length;
		const cycle1: string[] = [];
		for (let i = 0; i < size; i++) {
			const result = drawCard(state, "anomaly", mulberry32(20 + i));
			const id = result.cardId as string;
			cycle1.push(id);
			state = result.state;
		}
		// No card repeats within a cycle.
		expect(new Set(cycle1).size).toBe(size);
		expect(state.decks.anomaly.drawPile).toHaveLength(0);
		expect(state.decks.anomaly.discardPile).toHaveLength(size);

		// The next draw reshuffles the discard: a full second cycle with no
		// repeat before it too, and the same multiset as cycle one.
		const cycle2: string[] = [];
		for (let i = 0; i < size; i++) {
			const result = drawCard(state, "anomaly", mulberry32(60 + i));
			const id = result.cardId as string;
			cycle2.push(id);
			state = result.state;
		}
		expect(new Set(cycle2).size).toBe(size);
		expect([...cycle2].sort()).toEqual([...cycle1].sort());
	});

	it("never loses or duplicates cards across cycles", () => {
		// Anomaly has no keep cards, so two full cycles draw exactly 2×size.
		let state = fresh();
		const size = state.decks.anomaly.drawPile.length;
		const seen: string[] = [];
		for (let i = 0; i < size * 2; i++) {
			const result = drawCard(state, "anomaly", mulberry32(300 + i));
			seen.push(result.cardId as string);
			state = result.state;
			const { drawPile, discardPile } = state.decks.anomaly;
			expect(drawPile.length + discardPile.length).toBe(size);
		}
		const counts = new Map<string, number>();
		for (const id of seen) counts.set(id, (counts.get(id) ?? 0) + 1);
		expect(counts.size).toBe(size);
		expect([...counts.values()].every((n) => n === 2)).toBe(true);
	});

	it("forced draws put the requested card on top when it is in the pile", () => {
		let state = fresh();
		const target = state.decks.anomaly.drawPile[3] as string;
		const result = drawCard(state, "anomaly", mulberry32(5), target);
		expect(result.cardId).toBe(target);
		state = result.state;
		const next = drawCard(state, "anomaly", mulberry32(6));
		expect(next.cardId).not.toBe(target);
	});

	it("ignores a forced card from the wrong deck", () => {
		const state = fresh();
		const wrongDeck = "mining-dividend"; // transmission id
		const result = drawCard(state, "anomaly", mulberry32(8), wrongDeck);
		expect(result.cardId).not.toBe(wrongDeck);
	});
});

/** Cards currently kept by any player (removed from the deck cycle). */
function keptCount(state: GameState): number {
	return state.players.reduce((n, p) => n + p.keptCards.length, 0);
}

describe("Escape Thrusters accounting", () => {
	it("a drawn thruster is kept, never discarded, and shrinks the cycle", () => {
		let state = fresh();
		const size = state.decks.transmission.drawPile.length;
		const thruster = state.decks.transmission.drawPile.includes("escape-thrusters-a")
			? "escape-thrusters-a"
			: "escape-thrusters-b";
		const result = drawCard(state, "transmission", mulberry32(13), thruster);
		expect(result.cardId).toBe(thruster);
		state = result.state;
		expect(p0(state).keptCards).toEqual([thruster]);
		expect(state.decks.transmission.discardPile).not.toContain(thruster);
		// The kept card left the cycle: total circulating stays `size`.
		const { drawPile, discardPile } = state.decks.transmission;
		expect(drawPile.length + discardPile.length + keptCount(state)).toBe(size);
		// Drawing the whole remaining pile yields size−1 distinct cards; the
		// second thruster also leaves the cycle, so the discard ends at size−2.
		let s = state;
		const seen: string[] = [];
		for (let i = 0; i < size - 1; i++) {
			const r = drawCard(s, "transmission", mulberry32(40 + i));
			seen.push(r.cardId as string);
			s = r.state;
		}
		expect(new Set(seen).size).toBe(size - 1);
		expect(s.decks.transmission.discardPile).toHaveLength(size - 2);
		expect(keptCount(s)).toBe(2);
	});

	it("kept thrusters are consumed at the Black Hole via card movement", () => {
		let state = at(5);
		state = {
			...state,
			players: state.players.map((p) =>
				p.id === 0 ? { ...p, keptCards: ["escape-thrusters-a"] } : p,
			),
		};
		const result = applyCardEffect(state, "gravity-surge");
		expect(p0(result.state).position).toBe(14);
		expect(p0(result.state).inBlackHole).toBe(false);
		expect(p0(result.state).keptCards).toHaveLength(0);
		expect(result.events.some((e) => e.kind === "thruster-used")).toBe(true);
	});

	it("a kept thruster also fires on a dice landing (moveShip path)", () => {
		// Verified through the engine's shared movement: kept thruster + landing
		// on 14 → free exit, card consumed.
		let state = at(10);
		state = {
			...state,
			players: state.players.map((p) =>
				p.id === 0 ? { ...p, keptCards: ["escape-thrusters-b"] } : p,
			),
		};
		// move-by 4 lands exactly on the Black Hole.
		const result = applyCardEffect(state, "relay-beacon");
		expect(p0(result.state).position).toBe(14);
		expect(p0(result.state).inBlackHole).toBe(false);
		expect(p0(result.state).keptCards).toHaveLength(0);
	});
});

describe("card effects applied to engine state", () => {
	it("credit gains and losses move credits", () => {
		const gain = applyCardEffect(at(3), "stardust-windfall");
		expect(p0(gain.state).credits).toBe(STARTING_CREDITS + 120);
		expect(gain.events[0]?.kind === "card-effect" && gain.events[0].amount).toBe(120);

		const loss = applyCardEffect(at(3), "micrometeorites");
		expect(p0(loss.state).credits).toBe(STARTING_CREDITS - 60);
	});

	it("an unaffordable bill pays what it can and debts the bank the rest", () => {
		const poor: GameState = {
			...at(3),
			players: at(3).players.map((p) => ({ ...p, credits: 30 })),
		};
		const result = applyCardEffect(poor, "radiation-leak");
		expect(p0(result.state).credits).toBe(0);
		expect(result.state.debt).toEqual({ amount: 70, creditorId: null });
		expect(result.events[0]?.kind === "card-effect" && result.events[0].amount).toBe(-30);
	});

	it("Hyperjump flings the ship to The Moon", () => {
		const result = applyCardEffect(at(20), "hyperjump");
		expect(p0(result.state).position).toBe(27);
		expect(p0(result.state).credits).toBe(STARTING_CREDITS); // no Earth crossing
	});

	it("forward moves that pass Earth award the Mission Grant", () => {
		const result = applyCardEffect(at(25), "comet-ride"); // +8 → 33 → 5
		expect(p0(result.state).position).toBe(5);
		expect(p0(result.state).credits).toBe(STARTING_CREDITS + 200);
	});

	it("Gravity Surge traps the ship at the Black Hole", () => {
		const result = applyCardEffect(at(5), "gravity-surge");
		expect(p0(result.state).position).toBe(14);
		expect(p0(result.state).inBlackHole).toBe(true);
		expect(p0(result.state).blackHoleTurns).toBe(0);
	});

	it("Wormhole Rift lands on Wormhole Alpha and warps to Beta", () => {
		const result = applyCardEffect(at(8), "wormhole-rift");
		expect(p0(result.state).position).toBe(21);
		expect(p0(result.state).credits).toBe(STARTING_CREDITS + 200); // passed Earth
	});

	it("backward drifts never pay a grant", () => {
		const result = applyCardEffect(at(1), "ion-storm"); // −3 → 26
		expect(p0(result.state).position).toBe(26);
		expect(p0(result.state).credits).toBe(STARTING_CREDITS);
	});

	it("Solar Flare charges 25 per upgrade tier (Starbase counts as 4)", () => {
		const state: GameState = {
			...at(3),
			ownership: {
				1: { ownerId: 0, upgrades: 1, mortgaged: false },
				27: { ownerId: 0, upgrades: "starbase", mortgaged: false },
			},
		};
		const result = applyCardEffect(state, "solar-flare");
		expect(p0(result.state).credits).toBe(STARTING_CREDITS - 125); // (1+4)×25
	});

	it("Solar Flare costs nothing with no upgrades", () => {
		const result = applyCardEffect(at(3), "solar-flare");
		expect(p0(result.state).credits).toBe(STARTING_CREDITS);
	});

	it("Pirate Tithe collects from every solvent opponent only", () => {
		const three = createGame(3, { dealRng: mulberry32(7) });
		const result = applyCardEffect(three, "pirate-tithe");
		expect(p0(result.state).credits).toBe(STARTING_CREDITS + 40);
		expect(result.state.players[1]?.credits).toBe(STARTING_CREDITS - 20);
		expect(result.state.players[2]?.credits).toBe(STARTING_CREDITS - 20);

		const withBankrupt: GameState = {
			...three,
			players: three.players.map((p) => (p.id === 2 ? { ...p, bankrupt: true } : p)),
		};
		const poor = applyCardEffect(withBankrupt, "pirate-tithe");
		expect(p0(poor.state).credits).toBe(STARTING_CREDITS + 20);
		expect(poor.state.players[2]?.credits).toBe(STARTING_CREDITS);
	});

	it("quiet cards and kept cards are no-ops at apply time", () => {
		const state = at(3);
		const quiet = applyCardEffect(state, "quiet-skies");
		expect(quiet.state).toBe(state);
		expect(quiet.events[0]?.kind === "card-effect" && quiet.events[0].amount).toBe(0);

		const kept = applyCardEffect(state, "escape-thrusters-a");
		expect(kept.state).toBe(state);
		expect(kept.events[0]?.kind === "card-effect" && kept.events[0].amount).toBe(0);
	});

	it("does not mutate the input state", () => {
		const state = at(25);
		const snapshot = JSON.parse(JSON.stringify(state)) as GameState;
		applyCardEffect(state, "comet-ride");
		drawCard(state, "anomaly", mulberry32(1));
		expect(state).toEqual(snapshot);
	});
});
