import { describe, expect, it } from "vitest";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

/** Place the current player at `position` with optional overrides. */
function at(
	state: GameState,
	position: number,
	patch: Partial<GameState["players"][number]> = {},
): GameState {
	const next = structuredClone(state);
	const player = next.players[next.currentPlayerIndex];
	if (!player) throw new Error("no player");
	player.position = position;
	Object.assign(player, patch);
	return next;
}

describe("createGame", () => {
	it("creates 2, 3, and 4 players on Earth with 1500 CR", () => {
		for (const count of [2, 3, 4]) {
			const game = createGame(count);
			expect(game.players).toHaveLength(count);
			expect(game.currentPlayerIndex).toBe(0);
			expect(game.lastRoll).toBeNull();
			expect(game.turnNumber).toBe(0);
			for (const p of game.players) {
				expect(p.position).toBe(0);
				expect(p.credits).toBe(1500);
				expect(p.inBlackHole).toBe(false);
				expect(p.blackHoleTurns).toBe(0);
			}
		}
	});

	it("assigns distinct hulls in order", () => {
		const game = createGame(4);
		expect(game.players.map((p) => p.hull)).toEqual(["vanguard", "cassini", "helios", "aegis"]);
	});

	it("throws RangeError for counts outside 2–4", () => {
		for (const bad of [0, 1, 5, 2.5, Number.NaN]) {
			expect(() => createGame(bad)).toThrow(RangeError);
		}
	});
});

describe("endTurn", () => {
	it("rotates through all players and wraps, incrementing turnNumber", () => {
		let game = createGame(3);
		game = endTurn(game);
		expect(game.currentPlayerIndex).toBe(1);
		game = endTurn(game);
		expect(game.currentPlayerIndex).toBe(2);
		game = endTurn(game);
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.turnNumber).toBe(1);
	});
});

describe("basic movement", () => {
	it("moves the active player by the dice total and records the roll", () => {
		const { state, events, path } = rollDiceAndMove(createGame(2), [2, 3]);
		expect(state.players[0]?.position).toBe(5);
		expect(state.lastRoll).toEqual([2, 3]);
		expect(path).toEqual([1, 2, 3, 4, 5]);
		expect(events[0]).toMatchObject({ type: "roll", total: 5 });
	});

	it("wraps 26 → 2 and grants +200 for passing Earth", () => {
		const start = at(createGame(2), 26);
		const { state, events, path } = rollDiceAndMove(start, [2, 2]);
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(1700);
		expect(path).toEqual([27, 0, 1, 2]);
		expect(events).toContainEqual({ type: "earth-grant", playerId: 0, amount: 200, via: "pass" });
	});

	it("lands on Earth (27 → 0) and grants +200", () => {
		const { state } = rollDiceAndMove(at(createGame(2), 26), [1, 1]);
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(1700);
	});

	it("grants nothing on the initial position or a non-wrapping move", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 5), [1, 1]);
		expect(state.players[0]?.credits).toBe(1500);
		expect(events.some((e) => e.type === "earth-grant")).toBe(false);
	});

	it("uses the injected rng when dice are omitted", () => {
		const { state } = rollDiceAndMove(createGame(2), undefined, { rng: () => 0.5 });
		// 1 + floor(0.5*6) = 4 on each die.
		expect(state.lastRoll).toEqual([4, 4]);
		expect(state.players[0]?.position).toBe(8);
	});

	it("throws without dice or rng", () => {
		expect(() => rollDiceAndMove(createGame(2))).toThrow();
	});

	it("rejects invalid dice before changing state", () => {
		const start = createGame(2);
		for (const bad of [
			[0, 3],
			[7, 1],
			[1.5, 2],
		] as const) {
			expect(() => rollDiceAndMove(start, bad)).toThrow(RangeError);
		}
		expect(start.players[0]?.position).toBe(0);
	});

	it("never mutates the input state", () => {
		const start = at(createGame(2), 26);
		const snapshot = structuredClone(start);
		rollDiceAndMove(start, [3, 3]);
		expect(start).toEqual(snapshot);
	});
});

describe("wormholes", () => {
	it("warps Alpha 7 → 21 with no Earth grant", () => {
		const { state, events, path, warpFrom, warpTo } = rollDiceAndMove(at(createGame(2), 5), [1, 1]);
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(1500);
		expect(warpFrom).toBe(7);
		expect(warpTo).toBe(21);
		expect(path).toEqual([6, 7, 21]);
		expect(events).toContainEqual({ type: "warp", playerId: 0, from: 7, to: 21 });
	});

	it("warps Beta 21 → 7 and grants +200 (crossing Earth)", () => {
		const { state, events, path } = rollDiceAndMove(at(createGame(2), 19), [1, 1]);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1700);
		expect(path).toEqual([20, 21, 7]);
		expect(events).toContainEqual({ type: "earth-grant", playerId: 0, amount: 200, via: "warp" });
		expect(events).toContainEqual({ type: "warp", playerId: 0, from: 21, to: 7 });
	});

	it("does not chain warps (7 → 21 stays at 21, 21 → 7 stays at 7)", () => {
		expect(rollDiceAndMove(at(createGame(2), 0), [3, 4]).state.players[0]?.position).toBe(21);
		expect(rollDiceAndMove(at(createGame(2), 19), [1, 1]).state.players[0]?.position).toBe(7);
	});
});

describe("Black Hole", () => {
	const trapped = () => at(createGame(2), 12, { inBlackHole: false });

	it("landing on 14 traps the player with blackHoleTurns 0", () => {
		const { state, events } = rollDiceAndMove(trapped(), [1, 1]);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(events).toContainEqual({ type: "trap", playerId: 0, at: 14 });
	});

	it("trapped non-doubles stay put and increment failed attempts", () => {
		const { state, path, escaped } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 0 }),
			[1, 2],
		);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		expect(path).toEqual([]);
		expect(escaped).toBe(false);
	});

	it("doubles free a trapped player and move the full roll", () => {
		const { state, events, path } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 1 }),
			[2, 2],
		);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.position).toBe(18);
		expect(path).toEqual([15, 16, 17, 18]);
		expect(events).toContainEqual({ type: "escape", playerId: 0, method: "doubles", amount: 0 });
	});

	it("payEscape frees a trapped player for 50 CR and moves", () => {
		const { state, events } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true }),
			[1, 2],
			{ payEscape: true },
		);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.credits).toBe(1450);
		expect(events).toContainEqual({ type: "escape", playerId: 0, method: "pay", amount: 50 });
	});

	it("payEscape with fewer than 50 CR counts as a failed attempt and stays", () => {
		const { state, events } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true, credits: 30 }),
			[1, 2],
			{ payEscape: true },
		);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		expect(state.players[0]?.credits).toBe(30);
		expect(events).toContainEqual({ type: "escape-fail", playerId: 0, attempts: 1 });
	});

	it("auto-pays 50 CR on the 3rd failed attempt when affordable", () => {
		const { state, events } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 }),
			[1, 2],
		);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.credits).toBe(1450);
		expect(events).toContainEqual({ type: "escape", playerId: 0, method: "auto-pay", amount: 50 });
	});

	it("stays trapped on the 3rd failed attempt when broke, capping attempts at 3", () => {
		const { state } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 10 }),
			[1, 2],
		);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(3);
		expect(state.players[0]?.credits).toBe(10);
	});

	it("escape movement re-checks wormholes (14 + 7 warps 21 → 7 with grant)", () => {
		const { state, events } = rollDiceAndMove(
			at(createGame(2), 14, { inBlackHole: true }),
			[3, 4],
			{ payEscape: true },
		);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1500 - 50 + 200);
		expect(events).toContainEqual({ type: "warp", playerId: 0, from: 21, to: 7 });
	});

	it("doubles do not grant an extra turn — endTurn is explicit", () => {
		const { state } = rollDiceAndMove(createGame(2), [3, 3]);
		expect(state.currentPlayerIndex).toBe(0);
		expect(endTurn(state).currentPlayerIndex).toBe(1);
	});
});
