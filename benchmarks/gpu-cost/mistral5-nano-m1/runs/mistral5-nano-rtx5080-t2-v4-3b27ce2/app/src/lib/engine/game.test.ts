import { describe, expect, it } from "vitest";
import { BLACK_HOLE_FUEL_COST, BOARD, BOARD_SIZE, EARTH_GRANT, getSpace } from "./board";
import { createGame, endTurn, payFuel, rollDiceAndMove, STARTING_CREDITS } from "./game";
import type { GameState, PlayerCount } from "./types";

function rngFor(...values: number[]): () => number {
	let index = 0;
	return () => {
		const value = values[Math.min(index, values.length - 1)] ?? 1;
		index += 1;
		return (value - 1) / 6;
	};
}

function stateAt(position: number, credits = STARTING_CREDITS): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("Missing test player");
	state.players[0] = { ...player, position, credits };
	return state;
}

function trappedState(turns = 0, credits = STARTING_CREDITS): GameState {
	const state = stateAt(14, credits);
	const player = state.players[0];
	if (!player) throw new Error("Missing test player");
	state.players[0] = { ...player, inBlackHole: true, blackHoleTurns: turns };
	return state;
}

function roll(state: GameState, ...dice: number[]) {
	return rollDiceAndMove(state, rngFor(...dice));
}

describe("canonical board", () => {
	it("contains the complete unique 28-space ring and fixed corners", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(new Set(BOARD.map((space) => space.position)).size).toBe(28);
		expect(BOARD.map((space) => space.position)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(getSpace(0)).toMatchObject({ kind: "corner", mechanic: "earth" });
		expect(getSpace(7)).toMatchObject({ kind: "corner", mechanic: "wormholeAlpha" });
		expect(getSpace(14)).toMatchObject({ kind: "corner", mechanic: "blackHole" });
		expect(getSpace(21)).toMatchObject({ kind: "corner", mechanic: "wormholeBeta" });
		expect(getSpace(27)).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("provides prices and rent tiers for every purchasable sector", () => {
		for (const space of BOARD) {
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rentTiers).toHaveLength(4);
			}
		}
		expect(() => getSpace(28)).toThrow(RangeError);
	});
});

describe("game creation and turn rotation", () => {
	it.each([2, 3, 4] as const)("creates and rotates a %i-player mission", (count: PlayerCount) => {
		let state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((player) => player.position === 0 && player.credits === 1500)).toBe(
			true,
		);
		for (let index = 0; index < count; index += 1) {
			expect(state.currentPlayerIndex).toBe(index);
			state = roll(state, 1, 1).state;
			state = endTurn(state);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaitingRoll");
	});

	it("rejects invalid player counts at runtime", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});

	it("does not mutate the input state during a roll", () => {
		const state = stateAt(4);
		const snapshot = structuredClone(state);
		roll(state, 2, 3);
		expect(state).toEqual(snapshot);
	});
});

describe("normal movement and Earth grants", () => {
	it("wraps 26 to 2 and awards Earth exactly once", () => {
		const result = roll(stateAt(26), 2, 2);
		expect(result.state.players[0]?.position).toBe(2);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(result.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("awards Earth when landing exactly on space zero", () => {
		const result = roll(stateAt(24), 2, 2);
		expect(result.state.players[0]?.position).toBe(0);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.path).toEqual([25, 26, 27, 0]);
	});

	it("does not award Earth on an ordinary non-crossing roll", () => {
		const result = roll(stateAt(1), 1, 2);
		expect(result.state.players[0]?.position).toBe(4);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.events).toEqual([]);
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta without recursively warping Beta back", () => {
		const result = roll(stateAt(5), 1, 1);
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.path).toEqual([6, 7]);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.events).toContainEqual({ type: "warp", from: 7, to: 21, passesEarth: false });
	});

	it("warps Beta to Alpha, crosses Earth, and pays one grant", () => {
		const result = roll(stateAt(19), 1, 1);
		expect(result.state.players[0]?.position).toBe(7);
		expect(result.path).toEqual([20, 21]);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.events).toContainEqual({ type: "earth", position: 0, amount: EARTH_GRANT });
		expect(result.events).toContainEqual({ type: "warp", from: 21, to: 7, passesEarth: true });
	});
});

describe("black hole", () => {
	it("passes space 14 without trapping", () => {
		const result = roll(stateAt(10), 2, 4);
		expect(result.path).toEqual([11, 12, 13, 14, 15, 16]);
		expect(result.state.players[0]).toMatchObject({ position: 16, inBlackHole: false });
		expect(result.events.some((event) => event.type === "trap")).toBe(false);
	});

	it("traps on landing and resets the escape counter", () => {
		const result = roll(stateAt(12), 1, 1);
		expect(result.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(result.state.phase).toBe("awaitingEndTurn");
		expect(result.events).toContainEqual({ type: "trap", position: 14 });
	});

	it("escapes on doubles and moves by the roll", () => {
		const result = roll(trappedState(1), 3, 3);
		expect(result.state.players[0]).toMatchObject({
			position: 20,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.path).toEqual([15, 16, 17, 18, 19, 20]);
		expect(result.events).toContainEqual({
			type: "escape",
			reason: "doubles",
			from: 14,
			to: 20,
		});
	});

	it("holds a failed trapped roll and pays fuel through the same movement resolver", () => {
		const held = roll(trappedState(), 1, 2);
		expect(held.state.players[0]).toMatchObject({ position: 14, blackHoleTurns: 1 });
		expect(held.state.phase).toBe("awaitingFuelOrEnd");
		expect(held.state.pendingDice?.total).toBe(3);
		const paid = payFuel(held.state);
		expect(paid.state.players[0]).toMatchObject({
			position: 17,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.state.pendingDice).toBeNull();
		expect(paid.events).toContainEqual({
			type: "escape",
			reason: "fuel",
			from: 14,
			to: 17,
		});
	});

	it("uses the wormhole and Earth rules for a paid escape", () => {
		const held = roll(trappedState(), 1, 6);
		const paid = payFuel(held.state);
		expect(paid.state.players[0]?.position).toBe(7);
		expect(paid.state.players[0]?.credits).toBe(
			STARTING_CREDITS - BLACK_HOLE_FUEL_COST + EARTH_GRANT,
		);
		expect(paid.events).toContainEqual({ type: "warp", from: 21, to: 7, passesEarth: true });
	});

	it("auto-pays after three actual failed trapped rolls", () => {
		let state = trappedState(0, 100);
		for (let turn = 1; turn <= 2; turn += 1) {
			const held = roll(state, 1, 2);
			expect(held.state.phase).toBe("awaitingFuelOrEnd");
			expect(held.state.pendingDice?.total).toBe(3);
			state = endTurn(held.state);
			state = endTurn(roll(state, 1, 2).state);
		}

		const result = roll(state, 1, 2);
		expect(result.state.players[0]).toMatchObject({
			position: 17,
			credits: 50,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.state.phase).toBe("awaitingEndTurn");
		expect(result.state.pendingDice).toBeNull();
		expect(result.events).toContainEqual({
			type: "escape",
			reason: "auto-fuel",
			from: 14,
			to: 17,
		});
	});

	it("auto-pays an unfunded third failure instead of leaving the player trapped", () => {
		const result = roll(trappedState(2, 0), 1, 2);
		expect(result.state.players[0]).toMatchObject({
			position: 17,
			credits: -BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.state.phase).toBe("awaitingEndTurn");
		expect(result.state.pendingDice).toBeNull();
		expect(result.events).toContainEqual({
			type: "escape",
			reason: "auto-fuel",
			from: 14,
			to: 17,
		});
	});

	it("rejects unaffordable manual fuel without mutation", () => {
		const held = roll(trappedState(0, BLACK_HOLE_FUEL_COST - 1), 1, 2);
		const snapshot = structuredClone(held.state);
		expect(() => payFuel(held.state)).toThrow("Insufficient credits");
		expect(held.state).toEqual(snapshot);
	});
});

describe("action phase guards", () => {
	it("rejects out-of-phase rolls, fuel payments, and premature end turns", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow("Roll dice");
		expect(() => payFuel(state)).toThrow("Fuel can only");
		const rolled = roll(state, 1, 2).state;
		expect(() => roll(rolled, 1, 2)).toThrow("Cannot roll");
	});

	it("rejects invalid dice random values", () => {
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => -0.1)).toThrow(RangeError);
	});
});
