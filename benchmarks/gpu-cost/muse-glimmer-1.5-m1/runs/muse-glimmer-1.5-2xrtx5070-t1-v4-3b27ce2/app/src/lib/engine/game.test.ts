import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createDiceRoller, createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { DiceRoll, GameState } from "./types";

const rollerFor = (...rolls: DiceRoll[]) => {
	let i = 0;
	return () => {
		const roll = rolls[i];
		if (!roll) throw new Error("scripted rolls exhausted");
		i += 1;
		return roll;
	};
};

const atPosition = (state: GameState, position: number): GameState => ({
	...state,
	players: state.players.map((p, i) => (i === state.currentPlayerIndex ? { ...p, position } : p)),
});

const trappedState = (): GameState => {
	const state = createGame(2);
	return {
		...state,
		players: state.players.map((p, i) =>
			i === 0 ? { ...p, position: 14, inBlackHole: true, blackHoleTurns: 0 } : p,
		),
	};
};

describe("board", () => {
	it("has 28 spaces with corners at 0/7/14/21 and The Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD[0]).toMatchObject({ kind: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "wormhole", name: "Wormhole Alpha", warpTo: 21 });
		expect(BOARD[14]).toMatchObject({ kind: "blackhole", name: "Black Hole" });
		expect(BOARD[21]).toMatchObject({ kind: "wormhole", name: "Wormhole Beta", warpTo: 7 });
		expect(BOARD[27]).toMatchObject({ kind: "moon", name: "The Moon" });
	});
	it("alternates card kinds and gives properties 5 rent tiers", () => {
		expect(BOARD[4]).toMatchObject({ kind: "anomaly" });
		expect(BOARD[11]).toMatchObject({ kind: "subspace" });
		expect(BOARD[18]).toMatchObject({ kind: "anomaly" });
		expect(BOARD[25]).toMatchObject({ kind: "subspace" });
		const mercury = BOARD[1];
		expect(mercury?.kind).toBe("property");
		if (mercury?.kind === "property") expect(mercury.rents).toHaveLength(5);
		const galaxy = BOARD[3];
		expect(galaxy?.kind).toBe("galaxy");
		if (galaxy?.kind === "galaxy") expect(galaxy.rentByCount).toEqual([25, 50, 100, 200]);
	});
});

describe("createGame", () => {
	it("initializes 2, 3 and 4 players at Earth with 1500 CR", () => {
		for (const count of [2, 3, 4] as const) {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.players.every((p) => p.position === 0 && p.credits === 1500)).toBe(true);
			expect(state.currentPlayerIndex).toBe(0);
		}
	});
	it("rejects unsupported player counts", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 2)).toThrow(RangeError);
	});
	it("assigns distinct hulls and liveries", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.hull)).toEqual(["Vanguard", "Cassini", "Helios", "Aegis"]);
		expect(new Set(state.players.map((p) => p.livery)).size).toBe(4);
	});
});

describe("turn rotation", () => {
	it("rotates currentPlayerIndex and counts turns on endTurn", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnCount).toBe(3);
	});
	it("forbids rolling twice before endTurn", () => {
		const state = rollDiceAndMove(createGame(2), rollerFor([3, 4]));
		expect(() => rollDiceAndMove(state, rollerFor([1, 1]))).toThrow();
	});
	it("validates dice faces and accepts an injected rng", () => {
		expect(() => rollDiceAndMove(createGame(2), rollerFor([0, 3]))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), rollerFor([2, 7]))).toThrow(RangeError);
		const state = rollDiceAndMove(
			createGame(2),
			createDiceRoller(() => 0.5),
		);
		expect(state.lastRoll).toEqual([4, 4]);
	});
});

describe("movement", () => {
	it("moves clockwise and records the stepped path", () => {
		const state = rollDiceAndMove(createGame(2), rollerFor([3, 4]));
		expect(state.players[0]?.position).toBe(21);
		// Landed on Wormhole Alpha -> warped to 21.
		expect(state.lastMove).toMatchObject({
			dice: [3, 4],
			from: 0,
			warpedFrom: 7,
			earthBonus: false,
		});
		expect(state.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
	});
	it("wraps from 26 with a roll of 4 to space 2 and pays 200", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 26), rollerFor([2, 2]));
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(1700);
		expect(state.lastMove?.earthBonus).toBe(true);
	});
	it("pays 200 when landing exactly on Earth", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 26), rollerFor([1, 1]));
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("does not pay for passing through Earth via wormhole-free movement only once", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 25), rollerFor([3, 3]));
		expect(state.players[0]?.position).toBe(3);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("warps Alpha 7 -> 21 without Earth payout", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 5), rollerFor([1, 1]));
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(1500);
		expect(state.lastMove?.warpedFrom).toBe(7);
	});
	it("warps Beta 21 -> 7 with Earth payout", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 19), rollerFor([1, 1]));
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1700);
		expect(state.lastMove?.warpedFrom).toBe(21);
		expect(state.lastMove?.earthBonus).toBe(true);
	});
	it("never re-triggers a wormhole on arrival", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 19), rollerFor([1, 1]));
		expect(state.players[0]?.position).toBe(7);
		expect(state.lastMove?.path).toEqual([20, 21, 7]);
	});
	it("does not trap when passing through the Black Hole", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 12), rollerFor([2, 2]));
		expect(state.players[0]?.position).toBe(16);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});
	it("is pure: input state is never mutated", () => {
		const before = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(before)) as GameState;
		rollDiceAndMove(before, rollerFor([3, 3]));
		expect(before).toEqual(snapshot);
	});
});

describe("Black Hole", () => {
	it("traps on landing on 14", () => {
		const state = rollDiceAndMove(atPosition(createGame(2), 12), rollerFor([1, 1]));
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.lastMove?.trapped).toBe(true);
	});
	it("failed rolls increment the counter without moving", () => {
		const first = rollDiceAndMove(trappedState(), rollerFor([1, 2]));
		expect(first.players[0]?.position).toBe(14);
		expect(first.players[0]?.blackHoleTurns).toBe(1);
		expect(first.lastMove?.path).toEqual([]);
		const second = rollDiceAndMove(endTurn(first), rollerFor([3, 4]));
		// endTurn advanced to player 2; rotate back for the trapped player.
		const back = endTurn(second);
		const third = rollDiceAndMove(back, rollerFor([1, 2]));
		expect(third.players[0]?.blackHoleTurns).toBe(2);
	});
	it("doubles free the player and move normally", () => {
		const state = rollDiceAndMove(trappedState(), rollerFor([2, 2]));
		expect(state.players[0]?.position).toBe(18);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.lastMove?.escaped).toBe(true);
	});
	it("doubles escape re-applies warp and Earth bonus", () => {
		const trappedAt7: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) =>
				i === 0 ? { ...p, position: 7, inBlackHole: true } : p,
			),
		};
		const state = rollDiceAndMove(trappedAt7, rollerFor([7 - 7 + 2, 2]));
		// Roll of 4 from 7 -> 11, no warp; use a trapped position near Beta instead:
		expect(state.players[0]?.position).toBe(11);
		const nearBeta: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) =>
				i === 0 ? { ...p, position: 19, inBlackHole: true } : p,
			),
		};
		const warped = rollDiceAndMove(nearBeta, rollerFor([1, 1]));
		expect(warped.players[0]?.position).toBe(7);
		expect(warped.players[0]?.credits).toBe(1700);
		expect(warped.lastMove?.escaped).toBe(true);
	});
	it("third failed roll auto-pays 50 and moves", () => {
		const trapped: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) => (i === 0 ? { ...p, blackHoleTurns: 2 } : p)),
		};
		const state = rollDiceAndMove(trapped, rollerFor([1, 2]));
		expect(state.players[0]?.credits).toBe(1450);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.lastMove?.escaped).toBe(true);
	});
	it("third failed roll with insufficient credits stays trapped", () => {
		const trapped: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) =>
				i === 0 ? { ...p, blackHoleTurns: 2, credits: 40 } : p,
			),
		};
		const state = rollDiceAndMove(trapped, rollerFor([1, 2]));
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.credits).toBe(40);
	});
	it("manual pay clears the trap without moving, then a roll moves", () => {
		const paid = payBlackHoleEscape(trappedState());
		expect(paid.players[0]?.credits).toBe(1450);
		expect(paid.players[0]?.inBlackHole).toBe(false);
		expect(paid.players[0]?.position).toBe(14);
		const moved = rollDiceAndMove(paid, rollerFor([1, 2]));
		expect(moved.players[0]?.position).toBe(17);
	});
	it("manual pay is a no-op when untrapped, unaffordable, or already rolled", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
		const broke: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
		};
		expect(payBlackHoleEscape(broke)).toBe(broke);
		const rolled = rollDiceAndMove(trappedState(), rollerFor([1, 2]));
		expect(payBlackHoleEscape(rolled)).toBe(rolled);
	});
	it("manual pay with exactly 50 CR is affordable", () => {
		const exact: GameState = {
			...trappedState(),
			players: trappedState().players.map((p, i) => (i === 0 ? { ...p, credits: 50 } : p)),
		};
		const paid = payBlackHoleEscape(exact);
		expect(paid.players[0]?.credits).toBe(0);
		expect(paid.players[0]?.inBlackHole).toBe(false);
	});
});
