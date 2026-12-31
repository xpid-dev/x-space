import { describe, expect, it } from "vitest";
import { EARTH, WORMHOLE_ALPHA } from "./board";
import {
	createGame,
	type DiceRng,
	EngineError,
	endTurn,
	payFuelEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState, Player, TurnEvents } from "./types";

/** RNG that yields exactly the given dice sequence (cycling), one value per d6. */
function rngFromDice(...dice: number[]): DiceRng {
	const values = dice.map((d) => (d - 0.5) / 6);
	let call = 0;
	return () => {
		const value = values[call % values.length] ?? 0.5;
		call += 1;
		return value;
	};
}

function roll(state: GameState, dice: number[]): { state: GameState; events: TurnEvents } {
	return rollDiceAndMove(state, rngFromDice(...dice));
}

function withPosition(state: GameState, playerIndex: number, position: number): GameState {
	const players = state.players.map(
		(p, i): Player => (i === playerIndex ? { ...p, position } : { ...p }),
	);
	return { ...state, players };
}

function withCredits(state: GameState, playerIndex: number, credits: number): GameState {
	const players = state.players.map(
		(p, i): Player => (i === playerIndex ? { ...p, credits } : { ...p }),
	);
	return { ...state, players };
}

function snapshot(state: GameState): string {
	return JSON.stringify(state);
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes a %i-player match at Earth", (count) => {
		const game = createGame(count);
		expect(game.phase).toBe("awaiting-roll");
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.round).toBe(1);
		expect(game.lastRoll).toBeNull();
		expect(game.players).toHaveLength(count);
		for (const player of game.players) {
			expect(player.position).toBe(EARTH);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
	});

	it.each([1, 5, 2.5, Number.NaN])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(EngineError);
	});
});

describe("basic movement & phase guards", () => {
	it("advances the active player clockwise and settles to awaiting-end", () => {
		const game = createGame(2);
		const { state, events } = roll(game, [2, 3]);
		expect(state.players[0]?.position).toBe(5);
		expect(state.phase).toBe("awaiting-end");
		expect(state.lastRoll).toEqual([2, 3]);
		expect(events.path).toEqual([1, 2, 3, 4, 5]);
		expect(events.earthPayout).toBe(false);
		expect(events.creditsAfter).toBe(STARTING_CREDITS);
	});

	it("never mutates the input state", () => {
		const game = createGame(2);
		const before = snapshot(game);
		roll(game, [2, 3]);
		expect(snapshot(game)).toBe(before);
	});

	it("rejects rolling outside a roll phase", () => {
		const game = roll(createGame(2), [1, 2]).state; // awaiting-end
		expect(() => roll(game, [1, 2])).toThrow(EngineError);
		expect(() => endTurn(roll(createGame(2), [1, 2]).state)).not.toThrow();
	});

	it("rejects ending a turn before rolling", () => {
		expect(() => endTurn(createGame(2))).toThrow(EngineError);
	});

	it("rejects burning fuel outside the trapped phase", () => {
		expect(() => payFuelEscape(createGame(2))).toThrow(EngineError);
	});
});

describe("turn rotation", () => {
	it("rotates 2 players and increments the round on wrap", () => {
		let game = createGame(2);
		game = endTurn(roll(game, [1, 1]).state);
		expect(game.currentPlayerIndex).toBe(1);
		expect(game.phase).toBe("awaiting-roll");
		expect(game.round).toBe(1);
		game = endTurn(roll(game, [2, 2]).state);
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.round).toBe(2);
	});

	it.each([3, 4])("rotates %i players in seat order", (count) => {
		let game = createGame(count);
		const order = Array.from({ length: count - 1 }, (_, i) => i + 1);
		for (const next of order) {
			game = endTurn(roll(game, [1, 2]).state);
			expect(game.currentPlayerIndex).toBe(next);
		}
		expect(game.round).toBe(1);
		game = endTurn(roll(game, [1, 2]).state);
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.round).toBe(2);
	});
});

describe("Earth flyby & wrap-around", () => {
	it("pays the grant when passing Earth (26 → 2)", () => {
		const game = withPosition(createGame(2), 0, 26);
		const { state, events } = roll(game, [1, 3]);
		expect(state.players[0]?.position).toBe(2);
		expect(events.earthPayout).toBe(true);
		expect(events.path).toEqual([27, 0, 1, 2]);
		expect(events.creditsAfter).toBe(STARTING_CREDITS + 200);
	});

	it("pays the grant when landing exactly on Earth (26 + 2 → 0)", () => {
		const game = withPosition(createGame(2), 0, 26);
		const { state, events } = roll(game, [1, 1]);
		expect(state.players[0]?.position).toBe(0);
		expect(events.earthPayout).toBe(true);
		expect(events.creditsAfter).toBe(STARTING_CREDITS + 200);
	});

	it("does not pay when not crossing Earth", () => {
		const game = withPosition(createGame(2), 0, 20);
		const { state, events } = roll(game, [1, 2]);
		expect(state.players[0]?.position).toBe(23);
		expect(events.earthPayout).toBe(false);
		expect(events.creditsAfter).toBe(STARTING_CREDITS);
	});
});

describe("wormhole warps", () => {
	it("Wormhole Alpha warps 7 → 21 with no payout", () => {
		const game = createGame(2);
		const { state, events } = roll(game, [3, 4]); // 0 + 7 = 7
		expect(events.warp).toEqual({ from: WORMHOLE_ALPHA, to: 21 });
		expect(state.players[0]?.position).toBe(21);
		expect(events.earthPayout).toBe(false);
		expect(events.creditsAfter).toBe(STARTING_CREDITS);
	});

	it("Wormhole Beta warps 21 → 7 crossing Earth (+200) and never chains", () => {
		const game = withPosition(createGame(2), 0, 19);
		const { state, events } = roll(game, [1, 1]); // 19 + 2 = 21
		expect(events.warp).toEqual({ from: 21, to: WORMHOLE_ALPHA });
		expect(state.players[0]?.position).toBe(7); // stays at 7 — no chained warp
		expect(events.earthPayout).toBe(true);
		expect(events.creditsAfter).toBe(STARTING_CREDITS + 200);
	});
});

describe("Black Hole", () => {
	function trappedGame(): GameState {
		// p1 lands on 14, then play comes back around to p1.
		let game = withPosition(createGame(2), 0, 12);
		game = roll(game, [1, 1]).state; // 12 + 2 = 14 → captured
		expect(game.players[0]?.inBlackHole).toBe(true);
		game = endTurn(game);
		game = endTurn(roll(game, [1, 2]).state);
		return game;
	}

	it("captures a landing ship and resets its trapped-turn counter", () => {
		const { state, events } = roll(withPosition(createGame(2), 0, 12), [1, 1]);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(events.captured).toBe(true);
	});

	it("enters the trapped-roll phase for the trapped player only", () => {
		const game = trappedGame();
		expect(game.phase).toBe("trapped-roll");
		expect(game.currentPlayerIndex).toBe(0);
	});

	it("holds position on a trapped non-doubles roll and spends a turn", () => {
		const game = trappedGame();
		const { state, events } = roll(game, [2, 3]);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(events.path).toEqual([]);
		expect(events.earthPayout).toBe(false);
		expect(state.phase).toBe("awaiting-end");
	});

	it("frees the ship and moves it on trapped doubles", () => {
		const game = trappedGame();
		const { state, events } = roll(game, [3, 3]); // escape + 6 → 20
		expect(events.escaped).toBe(true);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.players[0]?.position).toBe(20);
		expect(events.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("auto-burns fuel on the third trapped turn", () => {
		let game = trappedGame(); // trapped, turns 0
		game = endTurn(roll(game, [2, 3]).state); // trapped turn 1
		game = endTurn(roll(game, [1, 2]).state); // p2
		game = endTurn(roll(game, [4, 5]).state); // trapped turn 2
		game = endTurn(roll(game, [1, 2]).state); // p2
		expect(game.players[0]?.blackHoleTurns).toBe(2);
		const { state, events } = roll(game, [2, 4]); // trapped turn 3 → auto-pay
		expect(events.escaped).toBe(true);
		expect(events.autoFuelPaid).toBe(50);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(state.players[0]?.position).toBe(14); // auto-pay does not move the ship
	});

	it("floors the auto-pay at zero credits (no bankruptcy in M1)", () => {
		let game = withCredits(trappedGame(), 0, 30);
		game = endTurn(roll(game, [2, 3]).state);
		game = endTurn(roll(game, [1, 2]).state);
		game = endTurn(roll(game, [4, 5]).state);
		game = endTurn(roll(game, [1, 2]).state);
		const { state } = roll(game, [2, 4]);
		expect(state.players[0]?.credits).toBe(0);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});

	it("supports a voluntary fuel burn that ends the trapped status", () => {
		const game = trappedGame();
		const next = payFuelEscape(game);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(next.phase).toBe("awaiting-end");
		expect(snapshot(game)).toBe(snapshot(trappedGame())); // input untouched
	});

	it("rejects fuel burn when the active player is not trapped", () => {
		const game: GameState = { ...createGame(2), phase: "trapped-roll" };
		expect(() => payFuelEscape(game)).toThrow(EngineError);
	});
});
