import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	createGame,
	diceTotal,
	EARTH_INDEX,
	EARTH_PAYOUT,
	endTurn,
	FUEL_COST,
	isDoubles,
	type PlayerCount,
	payFuel,
	randomDice,
	rollDiceAndMove,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./game";
import type { DiceRoll, GameState, PlayerState } from "./types";

/** Put a player at a space (and optionally trapped) without touching the engine. */
function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra?: Partial<PlayerState>,
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function player(state: GameState, id: string): PlayerState {
	const found = state.players.find((p) => p.id === id);
	if (!found) throw new Error(`missing player ${id}`);
	return found;
}

const EVENT_TYPES = (events: readonly { type: string }[]) => events.map((e) => e.type);

describe("createGame", () => {
	it.each([2, 3, 4] satisfies PlayerCount[])("starts a %i-player match at Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnCount).toBe(0);
		expect(state.dice).toBeNull();
		for (const p of state.players) {
			expect(p.pos).toBe(EARTH_INDEX);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
			expect(p.bankrupt).toBe(false);
		}
		expect(state.ownership).toEqual({});
		expect(state.pendingDebt).toBeNull();
		expect(state.winnerId).toBeNull();
		expect(new Set(state.players.map((p) => p.id)).size).toBe(count);
		expect(new Set(state.players.map((p) => p.colorIndex)).size).toBe(count);
	});
});

describe("endTurn rotation", () => {
	it.each([
		[2, [0, 1, 0, 1]],
		[3, [0, 1, 2, 0]],
		[4, [0, 1, 2, 3, 0]],
	])("rotates %i players through %j", (count, expected) => {
		let state = createGame(count as PlayerCount);
		const seen: number[] = [];
		for (let i = 0; i < expected.length; i += 1) {
			seen.push(state.currentPlayerIndex);
			state = endTurn(state).state;
		}
		expect(seen).toEqual(expected);
		expect(state.turnCount).toBe(expected.length);
	});
});

describe("movement", () => {
	it("advances clockwise and records dice + moved events", () => {
		const state = createGame(2);
		const { state: next, events } = rollDiceAndMove(state, [2, 3]);
		expect(player(next, "p1").pos).toBe(5);
		expect(next.dice).toEqual([2, 3]);
		expect(EVENT_TYPES(events)).toEqual(["rolled", "moved"]);
		expect(events[1]).toMatchObject({ type: "moved", playerId: "p1", from: 0, to: 5 });
	});

	it("wraps from 26 to 5 and pays the Earth grant", () => {
		const state = place(createGame(2), "p1", 26);
		const { state: next, events } = rollDiceAndMove(state, [3, 4]);
		expect(player(next, "p1").pos).toBe(5);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
		expect(events.map((e) => e.type)).toContain("earth-grant");
	});

	it("pays the Earth grant when landing exactly on 0", () => {
		const state = place(createGame(2), "p1", 26);
		const { state: next } = rollDiceAndMove(state, [1, 1]);
		expect(player(next, "p1").pos).toBe(0);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
	});

	it("never pays Earth for passing a wormhole or the Black Hole", () => {
		// Passing 7 (Wormhole Alpha) must NOT warp; passing 14 must NOT trap.
		const state = place(createGame(2), "p1", 5);
		const { state: next } = rollDiceAndMove(state, [2, 4]); // 5 + 6 = 11
		expect(player(next, "p1").pos).toBe(11);
		expect(player(next, "p1").inBlackHole).toBe(false);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS);
	});
});

describe("wormholes", () => {
	it("warps Alpha (7) forward to Beta (21) with no Earth payout", () => {
		const state = place(createGame(2), "p1", 5);
		const { state: next, events } = rollDiceAndMove(state, [1, 1]); // lands on 7
		expect(player(next, "p1").pos).toBe(WORMHOLE_BETA_INDEX);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS);
		expect(events.some((e) => e.type === "warped")).toBe(true);
		expect(events.some((e) => e.type === "earth-grant")).toBe(false);
	});

	it("warps Beta (21) forward to Alpha (7) and pays the Earth grant", () => {
		const state = place(createGame(2), "p1", 19);
		const { state: next, events } = rollDiceAndMove(state, [1, 1]); // lands on 21
		expect(player(next, "p1").pos).toBe(WORMHOLE_ALPHA_INDEX);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
		expect(EVENT_TYPES(events)).toContain("earth-grant");
	});

	it("never chains warps: a warp landing on the other wormhole is final", () => {
		// 7 → 21 via warp; 21 must not immediately warp back to 7.
		const state = place(createGame(2), "p1", 5);
		const { state: next } = rollDiceAndMove(state, [1, 1]); // 5 + 2 = 7 → warp → 21
		expect(player(next, "p1").pos).toBe(WORMHOLE_BETA_INDEX);
	});

	it("does not trap or warp when merely passing corners", () => {
		const state = place(createGame(2), "p1", 18);
		const { state: next } = rollDiceAndMove(state, [2, 2]); // 18 + 4 = 22, passes 21
		expect(player(next, "p1").pos).toBe(22);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS);
	});
});

describe("black hole", () => {
	it("traps on landing with blackHoleTurns = 0 (landing roll does not count)", () => {
		const state = place(createGame(2), "p1", 12);
		const { state: next, events } = rollDiceAndMove(state, [1, 1]); // 12 + 2 = 14
		const p = player(next, "p1");
		expect(p.pos).toBe(BLACK_HOLE_INDEX);
		expect(p.inBlackHole).toBe(true);
		expect(p.blackHoleTurns).toBe(0);
		expect(EVENT_TYPES(events)).toContain("trapped");
	});

	it(`counts non-doubles trapped turns up to the release ceiling`, () => {
		let state = place(createGame(2), "p1", BLACK_HOLE_INDEX, {
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		state = rollDiceAndMove(state, [2, 3]).state; // trapped turn 1
		expect(player(state, "p1").blackHoleTurns).toBe(1);
		expect(player(state, "p1").inBlackHole).toBe(true);
		expect(player(state, "p1").credits).toBe(STARTING_CREDITS);

		state = rollDiceAndMove(state, [1, 2]).state; // trapped turn 2
		expect(player(state, "p1").blackHoleTurns).toBe(2);
		expect(player(state, "p1").inBlackHole).toBe(true);
		expect(player(state, "p1").pos).toBe(BLACK_HOLE_INDEX);
	});

	it("auto-pays fuel and releases in place on the 3rd trapped turn", () => {
		let state = place(createGame(2), "p1", BLACK_HOLE_INDEX, {
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		state = rollDiceAndMove(state, [2, 3]).state; // turn 1
		state = rollDiceAndMove(state, [1, 2]).state; // turn 2
		const { state: next, events } = rollDiceAndMove(state, [3, 5]); // turn 3, non-doubles
		const p = player(next, "p1");
		expect(p.inBlackHole).toBe(false);
		expect(p.blackHoleTurns).toBe(0);
		expect(p.pos).toBe(BLACK_HOLE_INDEX);
		expect(p.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(EVENT_TYPES(events)).toEqual(["rolled", "fuel-paid", "escaped"]);
		expect(events[2]).toMatchObject({ type: "escaped", via: "auto" });
	});

	it("releases and moves on doubles", () => {
		const state = place(createGame(2), "p1", BLACK_HOLE_INDEX, {
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const { state: next, events } = rollDiceAndMove(state, [4, 4]); // total 8 → 14 + 8 = 22
		const p = player(next, "p1");
		expect(p.inBlackHole).toBe(false);
		expect(p.blackHoleTurns).toBe(0);
		expect(p.pos).toBe(22);
		expect(p.credits).toBe(STARTING_CREDITS);
		expect(EVENT_TYPES(events)).toEqual(["rolled", "escaped", "moved"]);
		expect(events[1]).toMatchObject({ type: "escaped", via: "doubles" });
	});

	it("runs the uniform pipeline on a doubles escape (from 14 no corner is reachable)", () => {
		// Max doubles total is 12 → 14 + 12 = 26: never 0/7/21, so no grant/warp/trap.
		const state = place(createGame(2), "p1", BLACK_HOLE_INDEX, { inBlackHole: true });
		const { state: next, events } = rollDiceAndMove(state, [6, 6]);
		expect(player(next, "p1").pos).toBe(26);
		expect(player(next, "p1").credits).toBe(STARTING_CREDITS);
		expect(EVENT_TYPES(events)).not.toContain("earth-grant");
		expect(EVENT_TYPES(events)).not.toContain("warped");
		expect(EVENT_TYPES(events)).not.toContain("trapped");
	});

	it("releases in place when fuel is paid explicitly", () => {
		const state = place(createGame(2), "p1", BLACK_HOLE_INDEX, {
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const { state: next, events } = payFuel(state);
		const p = player(next, "p1");
		expect(p.inBlackHole).toBe(false);
		expect(p.blackHoleTurns).toBe(0);
		expect(p.pos).toBe(BLACK_HOLE_INDEX);
		expect(p.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(EVENT_TYPES(events)).toEqual(["fuel-paid", "escaped"]);
	});

	it("floors fuel payment at zero credits (M1 has no bankruptcy)", () => {
		const state = place(createGame(2), "p1", BLACK_HOLE_INDEX, {
			inBlackHole: true,
			credits: 30,
		});
		const { state: next } = payFuel(state);
		expect(player(next, "p1").credits).toBe(0);
		expect(player(next, "p1").inBlackHole).toBe(false);
	});

	it("refuses to pay fuel when not trapped", () => {
		const state = createGame(2);
		expect(() => payFuel(state)).toThrow(/not trapped/);
	});
});

describe("purity & determinism", () => {
	it("never mutates the input state", () => {
		const state = place(createGame(3), "p1", 26);
		const snapshot = structuredClone(state);
		rollDiceAndMove(state, [3, 4]);
		expect(state).toEqual(snapshot);
		const trapped = place(state, "p1", BLACK_HOLE_INDEX, { inBlackHole: true });
		const trappedSnapshot = structuredClone(trapped);
		rollDiceAndMove(trapped, [2, 3]);
		payFuel(trapped);
		expect(trapped).toEqual(trappedSnapshot);
		endTurn(state);
		expect(state).toEqual(snapshot);
	});

	it("is deterministic for identical injected dice", () => {
		const dice: DiceRoll = [3, 4];
		// Seeded shuffle rng: both matches get identical decks, so only the dice vary.
		const seeded = (): number => 0.42;
		const a = rollDiceAndMove(createGame(2, seeded), dice).state;
		const b = rollDiceAndMove(createGame(2, seeded), dice).state;
		expect(a).toEqual(b);
	});

	it("randomDice stays within 1–6 and helpers agree", () => {
		for (let i = 0; i < 200; i += 1) {
			const roll = randomDice();
			expect(roll[0]).toBeGreaterThanOrEqual(1);
			expect(roll[0]).toBeLessThanOrEqual(6);
			expect(roll[1]).toBeGreaterThanOrEqual(1);
			expect(roll[1]).toBeLessThanOrEqual(6);
		}
		expect(diceTotal([3, 4])).toBe(7);
		expect(isDoubles([3, 3])).toBe(true);
		expect(isDoubles([3, 4])).toBe(false);
	});

	it("throws when there is no active player context", () => {
		const broken: GameState = { ...createGame(2), players: [] };
		expect(() => rollDiceAndMove(broken, [1, 1])).toThrow(/no active player/);
	});
});
