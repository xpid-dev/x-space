import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { DiceRoller, GameState, Player } from "./types";

const roll =
	(a: number, b: number): DiceRoller =>
	() => [a, b];

function withActive(state: GameState, patch: Partial<Player>): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, ...patch } : p,
	);
	return { ...state, players };
}

describe("board", () => {
	it("has 28 spaces with canonical corners", () => {
		expect(SPACES).toHaveLength(28);
		for (const [i, s] of SPACES.entries()) expect(s.index).toBe(i);
		expect(spaceAt(0)).toMatchObject({ name: "Earth", corner: "earth" });
		expect(spaceAt(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ name: "The Moon" });
	});

	it("follows the pair → Galaxy → Card → pair rhythm on every side", () => {
		const sides: number[][] = [
			[1, 2, 3, 4, 5, 6],
			[8, 9, 10, 11, 12, 13],
			[15, 16, 17, 18, 19, 20],
			[22, 23, 24, 25, 26, 27],
		];
		for (const side of sides) {
			expect(side.map((i) => spaceAt(i).kind)).toEqual([
				"property",
				"property",
				"galaxy",
				"card",
				"property",
				"property",
			]);
		}
		const cards = SPACES.filter((s) => s.kind === "card");
		expect(cards.map((c) => [c.index, c.deck])).toEqual([
			[4, "anomaly"],
			[11, "transmission"],
			[18, "anomaly"],
			[25, "transmission"],
		]);
		expect(SPACES.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(SPACES.filter((s) => s.kind === "property")).toHaveLength(16);
	});

	it("has monotonic prices and rent tiers", () => {
		for (const s of SPACES) {
			if (s.kind === "property") {
				expect(s.rentTiers).toHaveLength(5);
				for (let i = 1; i < s.rentTiers.length; i++)
					expect(s.rentTiers[i]).toBeGreaterThan(s.rentTiers[i - 1]);
				expect(s.price).toBeGreaterThan(0);
			}
			if (s.kind === "galaxy") {
				expect(s.rentByCount).toHaveLength(5);
				expect(s.rentByCount[0]).toBe(0);
				expect(s.rentByCount[4]).toBeGreaterThan(s.rentByCount[3]);
				expect(s.rentByCount[3]).toBeGreaterThan(s.rentByCount[1]);
			}
		}
		const pairs = new Set(SPACES.filter((s) => s.kind === "property").map((s) => s.groupId));
		expect(pairs.size).toBe(8);
	});

	it("spaceAt rejects out-of-range indices", () => {
		expect(() => spaceAt(-1)).toThrow(RangeError);
		expect(() => spaceAt(28)).toThrow(RangeError);
		expect(() => spaceAt(1.5)).toThrow(RangeError);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count as 2 | 3 | 4);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toBeNull();
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
			expect(p.bankrupt).toBe(false);
		}
		expect(new Set(state.players.map((p) => p.color)).size).toBe(count);
	});

	it("rejects invalid player counts", () => {
		for (const bad of [0, 1, 5, 2.5, Number.NaN]) {
			expect(() => createGame(bad as never)).toThrow(RangeError);
		}
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("rotates through %i players and wraps", (count) => {
		let state = createGame(count as 2 | 3 | 4);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < count; i++) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
		}
		expect(seen).toEqual([...Array(count).keys(), 0]);
	});

	it("roll does not advance the turn; endTurn clears dice", () => {
		const { state } = rollDiceAndMove(createGame(2), roll(3, 2));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toEqual([3, 2]);
		expect(endTurn(state).dice).toBeNull();
	});

	it("rollDiceAndMove rejects a bankrupt active player without consuming the roll", () => {
		let calls = 0;
		const counting: DiceRoller = () => {
			calls += 1;
			return [3, 2];
		};
		const state = withActive(createGame(3), { bankrupt: true, position: 26, credits: 100 });
		expect(() => rollDiceAndMove(state, counting)).toThrow(/bankrupt/);
		expect(calls).toBe(0);
		// The state is untouched: no move, no Earth payout for the dead ship.
		expect(state.players[0]).toMatchObject({ position: 26, credits: 100 });
	});

	it("endTurn skips bankrupt players", () => {
		const state = withActive(createGame(3), { bankrupt: true });
		expect(endTurn(state).currentPlayerIndex).toBe(1);
		const all = { ...state, players: state.players.map((p) => ({ ...p, bankrupt: true })) };
		expect(endTurn(all).currentPlayerIndex).toBe(0);
	});
});

describe("movement and Earth payout", () => {
	it("moves clockwise and records the stepped path", () => {
		const { state, result } = rollDiceAndMove(createGame(2), roll(2, 3));
		expect(result.path).toEqual([1, 2, 3, 4, 5]);
		expect(result.finalPosition).toBe(5);
		expect(state.players[0]?.position).toBe(5);
	});

	it("wraps 26 → 2 and pays the Mission Grant", () => {
		const state = withActive(createGame(2), { position: 26, credits: 1000 });
		const { state: next, result } = rollDiceAndMove(state, roll(2, 2));
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(result.passedEarth).toBe(true);
		expect(result.earthPayout).toBe(200);
		expect(next.players[0]?.credits).toBe(1200);
		expect(next.players[0]?.position).toBe(2);
	});

	it("pays when landing exactly on Earth", () => {
		const state = withActive(createGame(2), { position: 25, credits: 1000 });
		const { result } = rollDiceAndMove(state, roll(1, 2));
		expect(result.finalPosition).toBe(0);
		expect(result.earthPayout).toBe(200);
	});

	it("does not pay without crossing Earth", () => {
		const state = withActive(createGame(2), { position: 3, credits: 1000 });
		const { state: next, result } = rollDiceAndMove(state, roll(1, 2));
		expect(result.passedEarth).toBe(false);
		expect(result.earthPayout).toBe(0);
		expect(next.players[0]?.credits).toBe(1000);
	});

	it("passing through the Black Hole does not trap", () => {
		const state = withActive(createGame(2), { position: 12, credits: 1000 });
		const { state: next, result } = rollDiceAndMove(state, roll(3, 2));
		expect(next.players[0]?.position).toBe(17);
		expect(result.trapped).toBe(false);
		expect(next.players[0]?.inBlackHole).toBe(false);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		const before = JSON.stringify(state);
		rollDiceAndMove(state, roll(3, 3));
		expect(JSON.stringify(state)).toBe(before);
	});

	it("rejects invalid roller output", () => {
		for (const bad of [[0, 3], [3, 7], [1.5, 2], [3], [3, 4, 5], [Number.NaN, 2]] as unknown[]) {
			expect(() => rollDiceAndMove(createGame(2), (() => bad) as unknown as DiceRoller)).toThrow(
				RangeError,
			);
		}
	});
});

describe("wormholes", () => {
	it("Alpha warps 7 → 21 with no Earth payout", () => {
		const state = withActive(createGame(2), { position: 5, credits: 1000 });
		const { state: next, result } = rollDiceAndMove(state, roll(1, 1));
		expect(result.warpedFrom).toBe(7);
		expect(result.warpedTo).toBe(21);
		expect(result.path).toEqual([6, 7]);
		expect(result.earthPayout).toBe(0);
		expect(next.players[0]?.position).toBe(21);
	});

	it("Beta warps 21 → 7 and pays the Mission Grant", () => {
		const state = withActive(createGame(2), { position: 19, credits: 1000 });
		const { state: next, result } = rollDiceAndMove(state, roll(1, 1));
		expect(result.warpedFrom).toBe(21);
		expect(result.warpedTo).toBe(7);
		expect(result.earthPayout).toBe(200);
		expect(next.players[0]?.position).toBe(7);
		expect(next.players[0]?.credits).toBe(1200);
	});
});

describe("Black Hole", () => {
	it("traps on landing at 14 with turns reset to 0", () => {
		const state = withActive(createGame(2), { position: 11, credits: 1000, blackHoleTurns: 2 });
		const { state: next, result } = rollDiceAndMove(state, roll(1, 2));
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(result.trapped).toBe(true);
	});

	it("trapped non-doubles stays and increments the turn counter", () => {
		const state = withActive(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 0 });
		const { state: next, result } = rollDiceAndMove(state, roll(2, 3));
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(1);
		expect(result.path).toEqual([]);
		expect(result.trapped).toBe(true);
	});

	it("doubles escape and move", () => {
		const state = withActive(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 1 });
		const { state: next, result } = rollDiceAndMove(state, roll(3, 3));
		expect(result.escaped).toBe(true);
		expect(result.path).toEqual([15, 16, 17, 18, 19, 20]);
		expect(next.players[0]?.position).toBe(20);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
	});

	it("auto-pays fuel on the third trapped turn and frees the player without moving", () => {
		const state = withActive(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 100,
		});
		const { state: next, result } = rollDiceAndMove(state, roll(2, 3));
		expect(result.autoPaid).toBe(true);
		expect(result.escaped).toBe(true);
		expect(next.players[0]?.credits).toBe(50);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.position).toBe(14);
	});

	it("does not auto-pay when fuel is unaffordable", () => {
		const state = withActive(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 49,
		});
		const { state: next, result } = rollDiceAndMove(state, roll(2, 3));
		expect(result.autoPaid).toBeFalsy();
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.credits).toBe(49);
	});

	it("explicit fuel pay frees a trapped player and deducts fuel", () => {
		const state = withActive(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
			credits: 100,
		});
		const { state: next, paid } = payBlackHoleEscape(state);
		expect(paid).toBe(true);
		expect(next.players[0]?.credits).toBe(50);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
	});

	it("explicit pay is a no-op when untrapped or unaffordable", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toEqual({ state: free, paid: false });
		const broke = withActive(createGame(2), { position: 14, inBlackHole: true, credits: 49 });
		expect(payBlackHoleEscape(broke).paid).toBe(false);
	});
});
