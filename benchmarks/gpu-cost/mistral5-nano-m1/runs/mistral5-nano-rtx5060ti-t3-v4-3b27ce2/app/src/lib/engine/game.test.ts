import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	endTurn,
	payBlackHoleFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { BlackHoleStatus, GamePhase, GameState } from "./types";

function fixture(
	position: number,
	options: {
		credits?: number;
		blackHole?: BlackHoleStatus;
		phase?: GamePhase;
		currentPlayerIndex?: number;
	} = {},
): GameState {
	const base = createGame(2);
	return {
		...base,
		players: base.players.map((player, index) =>
			index === 0
				? {
						...player,
						position,
						credits: options.credits ?? player.credits,
						blackHole: options.blackHole ?? { status: "free" },
					}
				: player,
		),
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: options.phase ?? "ready",
	};
}

function trapped(failedRolls = 0): BlackHoleStatus {
	return { status: "trapped", failedRolls };
}

function roll(state: GameState, first: number, second: number) {
	return rollDiceAndMove(state, () => [first, second]);
}

describe("board data", () => {
	it("contains the canonical 28 unique spaces and corners", () => {
		expect(BOARD).toHaveLength(28);
		expect(new Set(BOARD.map((space) => space.index)).size).toBe(28);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(getSpace(0)).toMatchObject({ name: "Earth", corner: "earth" });
		expect(getSpace(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(getSpace(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(getSpace(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(getSpace(27)).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("has complete pricing and rent tiers for all sixteen properties", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		expect(properties).toHaveLength(16);
		for (const space of properties) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rents.base).toBeGreaterThan(0);
			expect(space.rents.outpost1).toBeGreaterThan(space.rents.base);
			expect(space.rents.outpost2).toBeGreaterThan(space.rents.outpost1);
			expect(space.rents.outpost3).toBeGreaterThan(space.rents.outpost2);
			expect(space.rents.starbase).toBeGreaterThan(space.rents.outpost3);
		}
	});

	it("rejects invalid lookups and negative ring steps", () => {
		expect(() => getSpace(-1)).toThrow();
		expect(() => getSpace(28)).toThrow();
		expect(() => getSpace(1.5)).toThrow();
	});
});

describe("mission creation and turns", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starting reserves", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("ready");
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.blackHole).toEqual({ status: "free" });
		}
	});

	it.each([0, 1, 5, -2])("rejects invalid player count %i", (count) => {
		expect(() => createGame(count)).toThrow(/two and four/);
	});

	it.each([2, 3, 4])("rotates through all %i active players", (count) => {
		let state = createGame(count);
		const visited: number[] = [];
		for (let turn = 0; turn < count; turn += 1) {
			visited.push(state.currentPlayerIndex);
			state = roll(state, 1, 1).state;
			expect(state.phase).toBe("awaiting-end-turn");
			state = endTurn(state);
			expect(state.phase).toBe("ready");
		}
		expect(visited).toEqual(Array.from({ length: count }, (_, index) => index));
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("does not mutate the input state during a roll", () => {
		const state = fixture(26);
		const snapshot = structuredClone(state);
		const result = roll(state, 2, 2);
		expect(state).toEqual(snapshot);
		expect(result.state).not.toBe(state);
		expect(result.state.players).not.toBe(state.players);
		expect(result.state.players[0]?.position).toBe(2);
	});

	it("guards out-of-phase rolls and end turns", () => {
		const rolled = roll(createGame(2), 1, 1).state;
		expect(() => roll(rolled, 1, 1)).toThrow(/ready phase/);
		expect(() => endTurn(createGame(2))).toThrow(/after a roll/);
	});
});

describe("movement and Earth grants", () => {
	it("wraps from 26 through Earth to 2 and pays once", () => {
		const result = roll(fixture(26), 2, 2);
		expect(result.move.path).toEqual([27, 0, 1, 2]);
		expect(result.move.finalPosition).toBe(2);
		expect(result.move.earthGrants).toBe(1);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("pays when landing on Earth without paying for starting there", () => {
		const landing = roll(fixture(24), 2, 2);
		expect(landing.move.finalPosition).toBe(0);
		expect(landing.move.earthGrants).toBe(1);
		expect(landing.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);

		const departure = roll(fixture(0), 1, 1);
		expect(departure.move.earthGrants).toBe(0);
		expect(departure.state.players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("rejects malformed injected dice", () => {
		for (const dice of [[0, 1], [1, 7], [1], [1, 2, 3], [1.5, 2]]) {
			expect(() => rollDiceAndMove(createGame(2), () => dice)).toThrow(/two values/);
		}
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta once without an Earth grant", () => {
		const result = roll(fixture(5), 1, 1);
		expect(result.move.path).toEqual([6, 7]);
		expect(result.move.warp).toMatchObject({ from: 7, to: 21 });
		expect(result.move.finalPosition).toBe(21);
		expect(result.move.earthGrants).toBe(0);
		expect(result.state.players[0]?.position).toBe(21);
	});

	it("warps Beta to Alpha, crosses Earth, and does not chain", () => {
		const result = roll(fixture(19), 1, 1);
		expect(result.move.warp).toMatchObject({ from: 21, to: 7 });
		expect(result.move.warp?.path).toContain(0);
		expect(result.move.finalPosition).toBe(7);
		expect(result.move.earthGrants).toBe(1);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.state.players[0]?.position).toBe(7);
	});
});

describe("black hole", () => {
	it("captures a ship that lands on space 14", () => {
		const result = roll(fixture(12), 1, 1);
		expect(result.move.finalPosition).toBe(14);
		expect(result.move.captured).toBe(true);
		expect(result.state.players[0]?.blackHole).toEqual(trapped());
		expect(result.state.phase).toBe("awaiting-end-turn");
	});

	it("lets doubles escape before any automatic fuel payment", () => {
		const result = roll(fixture(14, { blackHole: trapped(2), credits: 40 }), 3, 3);
		expect(result.state.players[0]?.position).toBe(20);
		expect(result.state.players[0]?.blackHole).toEqual({ status: "free" });
		expect(result.state.players[0]?.credits).toBe(40);
		expect(result.move.fuelSpent).toBe(0);
	});

	it("pays fuel explicitly, stays at 14, and then ends the turn", () => {
		const paid = payBlackHoleFuel(fixture(14, { blackHole: trapped(), credits: 100 }));
		expect(paid.players[0]).toMatchObject({
			position: 14,
			credits: 100 - BLACK_HOLE_FUEL_COST,
			blackHole: { status: "free" },
		});
		expect(paid.phase).toBe("awaiting-end-turn");
		expect(endTurn(paid).currentPlayerIndex).toBe(1);
	});

	it("counts failed rolls and auto-pays on the third failed roll", () => {
		const first = roll(fixture(14, { blackHole: trapped() }), 1, 2);
		expect(first.state.players[0]?.blackHole).toEqual(trapped(1));
		expect(first.state.players[0]?.position).toBe(14);
		expect(first.move.blackHoleFailed).toBe(true);

		const third = roll(fixture(14, { blackHole: trapped(2), credits: 100 }), 1, 2);
		expect(third.state.players[0]?.blackHole).toEqual({ status: "free" });
		expect(third.state.players[0]?.credits).toBe(50);
		expect(third.move.fuelSpent).toBe(BLACK_HOLE_FUEL_COST);
	});

	it("never overdraws and retries auto-pay on later failed turns", () => {
		const broke = roll(fixture(14, { blackHole: trapped(2), credits: 40 }), 1, 2);
		expect(broke.state.players[0]?.credits).toBe(40);
		expect(broke.state.players[0]?.blackHole).toEqual(trapped(3));

		const recovered = roll(fixture(14, { blackHole: trapped(3), credits: 100 }), 1, 2);
		expect(recovered.state.players[0]?.credits).toBe(50);
		expect(recovered.state.players[0]?.blackHole).toEqual({ status: "free" });
	});

	it("rejects unaffordable or invalid fuel payments", () => {
		expect(() => payBlackHoleFuel(fixture(14, { blackHole: trapped(), credits: 49 }))).toThrow(
			/Insufficient credits/,
		);
		expect(() => payBlackHoleFuel(createGame(2))).toThrow(/trapped player/);
		expect(() =>
			payBlackHoleFuel(fixture(14, { blackHole: trapped(), phase: "awaiting-end-turn" })),
		).toThrow(/ready phase/);
	});
});
