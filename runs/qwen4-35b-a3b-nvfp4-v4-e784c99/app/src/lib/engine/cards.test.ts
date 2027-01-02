/**
 * M3 unit tests — interstellar card decks: catalog shape, seeded shuffling,
 * non-repeating cycling + reshuffle parity, every card effect, keepable
 * Escape Thrusters, fee/liquidation gates, and draw/commit idempotency.
 */
import { describe, expect, it } from "vitest";
import {
	applyCardEffect,
	commitPendingCard,
	createDeck,
	drawFromDeck,
	drawPendingCard,
	shuffleIds,
} from "./cards";
import { CARD_INDEX, CARDS, DECK_IDS, getCard } from "./cards-catalog";
import { createGame, resolveBlackHole } from "./game";
import type { CardDeck, DeckState, GameState, Player, TurnEvent } from "./types";

const rng0 = () => 0;

/** Places the active player on a ring index and opens the card phase. */
function atCardTile(state: GameState, pos: number): GameState {
	return {
		...state,
		phase: "awaitingCard",
		players: state.players.map((p, i) => (i === 0 ? { ...p, pos } : { ...p })),
	};
}

/** Seeds one deck's draw pile with explicit ids (deterministic draws). */
function stackDeck(state: GameState, deck: CardDeck, ids: readonly string[]): GameState {
	const piled: DeckState = { draw: [...ids], discard: [] };
	return { ...state, decks: { ...state.decks, [deck]: piled } };
}

/** Draw + commit in one step (the store's two-call contract). */
function drawAndCommit(state: GameState): GameState {
	return commitPendingCard(drawPendingCard(state, rng0).state).state;
}

describe("card catalog", () => {
	it("holds 12–16 cards per deck with unique ids across both decks", () => {
		for (const deck of ["anomaly", "transmission"] as const) {
			const ids = DECK_IDS[deck];
			expect(ids.length).toBeGreaterThanOrEqual(12);
			expect(ids.length).toBeLessThanOrEqual(16);
			expect(new Set(ids).size).toBe(ids.length);
		}
		const allIds = CARDS.map((c) => c.id);
		expect(new Set(allIds).size).toBe(allIds.length);
		expect(CARDS.every((c) => c.title.length > 0 && c.dispatch.length > 0)).toBe(true);
	});

	it("keeps every effect kind well-formed", () => {
		for (const card of CARDS) {
			switch (card.effect.kind) {
				case "moveTo":
				case "advanceTo":
					expect(card.effect.tile).toBeGreaterThanOrEqual(0);
					expect(card.effect.tile).toBeLessThan(28);
					break;
				case "advance":
				case "retreat":
					expect(card.effect.steps).toBeGreaterThan(0);
					break;
				case "collect":
				case "pay":
					expect(card.effect.amount).toBeGreaterThan(0);
					break;
				case "payPerOutpost":
				case "payPerProperty":
					expect(card.effect.rate).toBeGreaterThan(0);
					break;
				case "keepThruster":
					break;
			}
		}
		expect(getCard("escape-thrusters").effect.kind).toBe("keepThruster");
		expect(CARD_INDEX["gravity-surge"]).toBeDefined();
	});
});

describe("deck shuffling & cycling", () => {
	it("shuffles deterministically from the injected rng", () => {
		const a = shuffleIds(DECK_IDS.anomaly, () => 0.42);
		const b = shuffleIds(DECK_IDS.anomaly, () => 0.42);
		expect(a).toEqual(b);
		// A different stream must not reproduce the identity order.
		expect(a).not.toEqual([...DECK_IDS.anomaly]);
		expect([...a].sort()).toEqual([...DECK_IDS.anomaly].sort());
	});

	it("never repeats a card until the draw pile is exhausted", () => {
		const deck = createDeck(DECK_IDS.transmission, rng0);
		const seen: string[] = [];
		let current = deck;
		for (let i = 0; i < DECK_IDS.transmission.length; i += 1) {
			const drawn = drawFromDeck(current, rng0);
			seen.push(drawn.cardId);
			current = drawn.deck;
		}
		expect(new Set(seen).size).toBe(seen.length);
		expect(current.draw).toHaveLength(0);
	});

	it("reshuffles the discard when the draw empties, preserving the multiset", () => {
		const ids = DECK_IDS.anomaly;
		// Discard-first state (as the commit path leaves it): the next draw
		// must reshuffle rather than throw.
		const drained: DeckState = { draw: [], discard: [...ids] };
		const reshuffled = drawFromDeck(drained, rng0);
		expect(reshuffled.reshuffled).toBe(true);
		expect(reshuffled.deck.draw).toHaveLength(ids.length - 1);
		expect(reshuffled.deck.discard).toHaveLength(0);
		const multiset = [reshuffled.cardId, ...reshuffled.deck.draw].sort();
		expect(multiset).toEqual([...ids].sort());
	});

	it("throws when both piles are empty", () => {
		expect(() => drawFromDeck({ draw: [], discard: [] }, rng0)).toThrow();
	});
});

describe("card effects", () => {
	it("Gravity Surge pulls the ship into the Black Hole and captures it", () => {
		const state = atCardTile(stackDeck(createGame(2), "anomaly", ["gravity-surge"]), 4);
		const settled = drawAndCommit(state);
		const p0 = settled.players[0];
		expect(p0?.pos).toBe(14);
		expect(p0?.inBlackHole).toBe(true);
		expect(p0?.blackHoleTurns).toBe(0);
		// Capture opens the escape prompt — same contract as the roll path.
		expect(settled.phase).toBe("awaitingBlackHoleChoice");
		expect(settled.decks.anomaly.discard).toEqual(["gravity-surge"]);
	});

	it("Hyperjump reaches The Moon without an Earth grant from a low sector", () => {
		const state = atCardTile(stackDeck(createGame(2), "anomaly", ["hyperjump"]), 4);
		const settled = drawAndCommit(state);
		expect(settled.players[0]?.pos).toBe(27);
		expect(settled.players[0]?.credits).toBe(1500); // 4 → 27 never crosses Earth.
	});

	it("advance grants the Earth Mission Grant when it crosses Earth", () => {
		// Comet Sample Run from tile 25: 25 + 3 = 28 → lands on Earth with the grant.
		const state = atCardTile(stackDeck(createGame(2), "transmission", ["comet-sample"]), 25);
		const settled = drawAndCommit(state);
		expect(settled.players[0]?.pos).toBe(0);
		expect(settled.players[0]?.credits).toBe(1700);
	});

	it("retreat never grants when reversing past Earth", () => {
		// Direct interpreter check: a hypothetical position behind Earth retreats
		// past 0 without paying the grant (unreachable from real card tiles).
		const base = createGame(2);
		const first = base.players[0];
		const second = base.players[1];
		if (!first || !second) throw new Error("no players");
		const player: Player = { ...first, pos: 1 };
		const work: { players: Player[]; log: string[]; events: TurnEvent[]; debt: number | null } = {
			players: [player, { ...second }],
			log: [],
			events: [],
			debt: null,
		};
		applyCardEffect(getCard("debris-drag"), player, work, base);
		expect(player.pos).toBe(27);
		expect(player.credits).toBe(1500);
		expect(work.events.some((e) => e.type === "earthGrant")).toBe(false);
	});

	it("collect and pay move credits by the printed amount", () => {
		const gain = atCardTile(stackDeck(createGame(2), "transmission", ["mining-dividend"]), 11);
		expect(drawAndCommit(gain).players[0]?.credits).toBe(1600);
		const loss = atCardTile(stackDeck(createGame(2), "transmission", ["hull-repair"]), 11);
		expect(drawAndCommit(loss).players[0]?.credits).toBe(1450);
	});

	it("per-outpost and per-sector fees scale with holdings", () => {
		const base = createGame(2);
		const withOutposts: GameState = {
			...base,
			ownership: { 2: { ownerId: 0, outposts: 2, starbase: false, mortgaged: false } },
		};
		const flare = atCardTile(stackDeck(withOutposts, "anomaly", ["solar-flare"]), 4);
		// 2 outposts × 25 CR.
		expect(drawAndCommit(flare).players[0]?.credits).toBe(1450);
		const ransom = atCardTile(
			stackDeck(
				{
					...base,
					ownership: {
						2: { ownerId: 0, outposts: 0, starbase: false, mortgaged: false },
						3: { ownerId: 0, outposts: 0, starbase: false, mortgaged: false },
					},
				},
				"anomaly",
				["pirate-ransom"],
			),
			4,
		);
		// 2 sectors × 15 CR.
		expect(drawAndCommit(ransom).players[0]?.credits).toBe(1470);
	});

	it("zero-unit fees charge nothing", () => {
		const flare = atCardTile(stackDeck(createGame(2), "anomaly", ["solar-flare"]), 4);
		const settled = drawAndCommit(flare);
		expect(settled.players[0]?.credits).toBe(1500);
		expect(settled.phase).toBe("rolling");
	});

	it("unaffordable fees open liquidation with no creditor", () => {
		const poor: GameState = {
			...createGame(2),
			players: createGame(2).players.map((p, i) => (i === 0 ? { ...p, credits: 10 } : { ...p })),
		};
		const storm = atCardTile(stackDeck(poor, "anomaly", ["ion-storm"]), 4);
		const settled = drawAndCommit(storm);
		expect(settled.phase).toBe("awaitingLiquidation");
		expect(settled.debt).toBe(75);
		expect(settled.creditorId).toBeNull();
		expect(settled.players[0]?.credits).toBe(10); // never negative.
	});

	it("card movement never chains rent or purchase resolution", () => {
		// Comet Ride from tile 18 → 22 (Pluto), enemy-owned: no rent, no buy.
		const rival: GameState = {
			...createGame(2),
			ownership: { 22: { ownerId: 1, outposts: 0, starbase: false, mortgaged: false } },
		};
		const ride = atCardTile(stackDeck(rival, "anomaly", ["comet-ride"]), 18);
		const settled = drawAndCommit(ride);
		expect(settled.players[0]?.pos).toBe(22);
		expect(settled.players[0]?.credits).toBe(1500);
		expect(settled.players[1]?.credits).toBe(1500);
		expect(settled.phase).toBe("rolling");
	});
});

describe("Escape Thrusters (keepable card)", () => {
	it("keeps the card out of the pile and increments the held count", () => {
		const state = atCardTile(stackDeck(createGame(2), "transmission", ["escape-thrusters"]), 11);
		const settled = drawAndCommit(state);
		expect(settled.players[0]?.escapeThrusters).toBe(1);
		expect(settled.decks.transmission.draw).toHaveLength(0);
		expect(settled.decks.transmission.discard).toHaveLength(0); // left the pile entirely.
	});

	it("fires for a free Black Hole escape that moves by the pending roll", () => {
		const base = createGame(2);
		const trapped: GameState = {
			...base,
			phase: "awaitingBlackHoleChoice",
			lastRoll: { d1: 2, d2: 3 },
			players: base.players.map((p, i) =>
				i === 0 ? { ...p, pos: 14, inBlackHole: true, escapeThrusters: 1 } : { ...p },
			),
		};
		const outcome = resolveBlackHole(trapped, "thruster");
		expect(outcome.state.players[0]?.escapeThrusters).toBe(0);
		expect(outcome.state.players[0]?.inBlackHole).toBe(false);
		expect(outcome.state.players[0]?.pos).toBe(19); // 14 + 5.
		expect(outcome.state.players[0]?.credits).toBe(1500); // free.
		expect(outcome.events).toContainEqual({ type: "escape", mode: "thruster" });
	});

	it("refuses to fire without a held thruster", () => {
		const base = createGame(2);
		const trapped: GameState = {
			...base,
			phase: "awaitingBlackHoleChoice",
			lastRoll: { d1: 2, d2: 3 },
			players: base.players.map((p, i) =>
				i === 0 ? { ...p, pos: 14, inBlackHole: true, escapeThrusters: 0 } : { ...p },
			),
		};
		expect(() => resolveBlackHole(trapped, "thruster")).toThrow();
	});
});

describe("draw/commit contract", () => {
	it("draws exactly once per landing and commits exactly once", () => {
		const state = atCardTile(stackDeck(createGame(2), "anomaly", ["ion-drift"]), 4);
		const drawn = drawPendingCard(state, rng0);
		expect(drawn.state.pendingCard).toBe("ion-drift");
		expect(() => drawPendingCard(drawn.state, rng0)).toThrow();
		const committed = commitPendingCard(drawn.state);
		expect(committed.state.pendingCard).toBeNull();
		expect(() => commitPendingCard(committed.state)).toThrow();
	});

	it("rejects draws outside the card phase and commits without a reveal", () => {
		expect(() => drawPendingCard(createGame(2), rng0)).toThrow();
		expect(() => commitPendingCard(createGame(2))).toThrow();
	});

	it("files drawn cards to the discard for later reshuffle", () => {
		const state = atCardTile(stackDeck(createGame(2), "transmission", ["solar-tax"]), 25);
		const settled = drawAndCommit(state);
		expect(settled.decks.transmission.discard).toEqual(["solar-tax"]);
		expect(settled.decks.transmission.draw).toHaveLength(0);
	});
});
