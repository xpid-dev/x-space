import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, SPACES } from "./board";
import {
	BLACK_HOLE_ESCAPE_COST,
	createGame,
	endTurn,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState } from "./types";

const roll = (a: number, b: number) => () => [a, b] as [number, number];

function moveTo(state: GameState, position: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position } : p)),
		lastMove: null,
		hasRolled: false,
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with starting credits", (count) => {
		const s = createGame(count);
		expect(s.players).toHaveLength(count);
		expect(s.players.map((p) => p.position)).toEqual(Array(count).fill(0));
		expect(s.players.map((p) => p.credits)).toEqual(Array(count).fill(STARTING_CREDITS));
		expect(s.players.map((p) => p.inBlackHole)).toEqual(Array(count).fill(false));
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.hasRolled).toBe(false);
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
		expect(() => createGame(0)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("rotates through %i players and back", (count) => {
		let s = createGame(count);
		for (let i = 0; i < count; i++) {
			expect(s.currentPlayerIndex).toBe(i);
			s = endTurn(s);
		}
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("endTurn clears roll traces and resets hasRolled", () => {
		const s = endTurn(rollDiceAndMove(createGame(2), roll(1, 1)));
		expect(s.hasRolled).toBe(false);
		expect(s.lastRoll).toBeNull();
		expect(s.lastMove).toBeNull();
	});
});

describe("movement & Earth grant", () => {
	it("moves by dice total and records steps", () => {
		const s = rollDiceAndMove(createGame(2), roll(3, 4));
		expect(s.players[0]?.position).toBe(21); // lands 7, warps to 21
		expect(s.lastMove?.steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(s.lastMove?.dice).toEqual([3, 4]);
	});
	it("wraps 26 → 2 and grants 200 once", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 26), roll(2, 2)); // 26+4=30 → 2
		expect(s.players[0]?.position).toBe(2);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(s.lastMove?.earthGrant).toBe(true);
		expect(s.lastMove?.steps).toEqual([27, 0, 1, 2]);
	});
	it("landing on Earth grants 200", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 26), roll(1, 1)); // 26+2=28 → 0
		expect(s.players[0]?.position).toBe(0);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS + 200);
	});
	it("no grant on a plain move", () => {
		const s = rollDiceAndMove(createGame(2), roll(1, 2));
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(s.lastMove?.earthGrant).toBe(false);
	});
	it("passing through a wormhole during dice steps does not warp", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 6), roll(1, 1));
		expect(s.players[0]?.position).toBe(8);
		expect(s.lastMove?.warpedTo).toBeUndefined();
	});
	it("rejects invalid dice from the roller", () => {
		expect(() => rollDiceAndMove(createGame(2), () => [0, 3] as [number, number])).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(createGame(2), () => [2.5, 3] as [number, number])).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(createGame(2), () => [7, 3] as [number, number])).toThrow(
			RangeError,
		);
	});
	it("double-roll is a no-op", () => {
		const once = rollDiceAndMove(createGame(2), roll(1, 2));
		const twice = rollDiceAndMove(once, roll(6, 6));
		expect(twice).toEqual(once);
	});
	it("is deeply immutable", () => {
		const before = createGame(2);
		const after = rollDiceAndMove(before, roll(1, 2));
		expect(before.players[0]?.position).toBe(0);
		expect(after.players[0]).not.toBe(before.players[0]);
		expect(after.players[1]).not.toBe(before.players[1]);
	});
});

describe("wormholes", () => {
	it("Alpha 7 → 21, no Earth grant", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 5), roll(1, 1));
		expect(s.players[0]?.position).toBe(21);
		expect(s.lastMove?.warpedTo).toBe(21);
		expect(s.lastMove?.earthGrant).toBe(false);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS);
	});
	it("Beta 21 → 7 with Earth grant, no chaining", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 19), roll(1, 1));
		expect(s.players[0]?.position).toBe(7);
		expect(s.lastMove?.warpedTo).toBe(7);
		expect(s.lastMove?.earthGrant).toBe(true);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS + 200);
	});
	it("grant still only once when dice steps also pass Earth", () => {
		// Start 10, roll 11 → steps pass 0 and land on 21, then warp 21→7.
		const t = rollDiceAndMove(moveTo(createGame(2), 10), roll(5, 6));
		expect(t.players[0]?.position).toBe(7);
		expect(t.players[0]?.credits).toBe(STARTING_CREDITS + 200);
	});
});

describe("Black Hole", () => {
	function trapped(): GameState {
		return rollDiceAndMove(moveTo(createGame(2), 12), roll(1, 1)); // 12+2=14
	}
	it("landing on 14 traps with turns 0", () => {
		const s = trapped();
		expect(s.players[0]?.position).toBe(BLACK_HOLE_INDEX);
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.blackHoleTurns).toBe(0);
		expect(s.lastMove?.trapped).toBe(true);
	});
	it("passing through 14 during dice steps does not trap", () => {
		const s = rollDiceAndMove(moveTo(createGame(2), 13), roll(1, 2));
		expect(s.players[0]?.position).toBe(16);
		expect(s.players[0]?.inBlackHole).toBe(false);
	});
	it("non-doubles stay trapped and increment turns", () => {
		const s = rollDiceAndMove(endTurn(trapped()), roll(1, 1)); // p1's turn
		const t = rollDiceAndMove(endTurn(s), roll(1, 2)); // p0 non-doubles
		expect(t.players[0]?.inBlackHole).toBe(true);
		expect(t.players[0]?.blackHoleTurns).toBe(1);
		expect(t.players[0]?.position).toBe(BLACK_HOLE_INDEX);
		expect(t.lastMove?.steps).toEqual([]);
	});
	it("doubles escape and move with full resolution", () => {
		const s = rollDiceAndMove(endTurn(trapped()), roll(1, 1)); // p1's turn
		const t = rollDiceAndMove(endTurn(s), roll(2, 2)); // p0 doubles
		expect(t.players[0]?.inBlackHole).toBe(false);
		expect(t.players[0]?.blackHoleTurns).toBe(0);
		expect(t.players[0]?.position).toBe(18);
		expect(t.lastMove?.escaped).toBe(true);
	});
	it("voluntary pay frees in place and allows a roll", () => {
		// Pay before the trapped turn's roll.
		const s = payBlackHoleEscape({ ...trapped(), hasRolled: false });
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.blackHoleTurns).toBe(0);
		expect(s.players[0]?.position).toBe(BLACK_HOLE_INDEX);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_ESCAPE_COST);
		expect(s.hasRolled).toBe(false);
	});
	it("pay is a no-op when untrapped or broke", () => {
		expect(payBlackHoleEscape(createGame(2))).toEqual(createGame(2));
		const broke: GameState = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
		};
		expect(payBlackHoleEscape(broke)).toEqual(broke);
	});
	it("auto-pays on the 3rd failed roll when affordable", () => {
		let s = trapped();
		s = rollDiceAndMove(endTurn(s), roll(1, 1)); // p1
		s = rollDiceAndMove(endTurn(s), roll(1, 2)); // fail 1
		s = rollDiceAndMove(endTurn(s), roll(1, 1)); // p1
		s = rollDiceAndMove(endTurn(s), roll(1, 2)); // fail 2
		s = rollDiceAndMove(endTurn(s), roll(1, 1)); // p1
		s = rollDiceAndMove(endTurn(s), roll(1, 3)); // fail 3 → auto-pay
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_ESCAPE_COST);
		expect(s.players[0]?.position).toBe(BLACK_HOLE_INDEX);
	});
	it("stays trapped on 3rd failed roll when unaffordable", () => {
		let s: GameState = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
		};
		s = rollDiceAndMove(endTurn(s), roll(1, 1));
		s = rollDiceAndMove(endTurn(s), roll(1, 2));
		s = rollDiceAndMove(endTurn(s), roll(1, 1));
		s = rollDiceAndMove(endTurn(s), roll(1, 2));
		s = rollDiceAndMove(endTurn(s), roll(1, 1));
		s = rollDiceAndMove(endTurn(s), roll(1, 2));
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.credits).toBe(49);
	});
});

describe("board table", () => {
	it("has 28 spaces in order with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(SPACES[0]).toMatchObject({ kind: "corner", name: "Earth" });
		expect(SPACES[7]).toMatchObject({ kind: "corner", name: "Wormhole Alpha" });
		expect(SPACES[14]).toMatchObject({ kind: "corner", name: "Black Hole" });
		expect(SPACES[21]).toMatchObject({ kind: "corner", name: "Wormhole Beta" });
		expect(SPACES[27]).toMatchObject({ name: "The Moon" });
	});
	it("names are unique and rent tiers are length-5 monotonic", () => {
		// Card decks repeat (2× Cosmic Anomaly, 2× Subspace Transmission); all other names are unique.
		expect(new Set(SPACES.map((s) => s.name)).size).toBe(26);
		for (const s of SPACES) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect(s.rentTiers).toHaveLength(5);
				expect([...s.rentTiers].sort((a, b) => a - b)).toEqual(s.rentTiers);
				expect(s.price).toBeGreaterThan(0);
			}
		}
	});
});
