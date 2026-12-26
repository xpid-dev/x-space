import { describe, expect, it } from "vitest";
import { BOARD_INDEX_MAP } from "./board";
import {
	declareBankruptcy,
	netWorth,
	TAKEOVER_MULTIPLIER,
	takeoverPrice,
	takeoverProperty,
} from "./economy";
import { createGame, dealQuickStart, endTurn, STARTING_CREDITS, TURN_LIMIT_ROUNDS } from "./game";
import { createRng } from "./rng";
import type { GameState, PropertySpace } from "./types";

/** Property index helpers (ring order). */
const MARS = 5;
const URENAUS = 19;

function ownedState(
	playerCount: 2 | 3 | 4,
	ownership: Record<number, { ownerId: number; outposts: number; starbase: boolean }>,
	modifiers?: Partial<{ quickStart: boolean; turnLimit: boolean; hostileTakeover: boolean }>,
): GameState {
	const state = createGame(playerCount, { modifiers });
	return { ...state, ownership: { ...state.ownership, ...ownership } };
}

describe("Quick Start modifier", () => {
	it("deals 2 distinct unowned properties to each player in table order, logged per player", () => {
		const state = createGame(4, { modifiers: { quickStart: true } });
		const dealt = dealQuickStart(state, createRng(123));

		// 4 players × 2 properties = 8 unique properties.
		const owned = Object.values(dealt.ownership);
		expect(owned).toHaveLength(8);
		expect(new Set(owned.map((o) => o.ownerId)).size).toBe(4);
		const byOwner = new Map<number, number[]>();
		for (const [idx, o] of Object.entries(dealt.ownership)) {
			const list = byOwner.get(o.ownerId) ?? [];
			list.push(Number(idx));
			byOwner.set(o.ownerId, list);
		}
		for (const player of dealt.players) {
			expect(byOwner.get(player.id)).toHaveLength(2);
			// Each dealt space is a property, never occupied by another player.
			for (const idx of byOwner.get(player.id) ?? []) {
				expect(BOARD_INDEX_MAP.get(idx)?.type).toBe("property");
			}
		}
		expect(dealt.log.filter((e) => e.text.includes("Quick Start"))).toHaveLength(4);
		// No rent is charged and no move/animation state changes.
		for (const p of dealt.players) expect(p.credits).toBe(STARTING_CREDITS);
	});

	it("is deterministic for a given seed", () => {
		const first = dealQuickStart(createGame(2, { modifiers: { quickStart: true } }), createRng(77));
		const second = dealQuickStart(
			createGame(2, { modifiers: { quickStart: true } }),
			createRng(77),
		);
		expect(Object.keys(first.ownership)).toEqual(Object.keys(second.ownership));
		expect(JSON.stringify(first.ownership)).toBe(JSON.stringify(second.ownership));
	});

	it("never overlaps existing ownership (no double-deal)", () => {
		const base = ownedState(
			2,
			{ 5: { ownerId: 0, outposts: 0, starbase: false } },
			{
				quickStart: true,
			},
		);
		const dealt = dealQuickStart(base, createRng(7));
		// The pre-existing Mars remains owned by player 0; the deals go to other spaces.
		expect(dealt.ownership[5]?.ownerId).toBe(0);
		const marsEntries = Object.values(dealt.ownership).filter((o) => o.ownerId === 0);
		expect(marsEntries.length).toBeGreaterThanOrEqual(1);
	});
});

describe("Turn Limit modifier", () => {
	it("increments the round once per full table wrap", () => {
		const state = createGame(2, { modifiers: { turnLimit: true } });
		expect(state.round).toBe(1);
		// End P1's turn (no wrap: 0 → 1) — round stays 1.
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.round).toBe(1);
		// End P2's turn — wraps from 1 → 0 — round advances to 2.
		const wrap = endTurn(next);
		expect(wrap.currentPlayerIndex).toBe(0);
		expect(wrap.round).toBe(2);
	});

	it("ends the match after the round limit with the net-worth winner", () => {
		const state = createGame(2, {
			credits: [5000, 1000],
			modifiers: { turnLimit: true },
		});
		// Simulate the state right before the end-of-limit wrap.
		const atEdge: GameState = { ...state, round: TURN_LIMIT_ROUNDS, currentPlayerIndex: 1 };
		const result = endTurn(atEdge);
		expect(result.round).toBe(TURN_LIMIT_ROUNDS + 1);
		expect(result.winnerIndex).not.toBeNull();
		// P1 (5000) outranks P2 (1000).
		expect(result.winnerIndex).toBe(0);
		expect(result.log.at(-1)?.text).toContain("Turn limit reached");
	});

	it("breaks net-worth ties toward the lowest player index", () => {
		const state = createGame(2, {
			credits: [1000, 1000],
			modifiers: { turnLimit: true },
		});
		const atEdge: GameState = { ...state, round: TURN_LIMIT_ROUNDS, currentPlayerIndex: 1 };
		const result = endTurn(atEdge);
		expect(result.winnerIndex).toBe(0);
	});

	it("does not fire when the limit is off or the match is already over", () => {
		const off = createGame(2, { modifiers: { turnLimit: false } });
		const atEdge: GameState = { ...off, round: TURN_LIMIT_ROUNDS, currentPlayerIndex: 1 };
		expect(endTurn(atEdge).winnerIndex).toBeNull();
		const over: GameState = { ...atEdge, winnerIndex: 0 };
		expect(endTurn(over).winnerIndex).toBe(0); // terminal flag sticks
	});

	it("prefers a bankruptcy winner over the turn-limit winner", () => {
		const state = ownedState(
			2,
			{
				[MARS]: { ownerId: 0, outposts: 0, starbase: false },
			},
			{
				turnLimit: true,
			},
		);
		const bankrupt = declareBankruptcy(state, 1, 0);
		// P1 is the sole survivor — the bankruptcy winner must hold, regardless of round.
		expect(bankrupt.winnerIndex).toBe(0);
		const result = endTurn({ ...bankrupt, round: TURN_LIMIT_ROUNDS, currentPlayerIndex: 1 });
		expect(result.winnerIndex).toBe(0);
		expect(result.log.map((e) => e.text).join("\n")).not.toContain("Turn limit reached");
	});
});

describe("netWorth", () => {
	it("sums credits + buy price + outpost/starbase upgrade costs", () => {
		const state = ownedState(2, {
			[MARS]: { ownerId: 0, outposts: 2, starbase: false },
		});
		const worth = netWorth(state, 0);
		const space = BOARD_INDEX_MAP.get(MARS);
		if (space?.type !== "property") throw new Error("fixture");
		const outpostCost = Math.max(5, Math.round((space.basePrice * 0.35) / 5) * 5);
		const expected = STARTING_CREDITS + space.basePrice + 2 * outpostCost;
		expect(worth).toBe(expected);
	});

	it("counts a starbase instead of outposts, and a galaxy buy price in full", () => {
		const state = ownedState(2, {
			[URENAUS]: { ownerId: 0, outposts: 0, starbase: true },
			3: { ownerId: 0, outposts: 0, starbase: false }, // Andromeda galaxy
		});
		const worth = netWorth(state, 0);
		const space = BOARD_INDEX_MAP.get(URENAUS);
		if (space?.type !== "property") throw new Error("fixture");
		const starbaseCost = Math.max(5, Math.round((space.basePrice * 1.6) / 5) * 5);
		// Starbase replaced outposts: only the starbase cost counts on this space.
		const expected = STARTING_CREDITS + space.basePrice + starbaseCost + 300;
		expect(worth).toBe(expected);
	});

	it("returns -1 for a bankrupt player", () => {
		const state = ownedState(2, {});
		const bankrupt: GameState = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, bankrupt: true } : p)),
		};
		expect(netWorth(bankrupt, 0)).toBe(-1);
	});
});

describe("Hostile Takeover modifier", () => {
	it("transfers a property owned by an opponent for 2× base price, paying the holder", () => {
		const state = ownedState(
			2,
			{
				[MARS]: { ownerId: 1, outposts: 0, starbase: false },
			},
			{
				hostileTakeover: true,
			},
		);
		// Player 0 holds 1000 CR — affords 2× 150 = 300.
		const space = BOARD_INDEX_MAP.get(MARS) as PropertySpace;
		const price = takeoverPrice(space);
		const result = takeoverProperty(state, MARS, 0);
		expect(result.ownership[MARS]?.ownerId).toBe(0);
		expect(result.players[0].credits).toBe(STARTING_CREDITS - price);
		expect(result.players[1].credits).toBe(STARTING_CREDITS + price);
		expect(result.log.at(-1)?.text).toContain("took over");
	});

	it("is a no-op for a space the taker owns, an unowned space, or an upgraded one", () => {
		const self = ownedState(
			2,
			{
				[MARS]: { ownerId: 0, outposts: 0, starbase: false },
			},
			{ hostileTakeover: true },
		);
		expect(takeoverProperty(self, MARS, 0)).toBe(self);

		const unowned = ownedState(2, {}, { hostileTakeover: true });
		expect(takeoverProperty(unowned, MARS, 0)).toBe(unowned);

		const upgraded = ownedState(
			2,
			{
				[MARS]: { ownerId: 1, outposts: 1, starbase: false },
			},
			{ hostileTakeover: true },
		);
		expect(takeoverProperty(upgraded, MARS, 0)).toBe(upgraded);

		const starbase = ownedState(
			2,
			{
				[MARS]: { ownerId: 1, outposts: 0, starbase: true },
			},
			{ hostileTakeover: true },
		);
		expect(takeoverProperty(starbase, MARS, 0)).toBe(starbase);
	});

	it("is a no-op when the modifier is off, the space is a galaxy, or the taker cannot afford 2×", () => {
		const off = ownedState(
			2,
			{
				[MARS]: { ownerId: 1, outposts: 0, starbase: false },
			},
			{},
		);
		expect(takeoverProperty(off, MARS, 0)).toBe(off);

		const galaxy = ownedState(
			2,
			{
				3: { ownerId: 1, outposts: 0, starbase: false },
			},
			{ hostileTakeover: true },
		);
		expect(takeoverProperty(galaxy, 3, 0)).toBe(galaxy);

		const poor: GameState = {
			...off,
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: true },
		};
		const poorPlayer: GameState = {
			...poor,
			players: poor.players.map((p) => (p.id === 0 ? { ...p, credits: 10 } : p)),
		};
		expect(takeoverProperty(poorPlayer, MARS, 0)).toBe(poorPlayer);
	});

	it("price is 2× base price (documented modifier rule)", () => {
		const space = BOARD_INDEX_MAP.get(MARS) as PropertySpace;
		expect(takeoverPrice(space)).toBe(space.basePrice * TAKEOVER_MULTIPLIER);
	});
});
