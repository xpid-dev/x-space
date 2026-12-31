import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, PlayerCount, Rng } from "./types";

function rngFor(...values: number[]): Rng {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) throw new Error("Dice RNG queue exhausted.");
		return value;
	};
}

function roll(state: GameState, first: number, second: number) {
	return rollDiceAndMove(state, rngFor((first - 1) / 6, (second - 1) / 6));
}

function at(
	state: GameState,
	position: number,
	credits = 1500,
	inBlackHole = false,
	blackHoleTurns = 0,
): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex
				? { ...player, position, credits, inBlackHole, blackHoleTurns }
				: player,
		),
		turn: { phase: "awaiting-roll" },
	};
}

describe("board contract", () => {
	it("contains the complete unique clockwise ring and corner invariants", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(new Set(BOARD.map((space) => space.index)).size).toBe(28);
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", index: EARTH_INDEX });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha", index: 7 });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole", index: 14 });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta", index: 21 });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon", index: 27 });
	});

	it("gives every space complete pricing, rent, color, and deck metadata", () => {
		for (const space of BOARD) {
			expect(space.name).not.toBe("");
			expect(space.color).toMatch(/^#[0-9a-f]{6}$/i);
			expect(space.price).toBeGreaterThanOrEqual(0);
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rents).toHaveLength(5);
				expect(space.rents.every((rent) => rent > 0)).toBe(true);
			}
			if (space.kind === "card") expect(space.deck).toMatch(/^(anomaly|transmission)$/);
			if (space.kind === "corner" || space.kind === "card") {
				expect(space.price).toBe(0);
				expect(space.rents).toEqual([]);
			}
		}
	});
});

describe("game setup and turns", () => {
	it.each([2, 3, 4] as PlayerCount[])(
		"creates %i players at Earth with starting reserves",
		(count) => {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(
				state.players.every((player) => player.position === 0 && player.credits === 1500),
			).toBe(true);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turn.phase).toBe("awaiting-roll");
		},
	);

	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});

	it.each([2, 3, 4] as PlayerCount[])(
		"rotates through all %i active players and increments rounds",
		(count) => {
			let state = createGame(count);
			for (let turn = 0; turn < count; turn += 1) {
				const result = roll(state, 1, 1);
				expect(result.state.players[state.currentPlayerIndex]?.position).toBe(2);
				state = endTurn(result.state);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(2);
		},
	);

	it("does not allow ending an unresolved turn or rolling twice", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow("Roll the dice");
		const result = roll(state, 1, 2);
		expect(() => rollDiceAndMove(result.state, rngFor(0, 0))).toThrow("already resolved");
		expect(() => payBlackHoleEscape(result.state)).toThrow("no failed trapped roll");
	});
});

describe("movement and Earth grants", () => {
	it("wraps from 26 through Earth to 2 and awards exactly one grant", () => {
		const result = roll(at(createGame(2), 26), 2, 2);
		expect(result.to).toBe(2);
		expect(result.path.map((step) => step.index)).toEqual([27, 0, 1, 2]);
		expect(result.state.players[0]?.credits).toBe(1700);
		expect(result.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("awards a grant when landing exactly on Earth", () => {
		const result = roll(at(createGame(2), 22), 3, 3);
		expect(result.to).toBe(0);
		expect(result.state.players[0]?.credits).toBe(1700);
		expect(result.events).toContainEqual({ type: "earth", index: 0, amount: 200 });
	});

	it("does not award a grant merely for starting at Earth", () => {
		const result = roll(at(createGame(2), 0), 1, 1);
		expect(result.to).toBe(2);
		expect(result.state.players[0]?.credits).toBe(1500);
		expect(result.events).not.toContainEqual({ type: "earth", index: 0, amount: 200 });
	});

	it("keeps the input state immutable", () => {
		const state = at(createGame(2), 26);
		const snapshot = JSON.stringify(state);
		roll(state, 2, 2);
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});

describe("wormholes", () => {
	it("warps Alpha forward once to Beta without recursive warping", () => {
		const result = roll(at(createGame(2), 5), 1, 1);
		expect(result.to).toBe(WORMHOLE_BETA_INDEX);
		expect(result.events).toContainEqual({ type: "warp", from: 7, to: 21 });
		expect(result.path.filter((step) => step.leg === "warp")).toHaveLength(14);
		expect(result.state.players[0]?.credits).toBe(1500);
	});

	it("warps Beta through Earth to Alpha and awards one grant", () => {
		const result = roll(at(createGame(2), 19), 1, 1);
		expect(result.to).toBe(WORMHOLE_ALPHA_INDEX);
		expect(result.events).toContainEqual({ type: "warp", from: 21, to: 7 });
		expect(result.path.filter((step) => step.index === 0)).toHaveLength(1);
		expect(result.state.players[0]?.credits).toBe(1700);
	});
});

describe("Black Hole recovery", () => {
	it("traps a ship that lands on Space 14 at zero turns", () => {
		const result = roll(at(createGame(2), 12), 1, 1);
		expect(result.to).toBe(BLACK_HOLE_INDEX);
		expect(result.state.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 0 });
		expect(result.events).toContainEqual({ type: "black-hole", index: 14 });
	});

	it("keeps a non-double trapped and offers a paid escape using the same roll", () => {
		const failed = roll(at(createGame(2), 14, 1500, true, 0), 1, 2);
		expect(failed.state.players[0]).toMatchObject({
			position: 14,
			credits: 1500,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		expect(failed.state.turn.phase).toBe("escape-choice");
		expect(failed.path).toEqual([]);

		const paid = payBlackHoleEscape(failed.state);
		expect(paid.state.players[0]).toMatchObject({
			position: 17,
			credits: 1450,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.escape).toEqual({ method: "paid", cost: 50 });
		expect(paid.path.every((step) => step.leg === "escape")).toBe(true);
	});

	it("releases on doubles without charging fuel", () => {
		const result = roll(at(createGame(2), 14, 1500, true, 2), 1, 1);
		expect(result.state.players[0]).toMatchObject({
			position: 16,
			credits: 1500,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.escape).toEqual({ method: "doubles", cost: 0 });
	});

	it("automatically pays on the third failed roll when affordable", () => {
		const result = roll(at(createGame(2), 14, 1500, true, 2), 1, 2);
		expect(result.state.players[0]).toMatchObject({
			position: 17,
			credits: 1450,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.escape).toEqual({ method: "auto", cost: 50 });
		expect(result.state.turn.phase).toBe("awaiting-end");
	});

	it("does not charge or mutate an unaffordable manual payment", () => {
		const failed = roll(at(createGame(2), 14, 49, true, 0), 1, 2);
		const snapshot = JSON.stringify(failed.state);
		expect(() => payBlackHoleEscape(failed.state)).toThrow(RangeError);
		expect(JSON.stringify(failed.state)).toBe(snapshot);
		expect(failed.state.players[0]?.credits).toBe(49);
	});

	it("leaves an unaffordable third-turn auto-pay trapped but allows end turn", () => {
		const failed = roll(at(createGame(2), 14, 49, true, 2), 1, 2);
		expect(failed.state.turn).toMatchObject({ phase: "escape-choice", autoPayFailed: true });
		expect(failed.state.players[0]).toMatchObject({ position: 14, credits: 49, blackHoleTurns: 3 });
		const next = endTurn(failed.state);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[0]).toMatchObject({ position: 14, credits: 49, inBlackHole: true });
	});
});

describe("dice input validation", () => {
	it("rejects RNG values outside the unit interval", () => {
		expect(() => rollDiceAndMove(createGame(2), rngFor(-0.1, 0))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), rngFor(0, 1))).toThrow(RangeError);
	});
});
