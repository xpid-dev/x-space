import { describe, expect, it } from "vitest";
import { ANOMALY_DECK, CARDS, ESCAPE_THRUSTER_ID, TRANSMISSION_DECK } from "./card-data";
import {
	BUYABLE_INDICES,
	drawAndApplyCard,
	shuffle,
	useEscapeThrusters,
	withForcedNextDraw,
} from "./cards";
import { createGame, DEFAULT_PLAYERS, endTurn, QUICK_START_DEALS, TURN_LIMIT_ROUNDS } from "./game";
import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "./movement";
import type { CardDeck, CardId, GameState, Ownership, PlayerState } from "./types";
import { DEFAULT_MODIFIERS } from "./types";

/** Deterministic rng for deck-order assertions. */
function seeded(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 4294967296;
		return s / 4294967296;
	};
}

/** Put a player at a space without touching the engine. */
function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra: Partial<PlayerState> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

/** Fresh 2P game with deep pockets so card payments never collide with debt logic. */
function fresh(): GameState {
	const state = createGame(2, seeded(7));
	return {
		...state,
		players: state.players.map((p) => ({ ...p, credits: 100_000 })),
	};
}

/** Force `cardId` to the top of `deck` and draw it for the active player. */
function draw(state: GameState, deck: CardDeck, cardId: CardId) {
	return drawAndApplyCard(withForcedNextDraw(state, deck, cardId), deck, seeded(1));
}

describe("card registry", () => {
	it("defines 12–16 cards per deck with unique ids", () => {
		expect(ANOMALY_DECK.length).toBeGreaterThanOrEqual(12);
		expect(ANOMALY_DECK.length).toBeLessThanOrEqual(16);
		expect(TRANSMISSION_DECK.length).toBeGreaterThanOrEqual(12);
		expect(TRANSMISSION_DECK.length).toBeLessThanOrEqual(16);
		const all = [...ANOMALY_DECK, ...TRANSMISSION_DECK];
		expect(new Set(all).size).toBe(all.length);
		for (const id of all) {
			expect(CARDS[id]).toBeDefined();
			expect(CARDS[id].name.length).toBeGreaterThan(0);
		}
	});

	it("holds exactly one Escape Thrusters card in the transmission deck", () => {
		expect(TRANSMISSION_DECK).toContain(ESCAPE_THRUSTER_ID);
		expect(CARDS[ESCAPE_THRUSTER_ID].effect.kind).toBe("escape-thruster");
	});
});

describe("shuffle & deck cycling", () => {
	it("is deterministic for a fixed seed and preserves the card set", () => {
		const a = shuffle(["x", "y", "z", "w"], seeded(42));
		const b = shuffle(["x", "y", "z", "w"], seeded(42));
		expect(a).toEqual(b);
		expect([...a].sort()).toEqual(["w", "x", "y", "z"]);
	});

	it("never repeats a card until the deck is exhausted, then reshuffles", () => {
		let state = fresh();
		const seen = new Set<CardId>();
		const deckSize = ANOMALY_DECK.length;
		// Draw the whole deck: every card distinct while cycling.
		for (let i = 0; i < deckSize; i += 1) {
			const res = drawAndApplyCard(state, "anomaly", seeded(11 + i));
			const first = res.events[0];
			expect(first.type).toBe("card-drawn");
			if (first.type !== "card-drawn") continue;
			expect(seen.has(first.cardId)).toBe(false); // no repeats while cycling
			seen.add(first.cardId);
			state = res.state;
		}
		expect(seen.size).toBe(deckSize);
		expect(state.decks.anomaly.draw).toHaveLength(0);
		// Next draw reshuffles the discard: the deck survives indefinitely.
		const again = drawAndApplyCard(state, "anomaly", seeded(99));
		expect(again.events.some((e) => e.type === "card-drawn")).toBe(true);
	});
});

describe("card effects", () => {
	it("Gravity Surge teleports to the Black Hole and traps", () => {
		const state = place(fresh(), "p1", 4);
		const { state: after, events } = draw(state, "anomaly", "anomaly-gravity-surge");
		const p1 = after.players.find((p) => p.id === "p1");
		expect(p1?.pos).toBe(BLACK_HOLE_INDEX);
		expect(p1?.inBlackHole).toBe(true);
		expect(events.some((e) => e.type === "trapped")).toBe(true);
	});

	it("Hyperjump teleports to the Moon without the Mission Grant", () => {
		const state = place(fresh(), "p1", 25);
		const credits = state.players.find((p) => p.id === "p1")?.credits ?? 0;
		const { state: after } = draw(state, "anomaly", "anomaly-hyperjump");
		const p1 = after.players.find((p) => p.id === "p1");
		expect(p1?.pos).toBe(27);
		expect(p1?.credits).toBe(credits); // teleport never pays Earth
	});

	it("Hyperjump landing on an owned Moon charges rent", () => {
		const state = own(place(fresh(), "p1", 25), 27, "p2");
		const { state: after, events } = draw(state, "anomaly", "anomaly-hyperjump");
		expect(events.some((e) => e.type === "rent-charged")).toBe(true);
		const p1 = after.players.find((p) => p.id === "p1");
		const p2 = after.players.find((p) => p.id === "p2");
		expect(p1?.credits).toBe(100_000 - 60); // Moon base rent = 600/10
		expect(p2?.credits).toBe(100_000 + 60);
	});

	it("Unstable Rift warps once (no chained warp) and pays no grant", () => {
		const state = place(fresh(), "p1", 25);
		const { state: after, events } = draw(state, "anomaly", "anomaly-unstable-rift");
		const p1 = after.players.find((p) => p.id === "p1");
		// Rift moves to Alpha (7); landing there warps to Beta (21) — one hop only.
		expect(p1?.pos).toBe(WORMHOLE_BETA_INDEX);
		expect(p1?.pos).not.toBe(WORMHOLE_ALPHA_INDEX);
		expect(events.filter((e) => e.type === "warped")).toHaveLength(1);
		expect(events.some((e) => e.type === "earth-grant")).toBe(false); // 7 → 21 does not wrap
	});

	it("Solar Sail advances forward and collects the Earth grant on the wrap", () => {
		const state = place(fresh(), "p1", 25);
		const before = state.players.find((p) => p.id === "p1")?.credits ?? 0;
		const { state: after, events } = draw(state, "anomaly", "anomaly-solar-sail");
		const p1 = after.players.find((p) => p.id === "p1");
		expect(p1?.pos).toBe(2); // 25 + 5 → 30 → wraps to 2
		expect(p1?.credits).toBe(before + 200);
		expect(events.some((e) => e.type === "earth-grant")).toBe(true);
	});

	it("Asteroid Field retreats and never pays the grant", () => {
		const state = place(fresh(), "p1", 2);
		const before = state.players.find((p) => p.id === "p1")?.credits ?? 0;
		const { state: after } = draw(state, "anomaly", "anomaly-asteroid-field");
		const p1 = after.players.find((p) => p.id === "p1");
		expect(p1?.pos).toBe(27); // 2 - 3 → -1 → wraps to 27 (the Moon)
		expect(p1?.credits).toBe(before); // retreat never pays Earth
	});

	it("pay effects debit credits; unpayable fees create card debt", () => {
		const rich = fresh();
		const before = rich.players.find((p) => p.id === "p1")?.credits ?? 0;
		const paid = draw(rich, "anomaly", "anomaly-ion-storm"); // pay 75
		expect(paid.state.players.find((p) => p.id === "p1")?.credits).toBe(before - 75);

		const poor = place(fresh(), "p1", 18, { credits: 30 });
		const res = draw(poor, "anomaly", "anomaly-antimatter-cascade"); // pay 200
		expect(res.state.pendingDebt).not.toBeNull();
		expect(res.state.pendingDebt?.amount).toBe(200);
		expect(res.events.some((e) => e.type === "debt-created")).toBe(true);
	});

	it("Solar Flare scales with owned outposts", () => {
		let state = own(fresh(), 1, "p1", { outposts: 2 });
		state = own(state, 2, "p1", { outposts: 1 });
		const before = state.players.find((p) => p.id === "p1")?.credits ?? 0;
		const { state: after } = draw(state, "anomaly", "anomaly-solar-flare"); // 25 × 3 outposts
		expect(after.players.find((p) => p.id === "p1")?.credits).toBe(before - 75);
	});

	it("Escape Thrusters leave the deck for the hand and escape the Black Hole free", () => {
		let state = place(fresh(), "p1", BLACK_HOLE_INDEX);
		state = {
			...state,
			players: state.players.map((p) => (p.id === "p1" ? { ...p, inBlackHole: true } : p)),
		};
		const drawn = draw(state, "transmission", ESCAPE_THRUSTER_ID);
		expect(drawn.state.players.find((p) => p.id === "p1")?.heldCards).toContain(ESCAPE_THRUSTER_ID);
		expect(drawn.state.decks.transmission.discard).not.toContain(ESCAPE_THRUSTER_ID);

		const escaped = useEscapeThrusters(drawn.state);
		const p1 = escaped.state.players.find((p) => p.id === "p1");
		expect(p1?.inBlackHole).toBe(false);
		expect(p1?.heldCards).not.toContain(ESCAPE_THRUSTER_ID); // consumed
		expect(escaped.events.some((e) => e.type === "escaped" && e.via === "thrusters")).toBe(true);
	});

	it("refuses to use thrusters when not trapped or not held", () => {
		const state = fresh();
		expect(() => useEscapeThrusters(state)).toThrow(/not trapped/);
		const trapped = place(fresh(), "p1", BLACK_HOLE_INDEX, { inBlackHole: true });
		expect(() => useEscapeThrusters(trapped)).toThrow(/no escape thrusters/);
	});

	it("is pure: the input state is never mutated", () => {
		const state = place(fresh(), "p1", 25);
		const snapshot = structuredClone(state);
		drawAndApplyCard(
			withForcedNextDraw(state, "anomaly", "anomaly-solar-sail"),
			"anomaly",
			seeded(2),
		);
		expect(state).toEqual(snapshot);
	});
});

describe("quick start", () => {
	const quickConfig = {
		players: DEFAULT_PLAYERS.slice(0, 2),
		modifiers: { ...DEFAULT_MODIFIERS, quickStart: true },
	};

	it("deals 2 distinct unowned properties per player, deterministically", () => {
		const a = createGame(quickConfig, seeded(5));
		const b = createGame(quickConfig, seeded(5));
		expect(a.ownership).toEqual(b.ownership);
		expect(Object.keys(a.ownership)).toHaveLength(2 * QUICK_START_DEALS);
		const indices = Object.keys(a.ownership).map(Number);
		expect(new Set(indices).size).toBe(indices.length); // no duplicates
		for (const index of indices) {
			expect(BUYABLE_INDICES).toContain(index); // planets and galaxies only
		}
		for (const p of a.players) {
			const count = Object.values(a.ownership).filter((o) => o.ownerId === p.id).length;
			expect(count).toBe(QUICK_START_DEALS);
		}
	});

	it("is off by default", () => {
		expect(createGame(2, seeded(5)).ownership).toEqual({});
	});
});

describe("turn limit", () => {
	it("finishes at the round cap with the richest net worth winning", () => {
		const base = createGame(2, seeded(3));
		expect(base.modifiers.turnLimit).toBe(false);
		expect(base.round).toBe(1);
		// p2 is richer: give p2 a property; two endTurns wrap the round past the cap.
		const state: GameState = {
			...own(base, 2, "p2"),
			modifiers: { ...base.modifiers, turnLimit: true },
			round: TURN_LIMIT_ROUNDS,
		};
		const s = endTurn(state).state; // p1 → p2 (round stays 20)
		expect(s.round).toBe(TURN_LIMIT_ROUNDS);
		const res = endTurn(s); // p2 → p1 wraps: round 21 → limit hits
		expect(res.state.round).toBe(TURN_LIMIT_ROUNDS + 1);
		expect(res.state.winnerId).toBe("p2");
		expect(res.state.endReason).toBe("turn-limit");
		expect(res.events.some((e) => e.type === "game-over")).toBe(true);
	});

	it("does not end early while the round cap is unmet", () => {
		const state: GameState = {
			...createGame(2, seeded(3)),
			modifiers: { quickStart: false, turnLimit: true, hostileTakeover: false },
			round: TURN_LIMIT_ROUNDS - 1,
		};
		const res = endTurn(state); // p1 → p2: no wrap, round unchanged
		expect(res.state.winnerId).toBeNull();
		expect(res.state.round).toBe(TURN_LIMIT_ROUNDS - 1);
	});
});
