import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import { type GameState, STARTING_CREDITS } from "./types";

function atPosition(state: GameState, pos: number, credits?: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === 0 ? { ...p, position: pos, credits: credits ?? p.credits } : p,
		),
	};
}

function trapped(state: GameState, turns = 0, credits?: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === 0
				? {
						...p,
						position: 14,
						inBlackHole: true,
						blackHoleTurns: turns,
						credits: credits ?? p.credits,
					}
				: p,
		),
	};
}

describe("board invariants", () => {
	it("has 28 spaces with index === position", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((s, i) => {
			expect(s.index).toBe(i);
		});
	});

	it("pins the four corners and The Moon", () => {
		expect(BOARD[0]).toMatchObject({ name: "Earth", kind: "go" });
		expect(BOARD[7]).toMatchObject({ name: "Wormhole Alpha", kind: "wormhole" });
		expect(BOARD[14]).toMatchObject({ name: "Black Hole", kind: "blackhole" });
		expect(BOARD[21]).toMatchObject({ name: "Wormhole Beta", kind: "wormhole" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("follows pair -> galaxy -> card rhythm on every side", () => {
		const kinds = BOARD.map((s) => s.kind);
		for (const start of [1, 8, 15, 22]) {
			expect(kinds.slice(start, start + 6)).toEqual([
				"property",
				"property",
				"galaxy",
				expect.stringMatching(/^(anomaly|subspace)$/),
				"property",
				"property",
			]);
		}
		expect(BOARD.filter((s) => s.kind === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "subspace")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
	});

	it("prices ascend and every property/galaxy has rent tiers", () => {
		const prices = BOARD.filter((s) => s.kind === "property").map((s) => s.price);
		expect(prices).toEqual([...prices].sort((a, b) => a - b));
		for (const s of BOARD) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect(s.rentTiers.length).toBe(s.kind === "property" ? 5 : 4);
			} else {
				expect("price" in s).toBe(false);
			}
		}
	});
});

describe("createGame / endTurn", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starting credits", (n) => {
		const g = createGame(n as 2 | 3 | 4);
		expect(g.players).toHaveLength(n);
		for (const p of g.players) {
			expect(p).toMatchObject({
				credits: STARTING_CREDITS,
				position: 0,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
		}
		expect(g.currentPlayerIndex).toBe(0);
		expect(g.lastRoll).toBeNull();
	});

	it("rotates through 2, 3 and 4 players", () => {
		for (const n of [2, 3, 4] as const) {
			let g = createGame(n);
			for (let i = 1; i <= n; i++) {
				g = endTurn(g);
				expect(g.currentPlayerIndex).toBe(i % n);
			}
		}
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 2)).toThrow(RangeError);
		expect(() => createGame(2.5 as 2)).toThrow(RangeError);
	});
});

describe("movement", () => {
	it("moves by the dice total and records path + lastRoll", () => {
		const r = rollDiceAndMove(createGame(2), { dice: [2, 3] });
		expect(r.state.players[0]?.position).toBe(5);
		expect(r.path).toEqual([1, 2, 3, 4, 5]);
		expect(r.state.lastRoll).toEqual([2, 3]);
		expect(r.events).toEqual([]);
	});

	it("wraps 26 + 4 -> 2 and pays the Earth grant once", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 26), { dice: [2, 2] });
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(r.events).toContainEqual({ type: "earth-grant", playerId: 0, amount: 200 });
	});

	it("pays the grant when landing exactly on Earth", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 25), { dice: [1, 2] });
		expect(r.state.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
	});

	it("derives dice from an injected rng", () => {
		const seq = [0, 0.999];
		const r = rollDiceAndMove(createGame(2), { rng: () => seq.shift() ?? 0 });
		expect(r.dice).toEqual([1, 6]);
	});

	it("prefers explicit dice over rng", () => {
		const r = rollDiceAndMove(createGame(2), {
			dice: [3, 4],
			rng: () => {
				throw new Error("rng must not be called");
			},
		});
		expect(r.dice).toEqual([3, 4]);
	});

	it("rejects invalid dice and out-of-range rng", () => {
		expect(() => rollDiceAndMove(createGame(2), { dice: [0, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { dice: [7, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { dice: [1.5, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => 1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => -0.1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2))).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("warps 7 -> 21 with no Earth grant", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 5), { dice: [1, 1] });
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(r.path).toEqual([6, 7]);
		expect(r.events).toContainEqual({ type: "wormhole", playerId: 0, from: 7, to: 21 });
	});

	it("warps 21 -> 7 and collects the Earth grant", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 18), { dice: [1, 2] });
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(r.events).toContainEqual({ type: "wormhole", playerId: 0, from: 21, to: 7 });
	});

	it("does not double-pay when the initial wrap already granted Earth", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 26), { dice: [4, 5] });
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(r.events.filter((e) => e.type === "earth-grant")).toHaveLength(1);
	});
});

describe("black hole", () => {
	it("traps on landing at 14", () => {
		const r = rollDiceAndMove(atPosition(createGame(2), 11), { dice: [1, 2] });
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(r.events).toContainEqual({ type: "trapped", playerId: 0 });
	});

	it("does not move on non-doubles and counts turns", () => {
		const r = rollDiceAndMove(trapped(createGame(2), 0), { dice: [1, 2] });
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		expect(r.path).toEqual([]);
		expect(r.state.turnCount).toBe(1);
	});

	it("escapes free on doubles and moves normally (can warp)", () => {
		const r = rollDiceAndMove(trapped(createGame(2), 1), { dice: [3, 3] });
		expect(r.state.players[0]).toMatchObject({ position: 20, inBlackHole: false });
		expect(r.events).toContainEqual({ type: "escaped", playerId: 0, method: "doubles" });
	});

	it("auto-pays 50 CR on the 3rd non-double and moves", () => {
		const r = rollDiceAndMove(trapped(createGame(2), 2), { dice: [1, 3] });
		expect(r.state.players[0]).toMatchObject({
			position: 18,
			inBlackHole: false,
			credits: STARTING_CREDITS - 50,
		});
		expect(r.events).toContainEqual({ type: "escaped", playerId: 0, method: "auto-paid" });
	});

	it("stays trapped on the 3rd non-double when unaffordable, and retries later", () => {
		const r = rollDiceAndMove(trapped(createGame(2), 2, 40), { dice: [1, 3] });
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 3,
			credits: 40,
		});
		const retry = rollDiceAndMove(
			{ ...r.state, players: r.state.players.map((p, i) => (i === 0 ? { ...p, credits: 60 } : p)) },
			{ dice: [1, 1] },
		);
		expect(retry.state.players[0]?.inBlackHole).toBe(false);
	});

	it("voluntary pay escapes without moving; no-ops when untrapped or poor", () => {
		const escaped = payBlackHoleEscape(trapped(createGame(2)));
		expect(escaped.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			credits: STARTING_CREDITS - 50,
		});
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
		const poor = trapped(createGame(2), 0, 49);
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});
});

describe("immutability", () => {
	it("never mutates the input state", () => {
		const before = createGame(2);
		const snapshot = structuredClone(before);
		rollDiceAndMove(before, { dice: [3, 3] });
		endTurn(before);
		payBlackHoleEscape(before);
		expect(before).toEqual(snapshot);
	});
});
