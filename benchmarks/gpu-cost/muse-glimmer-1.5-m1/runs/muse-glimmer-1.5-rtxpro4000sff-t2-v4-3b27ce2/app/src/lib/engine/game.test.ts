import { describe, expect, it } from "vitest";
import { BOARD_SPACES } from "./board.js";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game.js";
import type { GameState, PropertySpace, Roll } from "./types.js";

const rollWith = (roll: Roll) => () => roll;

function at(state: GameState, playerId: number, position: number, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, position, credits } : p)),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.lastRoll).toBeNull();
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
		}
		expect(state.players[0]?.hull).toBe("Vanguard");
	});
	it.each([0, 1, 5, -1, 2.5])("rejects player count %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates through all players and wraps", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});
});

describe("movement & Earth payout", () => {
	it("moves clockwise and does not pay without crossing Earth", () => {
		const result = rollDiceAndMove(createGame(2), rollWith([3, 3]));
		expect(result.state.players[0]?.position).toBe(6);
		expect(result.state.players[0]?.credits).toBe(1500);
		expect(result.passedEarth).toBe(false);
		expect(result.path).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it("wraps 26 -> 2 and pays +200 once", () => {
		const result = rollDiceAndMove(at(createGame(2), 0, 26), rollWith([3, 3]));
		expect(result.state.players[0]?.position).toBe(4);
		expect(result.state.players[0]?.credits).toBe(1700);
		expect(result.payout).toBe(200);
		expect(result.passedEarth).toBe(true);
		expect(result.path).toEqual([27, 0, 1, 2, 3, 4]);
	});

	it("pays when landing exactly on Earth", () => {
		const result = rollDiceAndMove(at(createGame(2), 0, 25), rollWith([2, 1]));
		expect(result.state.players[0]?.position).toBe(0);
		expect(result.state.players[0]?.credits).toBe(1700);
	});

	it("does not advance the turn on roll", () => {
		const result = rollDiceAndMove(createGame(2), rollWith([1, 2]));
		expect(result.state.currentPlayerIndex).toBe(0);
		expect(result.state.lastRoll).toEqual([1, 2]);
	});

	it("rejects invalid dice faces", () => {
		expect(() => rollDiceAndMove(createGame(2), rollWith([0, 3]))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), rollWith([4, 7]))).toThrow(RangeError);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		rollDiceAndMove(state, rollWith([6, 6]));
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(1500);
	});

	it("passing through a wormhole mid-segment does not warp", () => {
		// 5 + 6 = 11 passes 7 but lands on 11.
		const result = rollDiceAndMove(at(createGame(2), 0, 5), rollWith([3, 3]));
		expect(result.state.players[0]?.position).toBe(11);
		expect(result.warpedFrom).toBeUndefined();
	});
});

describe("wormholes", () => {
	it("Alpha 7 warps to 21 with no payout", () => {
		const result = rollDiceAndMove(createGame(2), rollWith([3, 4]));
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.warpedFrom).toBe(7);
		expect(result.state.players[0]?.credits).toBe(1500);
		expect(result.payout).toBe(0);
	});

	it("Beta 21 warps to 7 and pays +200 even without crossing Earth by dice", () => {
		const result = rollDiceAndMove(at(createGame(2), 0, 18), rollWith([2, 1]));
		expect(result.state.players[0]?.position).toBe(7);
		expect(result.warpedFrom).toBe(21);
		expect(result.passedEarth).toBe(true);
		expect(result.state.players[0]?.credits).toBe(1700);
	});

	it("pays exactly once when dice cross Earth and the warp lands on 7", () => {
		// 26 + 9 = 7 by dice (crosses Earth), then warp 7 -> 21: no extra payout.
		const result = rollDiceAndMove(at(createGame(2), 0, 26), rollWith([4, 5]));
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.warpedFrom).toBe(7);
		expect(result.state.players[0]?.credits).toBe(1700);
		expect(result.payout).toBe(200);
	});

	it("does not chain warps off the destination", () => {
		const result = rollDiceAndMove(at(createGame(2), 0, 18), rollWith([2, 1]));
		expect(result.state.players[0]?.position).toBe(7); // not back to 21
	});
});

describe("Black Hole", () => {
	const trapped = () => rollDiceAndMove(at(createGame(2), 0, 12), rollWith([1, 1])).state;

	it("traps on landing on 14", () => {
		const state = trapped();
		const player = state.players[0];
		expect(player?.position).toBe(14);
		expect(player?.inBlackHole).toBe(true);
		expect(player?.blackHoleTurns).toBe(0);
	});

	it("failed roll stays and increments turns; doubles escape and move", () => {
		const failed = rollDiceAndMove(trapped(), rollWith([3, 4]));
		expect(failed.state.players[0]?.position).toBe(14);
		expect(failed.state.players[0]?.inBlackHole).toBe(true);
		expect(failed.state.players[0]?.blackHoleTurns).toBe(1);
		expect(failed.path).toEqual([]);
		expect(failed.trapped).toBe(true);
		expect(failed.escaped).toBe(false);

		const freed = rollDiceAndMove(failed.state, rollWith([2, 2]));
		expect(freed.escaped).toBe(true);
		expect(freed.state.players[0]?.position).toBe(18);
		expect(freed.state.players[0]?.inBlackHole).toBe(false);
	});

	it("auto-pays 50 CR on the 3rd failed roll and moves that roll", () => {
		let state = trapped();
		state = rollDiceAndMove(state, rollWith([1, 2])).state; // turn 1
		state = rollDiceAndMove(state, rollWith([1, 3])).state; // turn 2
		const third = rollDiceAndMove(state, rollWith([1, 4]));
		expect(third.autoPaid).toBe(50);
		expect(third.escaped).toBe(true);
		expect(third.state.players[0]?.credits).toBe(1450);
		expect(third.state.players[0]?.position).toBe(19);
		expect(third.state.players[0]?.inBlackHole).toBe(false);
	});

	it("doubles on the 3rd attempt escape without auto-pay", () => {
		let state = trapped();
		state = rollDiceAndMove(state, rollWith([1, 2])).state;
		state = rollDiceAndMove(state, rollWith([1, 3])).state;
		const third = rollDiceAndMove(state, rollWith([3, 3]));
		expect(third.autoPaid).toBe(0);
		expect(third.state.players[0]?.credits).toBe(1500);
		expect(third.state.players[0]?.position).toBe(20);
	});

	it("auto-pay clamps at zero credits", () => {
		const poor = at(trapped(), 0, 14, 30);
		const s1 = rollDiceAndMove(poor, rollWith([1, 2])).state;
		const s2 = rollDiceAndMove(s1, rollWith([1, 3])).state;
		const third = rollDiceAndMove(s2, rollWith([1, 2]));
		expect(third.autoPaid).toBe(30);
		expect(third.state.players[0]?.credits).toBe(0);
	});

	it("payBlackHoleEscape deducts 50, frees, and stays in place", () => {
		const paid = payBlackHoleEscape(trapped());
		expect(paid?.players[0]?.credits).toBe(1450);
		expect(paid?.players[0]?.inBlackHole).toBe(false);
		expect(paid?.players[0]?.position).toBe(14);
	});

	it("payBlackHoleEscape is a no-op when untrapped or insolvent", () => {
		expect(payBlackHoleEscape(createGame(2))).toBeNull();
		expect(payBlackHoleEscape(at(trapped(), 0, 14, 49))).toBeNull();
	});
});

describe("board", () => {
	it("has 28 spaces in ring order with corners at 0/7/14/21", () => {
		expect(BOARD_SPACES).toHaveLength(28);
		for (const [i, space] of BOARD_SPACES.entries()) expect(space.index).toBe(i);
		expect(BOARD_SPACES[0]).toMatchObject({ name: "Earth", corner: "earth" });
		expect(BOARD_SPACES[7]).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(BOARD_SPACES[14]).toMatchObject({ name: "Black Hole", corner: "blackhole" });
		expect(BOARD_SPACES[21]).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(BOARD_SPACES[27]).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("follows the per-side rhythm 2 properties, galaxy, card, 2 properties", () => {
		for (const start of [1, 8, 15, 22]) {
			expect(BOARD_SPACES[start]?.kind).toBe("property");
			expect(BOARD_SPACES[start + 1]?.kind).toBe("property");
			expect(BOARD_SPACES[start + 2]?.kind).toBe("galaxy");
			expect(BOARD_SPACES[start + 3]?.kind).toBe("card");
			expect(BOARD_SPACES[start + 4]?.kind).toBe("property");
			expect(BOARD_SPACES[start + 5]?.kind).toBe("property");
		}
	});

	it("galaxies and card decks sit at the canonical indices", () => {
		expect(BOARD_SPACES[3]).toMatchObject({ name: "Andromeda", kind: "galaxy" });
		expect(BOARD_SPACES[10]).toMatchObject({ name: "Whirlpool", kind: "galaxy" });
		expect(BOARD_SPACES[17]).toMatchObject({ name: "Sombrero", kind: "galaxy" });
		expect(BOARD_SPACES[24]).toMatchObject({ name: "Triangulum", kind: "galaxy" });
		expect(BOARD_SPACES[4]).toMatchObject({ deck: "cosmic-anomaly" });
		expect(BOARD_SPACES[11]).toMatchObject({ deck: "subspace-transmission" });
	});

	it("property rent tiers start at baseRent and prices rise in ring order", () => {
		const properties: PropertySpace[] = [];
		for (const s of BOARD_SPACES) if (s.kind === "property") properties.push(s);
		expect(properties).toHaveLength(16);
		for (const p of properties) {
			expect(p.rentTiers[0]).toBe(p.baseRent);
			expect(p.baseRent).toBe(Math.round(p.price / 5));
		}
		const prices = properties.map((p) => p.price);
		expect(prices).toEqual([...prices].sort((a, b) => a - b));
	});
});
