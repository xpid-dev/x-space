import { describe, expect, it } from "vitest";
import { BOARD_SIZE, SPACES } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

function withPlayer(state: GameState, patch: Partial<GameState["players"][number]>): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, ...patch } : p,
	);
	return { ...state, players };
}

function snapshot(state: GameState): string {
	return JSON.stringify(state);
}

describe("board integrity", () => {
	it("has 28 spaces in ring order with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(SPACES[0]).toMatchObject({ name: "Earth", kind: "corner", corner: "earth" });
		expect(SPACES[7]).toMatchObject({ corner: "wormhole-alpha" });
		expect(SPACES[14]).toMatchObject({ corner: "black-hole" });
		expect(SPACES[21]).toMatchObject({ corner: "wormhole-beta" });
		expect(SPACES[27]).toMatchObject({ name: "The Moon" });
	});

	it("follows 2-property → galaxy → card → 2-property on every side", () => {
		for (const start of [1, 8, 15, 22]) {
			const kinds = SPACES.slice(start, start + 6).map((s) => s.kind);
			expect(kinds).toEqual(["property", "property", "galaxy", "card", "property", "property"]);
		}
	});

	it("has unique names except the two card decks, and valid rent tiers", () => {
		const names = SPACES.filter((s) => s.kind !== "card").map((s) => s.name);
		expect(new Set(names).size).toBe(names.length);
		for (const s of SPACES) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect(s.rentTiers).toHaveLength(5);
				expect(s.rentTiers[4]).toBeGreaterThan(s.rentTiers[0]);
			}
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((p) => p.position === 0 && p.credits === 1500)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
	});
});

describe("movement & turn rotation", () => {
	it("advances by the roll and requires endTurn", () => {
		const state = rollDiceAndMove(createGame(2), { d1: 3, d2: 2 });
		expect(state.players[0]?.position).toBe(5);
		expect(state.lastMove?.path).toEqual([1, 2, 3, 4, 5]);
		expect(state.phase).toBe("awaiting-end");
		// Rolling again in awaiting-end is a no-op.
		expect(rollDiceAndMove(state, { d1: 1, d2: 1 })).toBe(state);
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.phase).toBe("awaiting-roll");
		expect(next.lastRoll).toBeNull();
		// End turn in awaiting-roll is a no-op.
		expect(endTurn(next)).toBe(next);
	});

	it("rotates 2, 3, and 4 players back to the first", () => {
		for (const count of [2, 3, 4] as const) {
			let state = createGame(count);
			for (let i = 0; i < count; i += 1) {
				expect(state.currentPlayerIndex).toBe(i);
				state = endTurn(rollDiceAndMove(state, { d1: 1, d2: 1 }));
			}
			expect(state.currentPlayerIndex).toBe(0);
		}
	});

	it("wraps 26 → 2 and pays +200 for passing Earth", () => {
		const state = withPlayer(createGame(2), { position: 26 });
		const moved = rollDiceAndMove(state, { d1: 2, d2: 2 });
		expect(moved.players[0]?.position).toBe(2);
		expect(moved.players[0]?.credits).toBe(1700);
		expect(moved.lastMove?.path).toEqual([27, 0, 1, 2]);
		expect(moved.lastMove?.earthPassed).toBe(true);
	});

	it("does not pay without crossing Earth", () => {
		const moved = rollDiceAndMove(createGame(2), { d1: 3, d2: 2 });
		expect(moved.players[0]?.credits).toBe(1500);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		const before = snapshot(state);
		rollDiceAndMove(state, { d1: 3, d2: 2 });
		expect(snapshot(state)).toBe(before);
	});

	it("rejects invalid dice", () => {
		expect(() => rollDiceAndMove(createGame(2), { d1: 0, d2: 3 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { d1: 7, d2: 3 })).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("warps 7 → 21 with a single warp and no Earth payout", () => {
		const moved = rollDiceAndMove(createGame(2), { d1: 3, d2: 4 });
		expect(moved.players[0]?.position).toBe(21);
		expect(moved.players[0]?.credits).toBe(1500);
		expect(moved.lastMove?.warpedTo).toBe(21);
		expect(moved.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
	});

	it("warps 21 → 7 and collects +200 passing Earth", () => {
		const state = withPlayer(createGame(2), { position: 18 });
		const moved = rollDiceAndMove(state, { d1: 1, d2: 2 });
		expect(moved.players[0]?.position).toBe(7);
		expect(moved.players[0]?.credits).toBe(1700);
		expect(moved.lastMove?.warpedTo).toBe(7);
	});
});

describe("Black Hole", () => {
	function trapped(): GameState {
		return withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 0 });
	}

	it("traps on landing at 14", () => {
		const state = withPlayer(createGame(2), { position: 10 });
		const moved = rollDiceAndMove(state, { d1: 2, d2: 2 });
		expect(moved.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		expect(moved.lastMove?.trapped).toBe(true);
	});

	it("doubles escape and move normally", () => {
		const moved = rollDiceAndMove(trapped(), { d1: 2, d2: 2 });
		expect(moved.players[0]).toMatchObject({ position: 18, inBlackHole: false });
		expect(moved.lastMove?.path).toEqual([15, 16, 17, 18]);
	});

	it("non-doubles do not move and increment turns; third failure auto-pays", () => {
		let state = endTurn(rollDiceAndMove(trapped(), { d1: 1, d2: 2 })); // player 0 fails
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		state = endTurn(rollDiceAndMove(state, { d1: 1, d2: 1 })); // player 1 filler
		state = endTurn(rollDiceAndMove(state, { d1: 1, d2: 2 })); // player 0 fails again
		expect(state.players[0]?.blackHoleTurns).toBe(2);
		state = endTurn(rollDiceAndMove(state, { d1: 1, d2: 1 })); // player 1 filler
		const third = rollDiceAndMove(state, { d1: 1, d2: 2 }); // player 0 third failure
		expect(third.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, position: 14 });
	});

	it("third failure without funds stays trapped", () => {
		const state = withPlayer(trapped(), { blackHoleTurns: 2, credits: 40 });
		const moved = rollDiceAndMove(state, { d1: 1, d2: 2 });
		expect(moved.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 3, credits: 40 });
	});

	it("paid escape frees in place for 50 CR and leaves awaiting-roll", () => {
		const moved = payBlackHoleEscape(trapped());
		expect(moved.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, position: 14 });
		expect(moved.phase).toBe("awaiting-roll");
	});

	it("rejects paid escape when not trapped or short on credits", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
		const poor = withPlayer(trapped(), { credits: 49 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});

	it("BOARD_SIZE is 28", () => {
		expect(BOARD_SIZE).toBe(28);
	});
});
