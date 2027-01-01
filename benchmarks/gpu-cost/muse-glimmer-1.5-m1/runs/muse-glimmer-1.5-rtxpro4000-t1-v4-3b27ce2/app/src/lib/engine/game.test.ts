import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

/** Stub rng returning the two die faces as unit floats. */
function rngFor(d1: number, d2: number): () => number {
	const values = [(d1 - 0.5) / 6, (d2 - 0.5) / 6];
	let i = 0;
	return () => {
		const v = values[i];
		i += 1;
		if (v === undefined) throw new Error("rng exhausted");
		return v;
	};
}

function at(
	state: GameState,
	position: number,
	patch: Partial<GameState["players"][number]> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position, ...patch } : p)),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
		}
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("rejects counts outside 2..4", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
		expect(() => createGame(0)).toThrow(RangeError);
	});

	it("rotates turns and wraps with endTurn", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnCount).toBe(1);
	});
});

describe("board", () => {
	it("has 28 uniquely indexed spaces with canonical corners", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(spaceAt(0)).toMatchObject({ name: "Earth", corner: "earth" });
		expect(spaceAt(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("has 16 properties in 8 pairs, 4 galaxies, 4 cards with alternating decks", () => {
		const props = BOARD.filter(
			(s): s is Extract<typeof s, { kind: "property" }> => s.kind === "property",
		);
		expect(props).toHaveLength(16);
		expect(new Set(props.map((p) => p.group)).size).toBe(8);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(
			BOARD.filter((s): s is Extract<typeof s, { kind: "card" }> => s.kind === "card").map(
				(s) => s.deck,
			),
		).toEqual(["anomaly", "subspace", "anomaly", "subspace"]);
	});
});

describe("movement", () => {
	it("advances by the roll and returns the stepped path", () => {
		const { state, roll, path } = rollDiceAndMove(createGame(2), rngFor(3, 4));
		expect(roll).toEqual([3, 4]);
		expect(path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		// Roll 7 lands on wormhole Alpha and warps to 21.
		expect(state.players[0]?.position).toBe(21);
	});

	it("wraps 26 -> 2 awarding the Earth grant once", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 26), rngFor(3, 3));
		expect(state.players[0]?.position).toBe(4); // 26+6=32 -> 4, then? no wormhole
		expect(state.players[0]?.credits).toBe(1700);
		expect(events).toContainEqual({
			type: "earth-grant",
			playerId: 0,
			amount: 200,
			reason: "pass",
		});
	});

	it("landing exactly on Earth grants +200", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 25), rngFor(1, 2));
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(1700);
		expect(events).toContainEqual({
			type: "earth-grant",
			playerId: 0,
			amount: 200,
			reason: "land",
		});
	});

	it("does not grant Earth without crossing it", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 10), rngFor(2, 3));
		expect(state.players[0]?.position).toBe(15);
		expect(state.players[0]?.credits).toBe(1500);
		expect(events).toHaveLength(0);
	});

	it("warps Alpha 7 -> 21 without payout", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 4), rngFor(1, 2));
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(1500);
		expect(events).toContainEqual({ type: "wormhole-warp", playerId: 0, from: 7, to: 21 });
	});

	it("warps Beta 21 -> 7 with Earth payout", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 19), rngFor(1, 1));
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1700);
		expect(events).toContainEqual({ type: "wormhole-warp", playerId: 0, from: 21, to: 7 });
		expect(events).toContainEqual({
			type: "earth-grant",
			playerId: 0,
			amount: 200,
			reason: "warp",
		});
	});

	it("passing through a wormhole without landing does not warp", () => {
		const { state, events } = rollDiceAndMove(at(createGame(2), 5), rngFor(3, 4));
		expect(state.players[0]?.position).toBe(12);
		expect(events.some((e) => e.type === "wormhole-warp")).toBe(false);
	});

	it("does not advance the turn", () => {
		const { state } = rollDiceAndMove(createGame(2), rngFor(1, 2));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.lastRoll).toEqual([1, 2]);
	});

	it("never mutates the input state", () => {
		const before = createGame(2);
		const snapshot = JSON.stringify(before);
		rollDiceAndMove(before, rngFor(3, 3));
		expect(JSON.stringify(before)).toBe(snapshot);
	});

	it("rejects rng values outside [0, 1)", () => {
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => -0.1)).toThrow(RangeError);
	});
});

describe("black hole", () => {
	function trapped(): GameState {
		const state = at(createGame(2), 12);
		const result = rollDiceAndMove(state, rngFor(1, 1));
		expect(result.state.players[0]?.position).toBe(14);
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(result.state.players[0]?.blackHoleTurns).toBe(0);
		return result.state;
	}

	it("traps on landing at 14", () => {
		const { events } = rollDiceAndMove(at(createGame(2), 12), rngFor(1, 1));
		expect(events).toContainEqual({ type: "black-hole-captured", playerId: 0 });
	});

	it("doubles escape for free and move", () => {
		const { state, events, path } = rollDiceAndMove(trapped(), rngFor(2, 2));
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.position).toBe(18);
		expect(state.players[0]?.credits).toBe(1500);
		expect(path).toEqual([15, 16, 17, 18]);
		expect(events).toContainEqual({ type: "black-hole-escape", playerId: 0, method: "doubles" });
	});

	it("payFuel escapes for 50 CR and moves", () => {
		const { state, events } = rollDiceAndMove(trapped(), rngFor(1, 2), { payFuel: true });
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.credits).toBe(1450);
		expect(events).toContainEqual({ type: "black-hole-escape", playerId: 0, method: "fuel" });
	});

	it("unaffordable fuel stays trapped without going negative", () => {
		const poor = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 30 } : p)),
		};
		const { state, events } = rollDiceAndMove(poor, rngFor(1, 2), { payFuel: true });
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.credits).toBe(30);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		expect(events).toContainEqual({ type: "black-hole-stayed", playerId: 0, turns: 1 });
	});

	it("non-doubles without fuel stays trapped and increments turns", () => {
		const { state, path } = rollDiceAndMove(trapped(), rngFor(1, 2));
		expect(state.players[0]?.position).toBe(14);
		expect(path).toEqual([]);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
	});

	it("auto-pays on the 3rd trapped turn when affordable", () => {
		let state = trapped();
		state = rollDiceAndMove(state, rngFor(1, 2)).state;
		state = rollDiceAndMove(state, rngFor(1, 3)).state;
		const { state: freed, events } = rollDiceAndMove(state, rngFor(1, 2));
		expect(freed.players[0]?.inBlackHole).toBe(false);
		expect(freed.players[0]?.position).toBe(17);
		expect(freed.players[0]?.credits).toBe(1450);
		expect(events).toContainEqual({ type: "black-hole-escape", playerId: 0, method: "auto-fuel" });
	});

	it("doubles take precedence over paying fuel", () => {
		const { state, events } = rollDiceAndMove(trapped(), rngFor(3, 3), { payFuel: true });
		expect(state.players[0]?.credits).toBe(1500);
		expect(events).toContainEqual({ type: "black-hole-escape", playerId: 0, method: "doubles" });
	});
});
