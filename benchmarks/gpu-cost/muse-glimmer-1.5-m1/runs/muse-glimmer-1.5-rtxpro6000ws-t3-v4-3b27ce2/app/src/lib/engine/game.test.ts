import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

/** Deterministic rng: values are (die-1)/6 so floor(rng*6)+1 === die. */
function rngFor(...dice: number[]): () => number {
	const queue = dice.map((d) => (d - 1) / 6);
	let i = 0;
	return () => queue[Math.min(i++, queue.length - 1)] as number;
}

function withPlayer(state: GameState, patch: Partial<Player>, index = 0): GameState {
	return { ...state, players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)) };
}

/** Player 0 trapped at 14, pre-roll (hasRolled false), ready to roll again. */
function trappedPreRoll(blackHoleTurns = 0, credits = 1500): GameState {
	return withPlayer(createGame(2), {
		position: 14,
		credits,
		inBlackHole: true,
		blackHoleTurns,
	});
}

describe("BOARD", () => {
	it("has 28 indexed spaces with corners at 0/7/14/21 and Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((space, i) => {
			expect(space.index).toBe(i);
		});
		expect(BOARD[0]?.name).toBe("Earth");
		expect(BOARD[7]?.name).toBe("Wormhole Alpha");
		expect(BOARD[14]?.name).toBe("Black Hole");
		expect(BOARD[21]?.name).toBe("Wormhole Beta");
		expect(BOARD[27]?.name).toBe("The Moon");
		expect(new Set(BOARD.filter((s) => s.kind === "property").map((s) => s.name)).size).toBe(16);
		expect(BOARD.filter((s) => s.kind === "galaxy").map((s) => s.name)).toEqual([
			"Andromeda",
			"Whirlpool",
			"Sombrero",
			"Triangulum",
		]);
	});
	it("has monotonic rent tiers and galaxy counts", () => {
		for (const space of BOARD) {
			if (space.kind === "property") {
				expect([...space.rentTiers].sort((a, b) => a - b)).toEqual([...space.rentTiers]);
			}
			if (space.kind === "galaxy") expect(space.rentByGalaxyCount).toEqual([25, 50, 100, 200]);
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with 1500 credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(
			state.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole),
		).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnCount).toBe(0);
		expect(new Set(state.players.map((p) => p.hull)).size).toBe(count);
	});
	it.each([0, 1, 5, 2.5] as const)("throws RangeError for %s players", (count) => {
		expect(() => createGame(count as 2 | 3 | 4)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates 2, 3 and 4 players and wraps", () => {
		for (const count of [2, 3, 4] as const) {
			let state = createGame(count);
			for (let i = 0; i < count; i += 1) {
				expect(state.currentPlayerIndex).toBe(i);
				state = endTurn(state);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turnCount).toBe(count);
		}
	});
	it("clears roll state on endTurn", () => {
		const rolled = rollDiceAndMove(createGame(2), rngFor(1, 2));
		const next = endTurn(rolled);
		expect(next.hasRolled).toBe(false);
		expect(next.lastRoll).toBeNull();
		expect(next.lastMove).toBeNull();
	});
});

describe("movement", () => {
	it("advances clockwise and records the full path", () => {
		const state = rollDiceAndMove(createGame(2), rngFor(2, 3));
		const player = state.players[0] as Player;
		expect(player.position).toBe(5);
		expect(state.lastRoll).toEqual([2, 3]);
		expect(state.lastMove?.path).toEqual([1, 2, 3, 4, 5]);
		expect(player.credits).toBe(1500);
	});
	it("wraps 26 → 2 and grants +200 for passing Earth", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = rollDiceAndMove(start, rngFor(2, 2));
		expect((state.players[0] as Player).position).toBe(2);
		expect((state.players[0] as Player).credits).toBe(1700);
		expect(state.lastMove?.earthGrants).toBe(1);
	});
	it("grants +200 for landing exactly on Earth", () => {
		const start = withPlayer(createGame(2), { position: 25 });
		const state = rollDiceAndMove(start, rngFor(1, 2));
		expect((state.players[0] as Player).position).toBe(0);
		expect((state.players[0] as Player).credits).toBe(1700);
	});
	it("calls rng exactly twice and is a no-op once rolled", () => {
		let calls = 0;
		const rolled = rollDiceAndMove(createGame(2), () => {
			calls += 1;
			return 0.5;
		});
		expect(calls).toBe(2);
		expect(rollDiceAndMove(rolled, () => 0)).toBe(rolled);
	});
	it("does not mutate the input state", () => {
		const start = createGame(2);
		rollDiceAndMove(start, rngFor(3, 4));
		expect(start.players[0]?.position).toBe(0);
		expect(start.hasRolled).toBe(false);
	});
});

describe("wormholes", () => {
	it("warps 7 → 21 with no Earth grant", () => {
		const start = withPlayer(createGame(2), { position: 5 });
		const state = rollDiceAndMove(start, rngFor(1, 1));
		const player = state.players[0] as Player;
		expect(player.position).toBe(21);
		expect(player.credits).toBe(1500);
		expect(state.lastMove?.warpedFrom).toBe(7);
		expect(state.lastMove?.path).toEqual([6, 7, 21]);
	});
	it("warps 21 → 7 with exactly one Earth grant", () => {
		const start = withPlayer(createGame(2), { position: 19 });
		const state = rollDiceAndMove(start, rngFor(1, 1));
		const player = state.players[0] as Player;
		expect(player.position).toBe(7);
		expect(player.credits).toBe(1700);
		expect(state.lastMove?.earthGrants).toBe(1);
		expect(state.lastMove?.path).toEqual([20, 21, 7]);
	});
	it("passing a wormhole has no effect", () => {
		const start = withPlayer(createGame(2), { position: 5 });
		const state = rollDiceAndMove(start, rngFor(2, 2));
		expect((state.players[0] as Player).position).toBe(9);
		expect(state.lastMove?.warpedFrom).toBeNull();
	});
});

describe("Black Hole", () => {
	const trapped = (): GameState =>
		rollDiceAndMove(withPlayer(createGame(2), { position: 12 }), rngFor(1, 1));

	it("traps on landing 14 with blackHoleTurns 0", () => {
		const state = trapped();
		const player = state.players[0] as Player;
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(state.lastMove?.trapped).toBe(true);
	});
	it("passing 14 has no effect", () => {
		const state = rollDiceAndMove(withPlayer(createGame(2), { position: 12 }), rngFor(2, 2));
		expect((state.players[0] as Player).inBlackHole).toBe(false);
		expect((state.players[0] as Player).position).toBe(16);
	});
	it("non-doubles stays put and increments turns", () => {
		const state = rollDiceAndMove(trappedPreRoll(), rngFor(1, 2));
		const player = state.players[0] as Player;
		expect(player.position).toBe(14);
		expect(player.blackHoleTurns).toBe(1);
		expect(state.lastMove?.stayedInBlackHole).toBe(true);
		expect(state.lastMove?.path).toEqual([]);
	});
	it("doubles escape and move by the roll", () => {
		const state = rollDiceAndMove(trappedPreRoll(), rngFor(3, 3));
		const player = state.players[0] as Player;
		expect(player.inBlackHole).toBe(false);
		expect(player.position).toBe(20);
		expect(state.lastMove?.escaped).toBe(true);
	});
	it("auto-pays 50 on the 3rd non-double turn and moves", () => {
		let state = trappedPreRoll(0);
		state = rollDiceAndMove(state, rngFor(1, 2)); // turn 1: stays
		state = endTurn(endTurn(state)); // back to player 0
		state = rollDiceAndMove(state, rngFor(2, 1)); // turn 2: stays
		state = endTurn(endTurn(state)); // back to player 0
		state = rollDiceAndMove(state, rngFor(2, 3)); // turn 3 → auto-pay
		const player = state.players[0] as Player;
		expect(player.inBlackHole).toBe(false);
		expect(player.credits).toBe(1450);
		expect(player.position).toBe(19);
		expect(state.lastMove?.autoPaid).toBe(true);
	});
	it("auto-pay floors credits at 0", () => {
		const next = rollDiceAndMove(trappedPreRoll(2, 30), rngFor(1, 2));
		expect((next.players[0] as Player).credits).toBe(0);
		expect((next.players[0] as Player).inBlackHole).toBe(false);
	});
	it("manual pay frees with no movement; rejects <50 and untrapped", () => {
		const state = payBlackHoleEscape(trappedPreRoll());
		const player = state.players[0] as Player;
		expect(player.credits).toBe(1450);
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(state.lastMove?.paidEscape).toBe(true);

		expect(payBlackHoleEscape(createGame(2))).toBeDefined();
		const fresh = createGame(2);
		expect(payBlackHoleEscape(fresh)).toBe(fresh);
		const poor = trappedPreRoll(0, 49);
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});
});
