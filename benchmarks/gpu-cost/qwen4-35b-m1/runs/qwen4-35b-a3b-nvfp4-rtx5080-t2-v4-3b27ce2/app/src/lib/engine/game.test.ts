import { describe, expect, it } from "vitest";
import {
	BOARD,
	EARTH_GRANT,
	FUEL_COST,
	MAX_BLACKHOLE_TURNS,
	START_CREDITS,
	spaceAt,
} from "./board";
import { createGame, endTurn, payFuel, rollDiceAndMove } from "./game";
import { CORNER_INDICES, type DiceRng, type GameState, type Player } from "./types";

/**
 * Deterministic dice control: each die value v maps to (v - 0.5) / 6, which
 * floor(rng() * 6) + 1 inverts exactly. Sequences cycle for multi-roll tests.
 */
function diceRng(...dice: [number, number][]): DiceRng {
	const values = dice.flatMap(([a, b]) => [(a - 0.5) / 6, (b - 0.5) / 6]);
	let i = 0;
	return () => {
		const v = values[i % values.length];
		if (v === undefined) throw new Error("diceRng sequence exhausted");
		i += 1;
		return v;
	};
}

/** Deep-clone helper for immutability snapshots. */
function snapshot(state: GameState): string {
	return JSON.stringify(state);
}

/** Build a game and apply per-index player overrides (test fixture only). */
function gameWith(count: 2 | 3 | 4, overrides: Partial<Player>[] = []): GameState {
	const game = createGame(count);
	for (const [i, patch] of overrides.entries()) {
		const player = game.players[i];
		if (player) Object.assign(player, patch);
	}
	return game;
}

describe("board data (docs/1-overview.md §2)", () => {
	it("has 28 spaces with corners at 0/7/14/21 and The Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(spaceAt(0).name).toBe("Earth");
		expect(spaceAt(7).name).toBe("Wormhole Alpha");
		expect(spaceAt(14).name).toBe("Black Hole");
		expect(spaceAt(21).name).toBe("Wormhole Beta");
		expect(spaceAt(27).name).toBe("The Moon");
		expect(spaceAt(CORNER_INDICES.earth).kind).toBe("corner");
		expect(spaceAt(CORNER_INDICES.wormholeAlpha).kind).toBe("corner");
		expect(spaceAt(CORNER_INDICES.blackHole).kind).toBe("corner");
		expect(spaceAt(CORNER_INDICES.wormholeBeta).kind).toBe("corner");
	});

	it("follows the per-side rhythm: pair → galaxy → card → pair", () => {
		const galaxies = [3, 10, 17, 24];
		const cards = [4, 11, 18, 25];
		for (const g of galaxies) expect(spaceAt(g).kind).toBe("galaxy");
		for (const c of cards) expect(spaceAt(c).kind).toBe("card");
		// Every non-corner, non-galaxy, non-card space is a priced property.
		for (const space of BOARD) {
			if (space.kind === "property") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rents).toHaveLength(4);
				const [baseRent, , , maxRent] = space.rents;
				expect(baseRent).toBeLessThan(maxRent);
			}
		}
		// All 16 planets/moons across 8 pairs exist.
		const properties = BOARD.filter((s) => s.kind === "property");
		expect(properties).toHaveLength(16);
	});

	it("spaceAt wraps indices safely", () => {
		expect(spaceAt(28).index).toBe(0);
		expect(spaceAt(-1).index).toBe(27);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i commanders at Earth", (count) => {
		const game = createGame(count);
		expect(game.players).toHaveLength(count);
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.round).toBe(1);
		expect(game.turnCount).toBe(0);
		expect(game.lastRoll).toBeNull();
		for (const [i, player] of game.players.entries()) {
			expect(player.pos).toBe(0);
			expect(player.credits).toBe(START_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
			expect(player.id).toBe(i);
			expect(player.name.length).toBeGreaterThan(0);
		}
	});

	it("rejects player counts outside 2–4 at runtime", () => {
		expect(() => createGame(1 as unknown as 2)).toThrow(RangeError);
		expect(() => createGame(5 as unknown as 2)).toThrow(RangeError);
		expect(() => createGame(0 as unknown as 2)).toThrow(RangeError);
	});
});

describe("endTurn rotation", () => {
	it.each([2, 3, 4] as const)("rotates across %i players and wraps the round", (count) => {
		let game = createGame(count);
		const seen: number[] = [];
		for (let turn = 0; turn < count * 2; turn += 1) {
			seen.push(game.currentPlayerIndex);
			game = endTurn(game);
		}
		expect(seen).toEqual(Array.from({ length: count * 2 }, (_, i) => i % count));
		expect(game.round).toBe(3);
		expect(game.turnCount).toBe(count * 2);
	});

	it("does not mutate the input state", () => {
		const game = createGame(3);
		const before = snapshot(game);
		endTurn(game);
		expect(snapshot(game)).toBe(before);
	});
});

describe("movement & Earth grant", () => {
	it("advances clockwise and steps every tile in path", () => {
		const game = gameWith(2);
		const { state, outcome } = rollDiceAndMove(game, diceRng([2, 3]));
		const player = state.players[0];
		expect(player?.pos).toBe(5);
		expect(outcome.roll.total).toBe(5);
		expect(outcome.path).toEqual([1, 2, 3, 4, 5]);
		expect(player?.credits).toBe(START_CREDITS); // no wrap, no grant
	});

	it("wraps 26 → 2 and pays the Earth grant exactly once", () => {
		const game = gameWith(2, [{ pos: 26 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([1, 3]));
		const player = state.players[0];
		expect(player?.pos).toBe(2);
		expect(player?.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(outcome.earthGrant).toBe(true);
		expect(outcome.path).toEqual([27, 0, 1, 2]);
	});

	it("pays the grant when landing exactly on Earth", () => {
		const game = gameWith(2, [{ pos: 26 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([1, 1]));
		expect(state.players[0]?.pos).toBe(0);
		expect(state.players[0]?.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(outcome.earthGrant).toBe(true);
		expect(outcome.path).toEqual([27, 0]);
	});

	it("does not pay the grant when passing spaces without wrapping", () => {
		const game = gameWith(2, [{ pos: 3 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6]));
		expect(state.players[0]?.pos).toBe(15);
		expect(state.players[0]?.credits).toBe(START_CREDITS);
		expect(outcome.earthGrant).toBe(false);
	});

	it("records the roll on the settled state", () => {
		const game = gameWith(2);
		const { state } = rollDiceAndMove(game, diceRng([4, 2]));
		expect(state.lastRoll).toEqual({ dice: [4, 2], total: 6, doubles: false });
		expect(state.turnCount).toBe(0); // rollDiceAndMove does not end the turn
	});
});

describe("wormholes", () => {
	it("warps 7 → 21 without an Earth grant", () => {
		const game = gameWith(2);
		const { state, outcome } = rollDiceAndMove(game, diceRng([3, 4])); // 0 + 7 = 7
		expect(outcome.warped).toBe(true);
		expect(outcome.warpFrom).toBe(7);
		expect(outcome.warpTo).toBe(21);
		expect(state.players[0]?.pos).toBe(21);
		expect(state.players[0]?.credits).toBe(START_CREDITS); // 7 + 14 < 28: no pass
		expect(outcome.finalPos).toBe(21);
		expect(outcome.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
	});

	it("warps 21 → 7 and pays the Earth flyby grant", () => {
		const game = gameWith(2, [{ pos: 9 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6])); // 9 + 12 = 21
		expect(outcome.warped).toBe(true);
		expect(outcome.warpFrom).toBe(21);
		expect(outcome.warpTo).toBe(7);
		expect(state.players[0]?.pos).toBe(7);
		expect(state.players[0]?.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(outcome.earthGrant).toBe(true);
		expect(outcome.finalPos).toBe(7);
	});

	it("never chains warps: landing on 21 via the 7→21 warp stays at 21", () => {
		const game = gameWith(2);
		const { state, outcome } = rollDiceAndMove(game, diceRng([3, 4])); // land 7 → warp 21
		expect(state.players[0]?.pos).toBe(21); // NOT warped back to 7
		expect(outcome.finalPos).toBe(21);
	});

	it("never chains warps: landing on 7 via the 21→7 warp stays at 7", () => {
		const game = gameWith(2, [{ pos: 9 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6])); // land 21 → warp 7
		expect(state.players[0]?.pos).toBe(7); // NOT warped to 21
		expect(outcome.finalPos).toBe(7);
	});

	it("the 21→7 warp grant never stacks, even on top of prior credits", () => {
		// Commander already holding 300 CR from earlier grants; a 21→7 warp must
		// add exactly one +200 flyby grant, never double-credit the pass.
		const game = gameWith(2, [{ pos: 9, credits: START_CREDITS + 300 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6])); // 9 + 12 = 21 → warp 7
		expect(outcome.warpTo).toBe(7);
		expect(outcome.earthGrant).toBe(true);
		expect(state.players[0]?.credits).toBe(START_CREDITS + 300 + EARTH_GRANT);
	});

	it("does not warp when merely passing a wormhole", () => {
		const game = gameWith(2, [{ pos: 0 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6])); // 0 + 12 = 12, passes 7
		expect(state.players[0]?.pos).toBe(12);
		expect(outcome.warped).toBe(false);
		expect(outcome.earthGrant).toBe(false);
	});

	it("does not warp or pay when passing 21 without landing", () => {
		const game = gameWith(2, [{ pos: 10 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([6, 6])); // 10 + 12 = 22, passes 21
		expect(state.players[0]?.pos).toBe(22);
		expect(outcome.warped).toBe(false);
		expect(outcome.earthGrant).toBe(false);
		expect(state.players[0]?.credits).toBe(START_CREDITS);
	});
});

describe("black hole (Event Horizon)", () => {
	it("traps a free ship landing on 14", () => {
		const game = gameWith(2, [{ pos: 12 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([1, 1])); // 12 + 2 = 14
		const player = state.players[0];
		expect(player?.pos).toBe(14);
		expect(player?.inBlackHole).toBe(true);
		expect(player?.blackHoleTurns).toBe(0);
		expect(outcome.trapped).toBe(true);
		expect(player?.credits).toBe(START_CREDITS);
	});

	it("frees and moves a trapped player who rolls doubles", () => {
		const game = gameWith(2, [{ pos: 14, inBlackHole: true, blackHoleTurns: 1 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([3, 3])); // doubles, move 6
		const player = state.players[0];
		expect(player?.inBlackHole).toBe(false);
		expect(player?.blackHoleTurns).toBe(0);
		expect(player?.pos).toBe(20);
		expect(outcome.escapedDoubles).toBe(true);
		expect(outcome.fuelPaid).toBeNull();
		expect(outcome.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("keeps the ship trapped on non-doubles turns before turn 3", () => {
		const game = gameWith(2, [{ pos: 14, inBlackHole: true, blackHoleTurns: 0 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([2, 3]));
		const player = state.players[0];
		expect(player?.inBlackHole).toBe(true);
		expect(player?.blackHoleTurns).toBe(1);
		expect(player?.pos).toBe(14);
		expect(player?.credits).toBe(START_CREDITS);
		expect(outcome.path).toEqual([]);
		expect(outcome.escapedDoubles).toBe(false);
	});

	it("auto-pays fuel on the third trapped turn and moves by the roll", () => {
		const game = gameWith(2, [
			{ pos: 14, inBlackHole: true, blackHoleTurns: MAX_BLACKHOLE_TURNS - 1 },
		]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([1, 2])); // not doubles
		const player = state.players[0];
		expect(outcome.autoPaid).toBe(true);
		expect(outcome.fuelPaid).toBe(FUEL_COST);
		expect(player?.credits).toBe(START_CREDITS - FUEL_COST);
		expect(player?.inBlackHole).toBe(false);
		expect(player?.blackHoleTurns).toBe(0);
		expect(player?.pos).toBe(17); // 14 + 3
		expect(outcome.path).toEqual([15, 16, 17]);
	});

	it("frees for free on doubles even at the auto-pay turn", () => {
		const game = gameWith(2, [
			{ pos: 14, inBlackHole: true, blackHoleTurns: MAX_BLACKHOLE_TURNS - 1 },
		]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([2, 2]));
		expect(outcome.escapedDoubles).toBe(true);
		expect(outcome.autoPaid).toBe(false);
		expect(outcome.fuelPaid).toBeNull();
		expect(state.players[0]?.credits).toBe(START_CREDITS);
		expect(state.players[0]?.pos).toBe(18);
	});

	it("clamps fuel spend at zero credits", () => {
		const game = gameWith(2, [
			{ pos: 14, inBlackHole: true, blackHoleTurns: MAX_BLACKHOLE_TURNS - 1, credits: 30 },
		]);
		const { state } = rollDiceAndMove(game, diceRng([1, 2]));
		expect(state.players[0]?.credits).toBe(0);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});

	it("re-traps on a fresh landing on 14 after a previous escape", () => {
		// Escaped commander (not trapped) at 12 rolls into 14 again.
		const game = gameWith(2, [{ pos: 12, inBlackHole: false, blackHoleTurns: 0 }]);
		const { state, outcome } = rollDiceAndMove(game, diceRng([1, 1]));
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(outcome.trapped).toBe(true);
	});

	it("payFuel frees the trapped player in place and burns FUEL_COST", () => {
		const game = gameWith(2, [{ pos: 14, inBlackHole: true, blackHoleTurns: 2 }]);
		const next = payFuel(game);
		expect(next).not.toBeNull();
		expect(next?.players[0]?.inBlackHole).toBe(false);
		expect(next?.players[0]?.blackHoleTurns).toBe(0);
		expect(next?.players[0]?.credits).toBe(START_CREDITS - FUEL_COST);
		expect(next?.players[0]?.pos).toBe(14); // in place; movement happens on the next roll
	});

	it("payFuel is a no-op for free players and when fuel is unaffordable", () => {
		const free = gameWith(2);
		expect(payFuel(free)).toBeNull();
		const broke = gameWith(2, [{ pos: 14, inBlackHole: true, credits: FUEL_COST - 1 }]);
		expect(payFuel(broke)).toBeNull();
	});
});

describe("immutability & purity", () => {
	it("rollDiceAndMove never mutates the input state", () => {
		const game = gameWith(2, [{ pos: 26 }]);
		const before = snapshot(game);
		rollDiceAndMove(game, diceRng([1, 3]));
		expect(snapshot(game)).toBe(before);
	});

	it("returned state is a fresh structure", () => {
		const game = gameWith(2);
		const { state } = rollDiceAndMove(game, diceRng([2, 2]));
		expect(state.players).not.toBe(game.players);
		expect(state.players[0]).not.toBe(game.players[0]);
		expect(state).not.toBe(game);
	});

	it("multi-roll sequences stay consistent across players", () => {
		const game = gameWith(3);
		let current = game;
		for (let turn = 0; turn < 6; turn += 1) {
			const { state } = rollDiceAndMove(current, diceRng([2, 3], [5, 1], [4, 4]));
			current = endTurn(state);
		}
		expect(current.currentPlayerIndex).toBe(0);
		expect(current.round).toBe(3);
		for (const player of current.players) {
			expect(player.pos).toBeGreaterThanOrEqual(0);
			expect(player.pos).toBeLessThan(28);
		}
	});
});
