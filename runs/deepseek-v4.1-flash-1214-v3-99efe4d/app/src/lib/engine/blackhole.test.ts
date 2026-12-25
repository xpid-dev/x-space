import { describe, expect, it } from "vitest";
import { buyProperty } from "./economy";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	endTurn,
	resolveBlackHole,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import { settleAuction } from "./testSupport";
import type { DiceRoll, GameState, Player } from "./types";

function stateAt(position: number, credits = STARTING_CREDITS): GameState {
	const base = createGame(2);
	return {
		...base,
		players: base.players.map((player) =>
			player.id === 0 ? { ...player, position, credits } : player,
		),
	};
}

function trappedState(overrides: Partial<Player> = {}): GameState {
	const base = createGame(2);
	return {
		...base,
		players: base.players.map((player) =>
			player.id === 0
				? {
						...player,
						position: 14,
						inBlackHole: true,
						blackHoleTurns: 0,
						...overrides,
					}
				: player,
		),
	};
}

function roll(state: GameState, dice: DiceRoll): GameState {
	return rollDiceAndMove(state, { dice });
}

function choiceState(dice: DiceRoll, credits = STARTING_CREDITS, turns = 1): GameState {
	const waiting = roll(trappedState({ blackHoleTurns: turns - 1, credits }), dice);
	if (waiting.phase !== "black-hole-choice") {
		throw new Error("Expected a black-hole-choice state");
	}
	return waiting;
}

function endPlayerOneTurn(state: GameState): GameState {
	const reset = {
		...state,
		players: state.players.map((player) => (player.id === 1 ? { ...player, position: 0 } : player)),
	};
	return endTurn(settleAuction(buyProperty(roll(reset, [1, 1]), false)));
}

describe("Black Hole landing and trap", () => {
	it("traps a player landing on 14 but ends the turn", () => {
		const state = roll(stateAt(9), [2, 3]);
		const player = state.players[0];
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.lastMove).toMatchObject({
			playerId: 0,
			from: 9,
			to: 14,
			steps: [10, 11, 12, 13, 14],
			trappedByBlackHole: true,
		});
		expect(state.lastMove?.warp).toBeUndefined();
	});

	it("dooms a trapped player's non-double into the choice phase", () => {
		const state = roll(trappedState(), [1, 2]);
		expect(state.phase).toBe("black-hole-choice");
		expect(state.pendingRoll).toEqual([1, 2]);
		expect(state.lastRoll).toEqual([1, 2]);
		expect(state.lastMove).toBeNull();
		expect(state.players[0].position).toBe(14);
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].blackHoleTurns).toBe(1);
	});

	it("tracks failed attempts across turns up to the auto-pay cap", () => {
		let state = trappedState();
		state = roll(state, [1, 2]);
		expect(state.players[0].blackHoleTurns).toBe(1);
		expect(state.phase).toBe("black-hole-choice");
		state = endTurn(resolveBlackHole(state, "stay"));
		state = endPlayerOneTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
		state = roll(state, [2, 3]);
		expect(state.phase).toBe("black-hole-choice");
		expect(state.players[0].blackHoleTurns).toBe(2);

		state = endTurn(resolveBlackHole(state, "stay"));
		state = endPlayerOneTurn(state);
		state = roll(state, [2, 3]);
		expect(state.phase).toBe("buy-decision");
		state = settleAuction(buyProperty(state, false));
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.pendingRoll).toBeNull();
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].position).toBe(19);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(state.lastMove?.escapedBlackHole).toBe("auto-fuel");
	});
});

describe("Black Hole escapes", () => {
	it("frees a trapped player on doubles and moves by the roll", () => {
		const state = roll(trappedState(), [2, 2]);
		const player = state.players[0];
		expect(player.position).toBe(18);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(STARTING_CREDITS);
		expect(state.phase).toBe("card-draw");
		expect(state.pendingCard).not.toBeNull();
		expect(state.lastMove).toEqual({
			playerId: 0,
			from: 14,
			to: 18,
			steps: [15, 16, 17, 18],
			earthGrants: 0,
			trappedByBlackHole: false,
			escapedBlackHole: "doubles",
		});
	});

	it("pays fuel and moves with landing effects on manual pay", () => {
		const waiting = choiceState([1, 2], 200);
		const moved = resolveBlackHole(waiting, "pay");
		expect(moved.phase).toBe("auction");
		const state = settleAuction(moved);
		const player = state.players[0];
		expect(player.credits).toBe(200 - BLACK_HOLE_FUEL_COST);
		expect(player.position).toBe(17);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.pendingRoll).toBeNull();
		expect(state.lastRoll).toEqual([1, 2]);
		expect(state.lastMove).toEqual({
			playerId: 0,
			from: 14,
			to: 17,
			steps: [15, 16, 17],
			earthGrants: 0,
			trappedByBlackHole: false,
			escapedBlackHole: "fuel",
		});
	});

	it("applies wormhole and Earth grant to a paid escape (14 + 7 → 21 → 7)", () => {
		const waiting = choiceState([3, 4], 200);
		const state = resolveBlackHole(waiting, "pay");
		const player = state.players[0];
		expect(player.position).toBe(7);
		expect(player.credits).toBe(200 - BLACK_HOLE_FUEL_COST + EARTH_GRANT);
		expect(player.inBlackHole).toBe(false);
		expect(state.lastMove).toEqual({
			playerId: 0,
			from: 14,
			to: 7,
			steps: [15, 16, 17, 18, 19, 20, 21],
			warp: { from: 21, to: 7 },
			earthGrants: 1,
			trappedByBlackHole: false,
			escapedBlackHole: "fuel",
		});
	});

	it("auto-pays on the third trapped attempt when credits cover the fee", () => {
		const moved = roll(trappedState({ blackHoleTurns: 2, credits: 80 }), [1, 2]);
		expect(moved.phase).toBe("auction");
		const state = settleAuction(moved);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.players[0].credits).toBe(30);
		expect(state.players[0].position).toBe(17);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.lastMove?.escapedBlackHole).toBe("auto-fuel");
	});

	it("enters fuel liquidation on a third-turn auto-fuel shortfall instead of clamping", () => {
		const state = roll(trappedState({ blackHoleTurns: 2, credits: 10 }), [1, 2]);
		expect(state.phase).toBe("liquidation");
		expect(state.debt).toEqual({
			amount: BLACK_HOLE_FUEL_COST,
			creditorId: null,
			reason: "fuel",
			escape: "auto-fuel",
		});
		expect(state.pendingRoll).toEqual([1, 2]);
		expect(state.lastMove).toBeNull();
		expect(state.players[0]).toMatchObject({
			credits: 10,
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
		});
		expect(state.lastEvent).toMatchObject({
			type: "debt",
			playerId: 0,
			amount: BLACK_HOLE_FUEL_COST,
			reason: "fuel",
			creditorId: null,
		});
	});

	it("applies landing effects to a third-turn auto-pay escape", () => {
		const state = roll(trappedState({ blackHoleTurns: 2, credits: 200 }), [3, 4]);
		expect(state.players[0].position).toBe(7);
		expect(state.players[0].credits).toBe(200 - BLACK_HOLE_FUEL_COST + EARTH_GRANT);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.lastMove?.warp).toEqual({ from: 21, to: 7 });
		expect(state.lastMove?.escapedBlackHole).toBe("auto-fuel");
	});

	it("stays at 14 with no movement when the player chooses stay", () => {
		const waiting = choiceState([1, 2]);
		const state = resolveBlackHole(waiting, "stay");
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.pendingRoll).toBeNull();
		expect(state.lastRoll).toEqual([1, 2]);
		expect(state.lastMove).toBeNull();
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
			credits: STARTING_CREDITS,
		});
	});

	it("enters fuel liquidation on short manual pay and leaves stay available", () => {
		const waiting = choiceState([1, 2], BLACK_HOLE_FUEL_COST - 1);
		const debt = resolveBlackHole(waiting, "pay");
		expect(debt.phase).toBe("liquidation");
		expect(debt.debt).toEqual({
			amount: BLACK_HOLE_FUEL_COST,
			creditorId: null,
			reason: "fuel",
			escape: "fuel",
		});
		expect(debt.pendingRoll).toEqual([1, 2]);
		expect(debt.lastMove).toBeNull();
		expect(debt.players[0]).toMatchObject({
			credits: BLACK_HOLE_FUEL_COST - 1,
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const stayed = resolveBlackHole(waiting, "stay");
		expect(stayed.phase).toBe("awaiting-end-turn");
		expect(stayed.players[0].credits).toBe(BLACK_HOLE_FUEL_COST - 1);
	});

	it("allows manual pay with exactly the fuel cost", () => {
		const waiting = choiceState([1, 2], BLACK_HOLE_FUEL_COST);
		const state = resolveBlackHole(waiting, "pay");
		expect(state.players[0].credits).toBe(0);
		expect(state.players[0].position).toBe(17);
	});

	it("ignores black-hole resolution outside the choice phase", () => {
		const normal = createGame(2);
		expect(resolveBlackHole(normal, "pay")).toBe(normal);
		expect(resolveBlackHole(normal, "stay")).toBe(normal);
		const rolled = roll(stateAt(1), [1, 1]);
		expect(resolveBlackHole(rolled, "pay")).toBe(rolled);
	});
});
