import { describe, expect, it } from "vitest";
import { buyProperty } from "./economy";
import {
	createGame,
	EARTH_GRANT,
	endTurn,
	getCurrentPlayer,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import { settleAuction } from "./testSupport";
import type { DiceRoll, GameState, Player } from "./types";

function withPlayers(state: GameState, updates: Partial<Player>[]): GameState {
	return {
		...state,
		players: state.players.map((player, index) => ({ ...player, ...updates[index] })),
	};
}

function stateAt(
	position: number,
	credits = STARTING_CREDITS,
	playerCount: 2 | 3 | 4 = 2,
	currentPlayerIndex = 0,
): GameState {
	const base = createGame(playerCount);
	return {
		...base,
		currentPlayerIndex,
		players: base.players.map((player) =>
			player.id === currentPlayerIndex ? { ...player, position, credits } : player,
		),
	};
}

function roll(state: GameState, dice: DiceRoll): GameState {
	return rollDiceAndMove(state, { dice });
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
		expect(state.lastRoll).toBeNull();
		expect(state.pendingRoll).toBeNull();
		expect(state.lastMove).toBeNull();
		for (const [index, player] of state.players.entries()) {
			expect(player).toMatchObject({
				id: index,
				credits: STARTING_CREDITS,
				position: 0,
				inBlackHole: false,
				blackHoleTurns: 0,
				active: true,
			});
		}
		expect(STARTING_CREDITS).toBe(1500);
	});

	it("rejects player counts outside 2–4", () => {
		const createWithCount = (count: number) => createGame(count as 2 | 3 | 4);
		expect(() => createWithCount(1)).toThrow(RangeError);
		expect(() => createWithCount(5)).toThrow(RangeError);
		expect(() => createWithCount(2.5)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players and resets turn state", (count) => {
		let state = createGame(count);
		for (let turn = 0; turn < count * 2; turn += 1) {
			const expectedPlayer = turn % count;
			expect(state.currentPlayerIndex).toBe(expectedPlayer);
			expect(state.phase).toBe("awaiting-roll");
			state = withPlayers(
				state,
				state.players.map(() => ({ position: 0 })),
			);
			state = settleAuction(buyProperty(roll(state, [1, 1]), false));
			expect(state.phase).toBe("awaiting-end-turn");
			expect(state.lastRoll).toEqual([1, 1]);
			expect(getCurrentPlayer(state).id).toBe(expectedPlayer);
			state = endTurn(state);
			expect(state.phase).toBe("awaiting-roll");
			expect(state.lastRoll).toBeNull();
			expect(state.lastMove).toBeNull();
		}
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("skips inactive players when advancing turns", () => {
		let state = withPlayers(createGame(3), [{}, { active: false }, {}]);
		state = endTurnEnding(buyProperty(roll(state, [1, 1]), false));
		expect(state.currentPlayerIndex).toBe(2);
		state = buyProperty(roll(state, [1, 1]), false);
		state = endTurnEnding(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("guards against an empty active roster", () => {
		let state = createGame(2);
		state = endTurnEnding(roll(state, [1, 1]));
		const allInactive = withPlayers(state, [{ active: false }, { active: false }]);
		expect(endTurn(allInactive)).toBe(allInactive);
	});

	function endTurnEnding(nextState: GameState): GameState {
		return endTurn(settleAuction(nextState));
	}
});

describe("ring movement and Earth payouts", () => {
	it("wraps from 26 to 2 and pays the Mission Grant once", () => {
		const rolled = roll(stateAt(26), [1, 3]);
		const player = rolled.players[0];
		expect(player.position).toBe(2);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(rolled.lastMove).toEqual({
			playerId: 0,
			from: 26,
			to: 2,
			steps: [27, 0, 1, 2],
			earthGrants: 1,
			trappedByBlackHole: false,
		});
		expect(rolled.phase).toBe("buy-decision");
		const state = settleAuction(buyProperty(rolled, false));
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.lastMove).toEqual(rolled.lastMove);
	});

	it("pays the grant for landing exactly on Earth", () => {
		const state = roll(stateAt(26), [1, 1]);
		expect(state.players[0].position).toBe(0);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.steps).toEqual([27, 0]);
		expect(state.lastMove?.earthGrants).toBe(1);
	});

	it("pays the grant once for passing Earth without a double payout", () => {
		const state = roll(stateAt(24), [3, 3]);
		expect(state.players[0].position).toBe(2);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.steps).toEqual([25, 26, 27, 0, 1, 2]);
	});

	it("does not pay when not crossing Earth", () => {
		const state = roll(stateAt(3), [2, 3]);
		expect(state.players[0].position).toBe(8);
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
		expect(state.lastMove?.earthGrants).toBe(0);
	});

	it("settles immutable state without mutating the previous snapshot", () => {
		const before = stateAt(10);
		const snapshot = structuredClone(before);
		const after = roll(before, [2, 4]);
		expect(before).toEqual(snapshot);
		expect(after).not.toBe(before);
		expect(after.players[0]).not.toBe(before.players[0]);
		expect(after.players[1]).toBe(before.players[1]);
	});
});

describe("wormholes", () => {
	it("warps Alpha (7) forward to Beta (21) without chaining", () => {
		const state = roll(stateAt(5), [1, 1]);
		const player = state.players[0];
		expect(player.position).toBe(21);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove).toEqual({
			playerId: 0,
			from: 5,
			to: 21,
			steps: [6, 7],
			warp: { from: 7, to: 21 },
			earthGrants: 0,
			trappedByBlackHole: false,
		});
	});

	it("warps Beta (21) to Alpha (7) and pays the Earth Mission Grant", () => {
		const state = roll(stateAt(19), [1, 1]);
		const player = state.players[0];
		expect(player.position).toBe(7);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove).toEqual({
			playerId: 0,
			from: 19,
			to: 7,
			steps: [20, 21],
			warp: { from: 21, to: 7 },
			earthGrants: 1,
			trappedByBlackHole: false,
		});
	});

	it("does not warp when passing over a wormhole", () => {
		expect(roll(stateAt(5), [1, 2]).players[0].position).toBe(8);
		expect(roll(stateAt(5), [1, 2]).lastMove?.warp).toBeUndefined();
		expect(roll(stateAt(19), [1, 2]).players[0].position).toBe(22);
		expect(roll(stateAt(19), [1, 2]).lastMove?.warp).toBeUndefined();
	});

	it("pays exactly one grant when crossing Earth and landing on Alpha", () => {
		const state = roll(stateAt(25), [4, 6]);
		expect(state.players[0].position).toBe(21);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.steps).toEqual([26, 27, 0, 1, 2, 3, 4, 5, 6, 7]);
		expect(state.lastMove?.warp).toEqual({ from: 7, to: 21 });
		expect(state.lastMove?.earthGrants).toBe(1);
	});

	it("does not chain a warp back and forth", () => {
		const alpha = roll(stateAt(5), [1, 1]);
		expect(alpha.players[0].position).toBe(21);
		const beta = roll(stateAt(19), [1, 1]);
		expect(beta.players[0].position).toBe(7);
	});
});

describe("phase guards and deterministic dice", () => {
	it("returns the same state for invalid-phase transitions", () => {
		const rolled = roll(stateAt(1), [1, 1]);
		expect(rollDiceAndMove(rolled, { dice: [2, 2] })).toBe(rolled);
		const beforeEnd = stateAt(1);
		expect(endTurn(beforeEnd)).toBe(beforeEnd);
	});

	it("generates deterministic dice from an injected rng", () => {
		const ones = rollDiceAndMove(stateAt(0), { rng: () => 0 });
		expect(ones.lastRoll).toEqual([1, 1]);
		const sixes = rollDiceAndMove(stateAt(0), { rng: () => 0.999999 });
		expect(sixes.lastRoll).toEqual([6, 6]);
		const sequence = [0.5, 0.1];
		let index = 0;
		const mixed = rollDiceAndMove(stateAt(0), { rng: () => sequence[index++] ?? 0 });
		expect(mixed.lastRoll).toEqual([4, 1]);
		expect(mixed.players[0].position).toBe(5);
	});

	it("ignores gravity at Black Hole when merely passing over it", () => {
		const state = roll(stateAt(12), [1, 2]);
		expect(state.players[0].position).toBe(15);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.lastMove?.trappedByBlackHole).toBe(false);
	});
});
