/**
 * Space Monopoly — engine unit tests.
 * Pure, deterministic, injected RNG only (never monkey-patched globals).
 */
import { describe, expect, it } from "vitest";
import {
	AUTO_PAY_TURN,
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	CORNER_INDICES,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	STARTING_CREDITS,
} from "./board";
import { createGame, endTurn, payFuelEscape, rollDiceAndMove, rollDie } from "./game";
import type { GameEvent, GameState, Rng } from "./types";

/** RNG emitting fixed d6 values as [0,1) draws; falls back to die=1 when drained. */
function rngFromDice(dice: readonly number[]): Rng {
	const queue = [...dice];
	return () => {
		const drawn = queue.shift();
		const die = drawn === undefined ? 1 : drawn;
		return (die - 0.5) / 6;
	};
}

function activePlayer(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return player;
}

function moveTo(state: GameState, pos: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === state.currentPlayerIndex ? { ...p, pos } : p)),
	};
}

function trapPlayer(state: GameState, credits?: number): GameState {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === state.currentPlayerIndex
				? {
						...p,
						pos: BLACK_HOLE_INDEX,
						inBlackHole: true,
						blackHoleTurns: 0,
						...(credits === undefined ? {} : { credits }),
					}
				: p,
		),
	};
}

function eventTypes(events: readonly GameEvent[]): string[] {
	return events.map((event) => event.type);
}

describe("createGame", () => {
	for (const count of [2, 3, 4] as const) {
		it(`initializes ${count} players on Earth with ${STARTING_CREDITS} CR`, () => {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turn).toBe(1);
			expect(state.lastRoll).toBeNull();
			for (const player of state.players) {
				expect(player.pos).toBe(EARTH_INDEX);
				expect(player.credits).toBe(STARTING_CREDITS);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
			}
		});
	}
});

describe("board data integrity", () => {
	it("has 28 spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual([...Array(BOARD_SIZE).keys()]);
		for (const corner of CORNER_INDICES) {
			expect([0, 7, 14, 21]).toContain(corner);
		}
		expect(BOARD[0]?.kind).toBe("earth");
		expect(BOARD[7]?.kind).toBe("wormhole");
		expect(BOARD[14]?.kind).toBe("blackhole");
		expect(BOARD[21]?.kind).toBe("wormhole");
	});

	it("pairs every wormhole with its twin and never chains", () => {
		const alpha = BOARD[7];
		const beta = BOARD[21];
		expect(alpha?.kind === "wormhole" && alpha.target).toBe(21);
		expect(beta?.kind === "wormhole" && beta.target).toBe(7);
	});

	it("carries 16 properties in 8 complete color pairs plus 4 galaxies and 2+2 card decks", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		expect(properties).toHaveLength(16);
		const groups = new Map<string, number>();
		for (const space of properties) {
			groups.set(space.colorGroup, (groups.get(space.colorGroup) ?? 0) + 1);
			expect(space.rentTiers).toHaveLength(6);
			expect(space.rentTiers[0]).toBe(Math.max(2, Math.round(space.price / 10)));
		}
		expect(groups.size).toBe(8);
		for (const count of groups.values()) expect(count).toBe(2);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((space) => space.kind === "subspace")).toHaveLength(2);
	});
});

describe("basic movement", () => {
	it("advances the active player clockwise and records the roll", () => {
		const state = createGame(2);
		const outcome = rollDiceAndMove(state, rngFromDice([2, 3]));
		expect(outcome.dice).toEqual({ dice: [2, 3], total: 5, doubles: false });
		expect(activePlayer(outcome.state).pos).toBe(5);
		expect(outcome.state.lastRoll).toEqual(outcome.dice);
		expect(eventTypes(outcome.events)).toEqual(["moved"]);
	});

	it("never mutates the input state", () => {
		const state = createGame(2);
		const before = structuredClone(state);
		rollDiceAndMove(state, rngFromDice([4, 4]));
		expect(state).toEqual(before);
	});

	it("rolls only d6 values for any injected rng", () => {
		expect(rollDie(() => 0)).toBe(1);
		expect(rollDie(() => 0.999999999)).toBe(6);
		expect(rollDie(() => 1)).toBe(6); // guarded against rng() === 1
	});

	it("does not grant an extra roll for doubles in normal play (documented M1 default)", () => {
		const state = createGame(3);
		const rolled = rollDiceAndMove(state, rngFromDice([5, 5]));
		expect(rolled.dice.doubles).toBe(true);
		expect(activePlayer(rolled.state).pos).toBe(10);
		// Turn still hands off to the next seat — no second roll for the roller.
		const afterEnd = endTurn(rolled.state);
		expect(afterEnd.currentPlayerIndex).toBe(1);
		expect(afterEnd.turn).toBe(2);
		expect(afterEnd.lastRoll).toBeNull();
	});
});

describe("wrap-around and Earth grants", () => {
	it("pays +200 when passing Earth on the 26 → 2 wrap", () => {
		const state = moveTo(createGame(2), 26);
		const outcome = rollDiceAndMove(state, rngFromDice([1, 3]));
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(2);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		const grant = outcome.events.find((event) => event.type === "earth-grant");
		expect(grant?.type === "earth-grant" && grant.via).toBe("pass");
	});

	it("pays +200 exactly once when landing on Earth", () => {
		const state = moveTo(createGame(2), 26);
		const outcome = rollDiceAndMove(state, rngFromDice([1, 1])); // 26 + 2 ≡ 0 (mod 28)
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(EARTH_INDEX);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(outcome.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
	});

	it("does not double-pay a pass that becomes a landing", () => {
		// 25 + 10 wraps through 0 (pass) and lands on Wormhole Alpha (7).
		const state = moveTo(createGame(2), 25);
		const outcome = rollDiceAndMove(state, rngFromDice([4, 6]));
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(21); // warped from 7
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(outcome.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward 14 to 21 with no Earth payout", () => {
		const state = createGame(2);
		const outcome = rollDiceAndMove(state, rngFromDice([3, 4])); // total 7
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(21);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(eventTypes(outcome.events)).toEqual(["moved", "warp"]);
	});

	it("Wormhole Beta (21) warps to 7 and pays the Earth grant for the warp leg", () => {
		const state = moveTo(createGame(2), 15);
		const outcome = rollDiceAndMove(state, rngFromDice([3, 3])); // 15 + 6 = 21
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(7);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(eventTypes(outcome.events)).toEqual(["moved", "warp", "earth-grant"]);
		const grant = outcome.events[2];
		expect(grant?.type === "earth-grant" && grant.via).toBe("warp-pass");
	});

	it("never chains warps (landing via warp on the paired wormhole stays put)", () => {
		const state = moveTo(createGame(2), 21);
		// Roll lands back on 21? Impossible in one roll from 21 — instead verify
		// the 7 → 21 warp does not re-trigger on 21.
		const outcome = rollDiceAndMove(moveTo(createGame(2), 0), rngFromDice([3, 4]));
		expect(activePlayer(outcome.state).pos).toBe(21);
		expect(outcome.events.filter((event) => event.type === "warp")).toHaveLength(1);
		expect(state.currentPlayerIndex).toBe(0);
	});
});

describe("black hole", () => {
	it("captures a ship landing on 14", () => {
		const state = moveTo(createGame(2), 12);
		const outcome = rollDiceAndMove(state, rngFromDice([1, 1])); // 12 + 2 = 14
		const player = activePlayer(outcome.state);
		expect(player.pos).toBe(BLACK_HOLE_INDEX);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(eventTypes(outcome.events)).toEqual(["moved", "blackhole-capture"]);
	});

	it("holds a trapped ship on non-doubles rolls and counts turns monotonically", () => {
		const trapped = trapPlayer(createGame(2));
		const first = rollDiceAndMove(trapped, rngFromDice([1, 2]));
		expect(activePlayer(first.state).blackHoleTurns).toBe(1);
		expect(activePlayer(first.state).pos).toBe(BLACK_HOLE_INDEX);
		expect(eventTypes(first.events)).toEqual(["blackhole-held"]);
		const heldAgain = rollDiceAndMove(first.state, rngFromDice([2, 3]));
		expect(activePlayer(heldAgain.state).blackHoleTurns).toBe(2);
		// endTurn hands the seat to an untrapped opponent who rolls fresh.
		const nextSeat = rollDiceAndMove(endTurn(trapped), rngFromDice([4, 5]));
		const opponent = activePlayer(nextSeat.state);
		expect(opponent.id).toBe(1);
		expect(opponent.inBlackHole).toBe(false);
		expect(opponent.blackHoleTurns).toBe(0);
		expect(opponent.pos).toBe(9);
	});

	it("frees and moves a trapped ship on doubles", () => {
		const state = trapPlayer(createGame(2));
		const outcome = rollDiceAndMove(state, rngFromDice([3, 3])); // doubles, total 6
		const player = activePlayer(outcome.state);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.pos).toBe(BLACK_HOLE_INDEX + 6);
		expect(eventTypes(outcome.events)).toEqual(["blackhole-freed", "moved"]);
	});

	it("pays manual fuel to free the ship in place, then rolls normally", () => {
		const trapped = trapPlayer(createGame(2));
		const paid = payFuelEscape(trapped);
		const player = activePlayer(paid.state);
		expect(player.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(player.inBlackHole).toBe(false);
		expect(player.pos).toBe(BLACK_HOLE_INDEX);
		expect(eventTypes(paid.events)).toEqual(["blackhole-freed"]);
		const moved = rollDiceAndMove(paid.state, rngFromDice([2, 2]));
		expect(activePlayer(moved.state).pos).toBe(BLACK_HOLE_INDEX + 4);
	});

	it("ignores fuel payment when untrapped or unaffordable", () => {
		const fresh = createGame(2);
		expect(payFuelEscape(fresh).events).toEqual([]);
		const poor = trapPlayer(createGame(2), FUEL_COST - 10);
		const outcome = payFuelEscape(poor);
		expect(outcome.events).toEqual([]);
		expect(outcome.state).toBe(poor);
	});

	it(`auto-pays fuel on turn ${AUTO_PAY_TURN} when affordable`, () => {
		let state = trapPlayer(createGame(2));
		state = rollDiceAndMove(state, rngFromDice([1, 2])).state; // held, turns 1
		state = rollDiceAndMove(state, rngFromDice([4, 5])).state; // held, turns 2
		const third = rollDiceAndMove(state, rngFromDice([1, 3])); // turns 3 → auto-pay
		const player = activePlayer(third.state);
		expect(player.inBlackHole).toBe(false);
		expect(player.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(player.pos).toBe(BLACK_HOLE_INDEX);
		const freed = third.events.find((event) => event.type === "blackhole-freed");
		expect(freed?.type === "blackhole-freed" && freed.method).toBe("auto-fuel");
	});

	it("stays trapped past turn 3 when fuel is unaffordable", () => {
		let state = trapPlayer(createGame(2), FUEL_COST - 10);
		for (let turn = 1; turn <= AUTO_PAY_TURN + 1; turn += 1) {
			const outcome = rollDiceAndMove(state, rngFromDice([1, 2]));
			state = outcome.state;
			expect(activePlayer(state).inBlackHole).toBe(true);
			expect(activePlayer(state).blackHoleTurns).toBe(turn);
			expect(outcome.events.some((event) => event.type === "blackhole-freed")).toBe(false);
		}
	});
});

describe("endTurn rotation", () => {
	it("rotates 2 players", () => {
		let state = createGame(2);
		expect(state.currentPlayerIndex).toBe(0);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(3);
	});

	it("rotates 3 players", () => {
		let state = createGame(3);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < 5; i += 1) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
		}
		expect(seen).toEqual([0, 1, 2, 0, 1, 2]);
	});

	it("rotates 4 players through a full cycle", () => {
		let state = createGame(4);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < 7; i += 1) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
	});
});
