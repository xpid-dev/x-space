import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	EARTH_GRANT,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import {
	createGame,
	endTurn,
	getActivePlayer,
	payBlackHoleEscape,
	rollDice,
	rollDiceAndMove,
} from "./game";
import type { GameState, Player } from "./types";

function withActivePlayer(state: GameState, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, ...patch } : player,
		),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)(
		"creates %i players docked at Earth with starting credits",
		(count) => {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turnPhase).toBe("roll");
			expect(state.lastRoll).toBeNull();
			expect(state.lastMove).toBeNull();
			for (const [index, player] of state.players.entries()) {
				expect(player.id).toBe(index);
				expect(player.name).toBe(`Player ${index + 1}`);
				expect(player.position).toBe(0);
				expect(player.credits).toBe(STARTING_CREDITS);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
				expect(player.bankrupt).toBe(false);
			}
		},
	);

	it("rejects player counts outside 2–4", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 4)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([
		[2, [1, 0, 1, 0]],
		[3, [1, 2, 0, 1]],
		[4, [1, 2, 3, 0]],
	] as const)("rotates %i-player turns across active players", (count, expected) => {
		let state = createGame(count);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < expected.length; i++) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
			expect(state.turnPhase).toBe("roll");
		}
		expect(seen).toEqual([0, ...expected]);
	});

	it("resets the turn phase and dice display on endTurn", () => {
		let state = rollDiceAndMove(createGame(2), { dice: [2, 3] });
		expect(state.turnPhase).toBe("end");
		expect(state.lastRoll).toEqual([2, 3]);
		expect(state.round).toBe(1);

		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.turnPhase).toBe("roll");
		expect(state.lastRoll).toBeNull();
		expect(state.lastMove).toBeNull();
		expect(state.round).toBe(1);

		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("skips bankrupt players", () => {
		const state: GameState = {
			...createGame(3),
			players: createGame(3).players.map((player, index) =>
				index === 1 ? { ...player, bankrupt: true } : player,
			),
		};
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(2);
	});
});

describe("movement and Earth Mission Grant", () => {
	it("advances clockwise by the dice total", () => {
		const state = rollDiceAndMove(createGame(2), { dice: [2, 3] });
		expect(getActivePlayer(state).position).toBe(5);
		expect(state.lastMove).toMatchObject({
			playerIndex: 0,
			from: 0,
			to: 5,
			total: 5,
			path: [1, 2, 3, 4, 5],
			earthGrant: 0,
			warp: null,
		});
	});

	it("wraps around from 26 to 2 and pays the Earth grant", () => {
		const base = withActivePlayer(createGame(2), { position: 26 });
		const state = rollDiceAndMove(base, { dice: [1, 3] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(2);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove).toMatchObject({
			from: 26,
			to: 2,
			path: [27, 0, 1, 2],
			earthGrant: EARTH_GRANT,
		});
	});

	it("pays the grant when landing exactly on Earth", () => {
		const landing = rollDiceAndMove(withActivePlayer(createGame(2), { position: 25 }), {
			dice: [1, 2],
		});
		expect(getActivePlayer(landing).position).toBe(0);
		expect(getActivePlayer(landing).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not pay the grant when starting on Earth and moving away", () => {
		const state = rollDiceAndMove(createGame(2), { dice: [3, 4] });
		expect(getActivePlayer(state).credits).toBe(STARTING_CREDITS);
	});

	it("does not trigger the Black Hole when merely passing over space 14", () => {
		const base = withActivePlayer(createGame(2), { position: 10 });
		const state = rollDiceAndMove(base, { dice: [3, 3] });
		expect(getActivePlayer(state).position).toBe(16);
		expect(getActivePlayer(state).inBlackHole).toBe(false);
	});

	it("increments the move serial on every resolved move", () => {
		let state = createGame(2);
		state = rollDiceAndMove(state, { dice: [1, 1] });
		expect(state.lastMove?.serial).toBe(1);
		state = endTurn(state);
		state = rollDiceAndMove(state, { dice: [1, 2] });
		expect(state.lastMove?.serial).toBe(2);
	});

	it("rejects invalid dice values", () => {
		expect(() =>
			rollDiceAndMove(createGame(2), { dice: [0, 3] as unknown as [number, number] }),
		).toThrow(RangeError);
		expect(() =>
			rollDiceAndMove(createGame(2), { dice: [2, 7] as unknown as [number, number] }),
		).toThrow(RangeError);
	});

	it("supports an injected deterministic RNG", () => {
		const sequence = [0, 0.999999];
		let cursor = 0;
		const state = rollDiceAndMove(createGame(2), {
			rng: () => sequence[cursor++] ?? 0,
		});
		expect(state.lastRoll).toEqual([1, 6]);
		// [1, 6] lands on Wormhole Alpha (7), which warps to Wormhole Beta (21).
		expect(getActivePlayer(state).position).toBe(21);
	});

	it("rollDice produces values from 1 to 6", () => {
		expect(rollDice(() => 0)).toEqual([1, 1]);
		expect(rollDice(() => 0.999999)).toEqual([6, 6]);
	});
});

describe("wormholes", () => {
	it("warps Wormhole Alpha (7) forward 14 spaces to Wormhole Beta (21)", () => {
		const base = withActivePlayer(createGame(2), { position: 3 });
		const state = rollDiceAndMove(base, { dice: [1, 3] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(WORMHOLE_BETA_INDEX);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(player.inBlackHole).toBe(false);
		expect(state.lastMove).toMatchObject({
			from: 3,
			to: WORMHOLE_BETA_INDEX,
			warp: "alpha",
			path: [4, 5, 6, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX],
			earthGrant: 0,
		});
	});

	it("warps Wormhole Beta (21) forward 14 spaces to Wormhole Alpha (7) and grants +200", () => {
		const base = withActivePlayer(createGame(2), { position: 17 });
		const state = rollDiceAndMove(base, { dice: [1, 3] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove).toMatchObject({
			from: 17,
			to: WORMHOLE_ALPHA_INDEX,
			warp: "beta",
			path: [18, 19, 20, WORMHOLE_BETA_INDEX, WORMHOLE_ALPHA_INDEX],
			earthGrant: EARTH_GRANT,
		});
	});

	it("does not chain-warps after emerging on the opposite wormhole", () => {
		const base = withActivePlayer(createGame(2), { position: 17 });
		const state = rollDiceAndMove(base, { dice: [1, 3] });
		expect(getActivePlayer(state).position).toBe(WORMHOLE_ALPHA_INDEX);
		const next = rollDiceAndMove(endTurn(endTurn(state)), { dice: [1, 1] });
		expect(getActivePlayer(next).position).toBe(9);
	});
});

describe("Black Hole", () => {
	it("traps a player who lands on space 14", () => {
		const base = withActivePlayer(createGame(2), { position: 10 });
		const state = rollDiceAndMove(base, { dice: [1, 3] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(BLACK_HOLE_INDEX);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove).toMatchObject({
			to: BLACK_HOLE_INDEX,
			enteredBlackHole: true,
			stayedTrapped: false,
		});
	});

	it("keeps a trapped player in place on non-doubles and counts the turn", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		const state = rollDiceAndMove(trapped, { dice: [1, 2] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(BLACK_HOLE_INDEX);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(1);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.turnPhase).toBe("end");
		expect(state.lastMove).toMatchObject({
			from: BLACK_HOLE_INDEX,
			to: BLACK_HOLE_INDEX,
			path: [],
			stayedTrapped: true,
			escaped: false,
		});
	});

	it("frees a trapped player on doubles and moves them by the roll", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 2,
		});
		const state = rollDiceAndMove(trapped, { dice: [3, 3] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(20);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove).toMatchObject({
			from: BLACK_HOLE_INDEX,
			to: 20,
			escaped: true,
			stayedTrapped: false,
			path: [15, 16, 17, 18, 19, 20],
			fuelPaid: 0,
		});
	});

	it("auto-pays fuel on the third failed trapped turn and moves", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 2,
		});
		const state = rollDiceAndMove(trapped, { dice: [1, 2] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(17);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(state.lastMove).toMatchObject({
			escaped: true,
			autoFuel: true,
			fuelPaid: BLACK_HOLE_FUEL_COST,
			to: 17,
		});
	});

	it("stays trapped on the third failure if the player cannot afford fuel", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: BLACK_HOLE_FUEL_COST - 1,
		});
		const state = rollDiceAndMove(trapped, { dice: [1, 2] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(BLACK_HOLE_INDEX);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(3);
		expect(player.credits).toBe(BLACK_HOLE_FUEL_COST - 1);
		expect(state.lastMove?.stayedTrapped).toBe(true);
	});

	it("escapes the Black Hole by paying fuel before rolling", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			blackHoleTurns: 2,
		});
		const freed = payBlackHoleEscape(trapped);
		expect(getActivePlayer(freed)).toMatchObject({
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
			position: BLACK_HOLE_INDEX,
		});
		const rolled = rollDiceAndMove(freed, { dice: [1, 2] });
		expect(getActivePlayer(rolled).position).toBe(17);
		expect(getActivePlayer(rolled).credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
	});

	it("does not pay fuel when not trapped or unable to afford it", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);

		const brokeAndTrapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
			credits: BLACK_HOLE_FUEL_COST - 1,
		});
		expect(payBlackHoleEscape(brokeAndTrapped)).toBe(brokeAndTrapped);
	});

	it("applies the landing destination after escaping with doubles", () => {
		const trapped = withActivePlayer(createGame(2), {
			position: BLACK_HOLE_INDEX,
			inBlackHole: true,
		});
		// Doubles [1,1] move 14 + 2 = 16.
		const state = rollDiceAndMove(trapped, { dice: [1, 1] });
		const player = getActivePlayer(state);
		expect(player.position).toBe(16);
		expect(player.inBlackHole).toBe(false);
		expect(state.lastMove?.escaped).toBe(true);
	});
});
