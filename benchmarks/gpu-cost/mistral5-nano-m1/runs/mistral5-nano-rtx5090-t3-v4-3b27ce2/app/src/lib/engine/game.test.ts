import { describe, expect, it } from "vitest";
import { BOARD_SPACES, spaceAt } from "./board";
import { createGame, endTurn, makeDice, payFuelAndEscape, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";
import { EARTH_GRANT, FUEL_COST, STARTING_CREDITS } from "./types";

interface StateOptions {
	credits?: number;
	trapped?: boolean;
	turns?: 0 | 1 | 2;
}

function playerAt(state: GameState, index = 0): Player {
	const player = state.players[index];
	if (!player) throw new Error(`Missing player ${index}`);
	return player;
}

function stateAt(position: number, options: StateOptions = {}): GameState {
	const state = createGame(2);
	const player = playerAt(state);
	const trap = options.trapped
		? { inBlackHole: true as const, blackHoleTurns: options.turns ?? 0 }
		: { inBlackHole: false as const, blackHoleTurns: 0 as const };
	const positioned: Player = {
		...player,
		position: options.trapped ? 14 : position,
		credits: options.credits ?? STARTING_CREDITS,
		...trap,
	};
	return {
		...state,
		players: [positioned, ...state.players.slice(1)],
	};
}

function roll(state: GameState, first: number, second: number) {
	return rollDiceAndMove(state, { first, second });
}

function active(state: GameState): Player {
	return playerAt(state, state.currentPlayerIndex);
}

describe("board data", () => {
	it("contains the canonical 28-space ring and corners", () => {
		expect(BOARD_SPACES).toHaveLength(28);
		expect(BOARD_SPACES.map((space) => space.index)).toEqual(
			Array.from({ length: 28 }, (_, index) => index),
		);
		expect(BOARD_SPACES[0].name).toBe("Earth");
		expect(BOARD_SPACES[7].name).toBe("Wormhole Alpha");
		expect(BOARD_SPACES[14].name).toBe("Black Hole");
		expect(BOARD_SPACES[21].name).toBe("Wormhole Beta");
		expect(BOARD_SPACES[27].name).toBe("The Moon");
	});

	it("gives every space an explicit economy contract and ordered rent tiers", () => {
		for (const space of BOARD_SPACES) {
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rent).not.toBeNull();
				const rent = space.rent;
				const tiers = [rent.base, rent.outpost1, rent.outpost2, rent.outpost3, rent.starbase];
				expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
			} else {
				expect(space.price).toBeNull();
				expect(space.rent).toBeNull();
			}
		}
	});

	it("retains both card deck discriminators and eight property color pairs", () => {
		expect(BOARD_SPACES.flatMap((space) => (space.kind === "card" ? [space.deck] : []))).toEqual([
			"anomaly",
			"subspace",
			"anomaly",
			"subspace",
		]);
		const groups = BOARD_SPACES.filter((space) => space.kind === "property").map(
			(space) => space.group,
		);
		expect(new Set(groups).size).toBe(8);
		for (const group of new Set(groups)) {
			expect(groups.filter((candidate) => candidate === group)).toHaveLength(2);
		}
	});

	it("rejects unknown rendered-independent board indices", () => {
		expect(() => spaceAt(-1)).toThrow(RangeError);
		expect(() => spaceAt(28)).toThrow(RangeError);
		expect(spaceAt(27).name).toBe("The Moon");
	});
});

describe("game creation and turn rotation", () => {
	it.each([2, 3, 4])("creates %i fleet seats at Earth with 1,500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.phase).toBe("awaitingRoll");
		expect(state.currentPlayerIndex).toBe(0);
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
	});

	it.each([0, 1, 5, 2.5])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});

	it.each([2, 3, 4])("rotates through %i players and wraps the round", (count) => {
		let state = createGame(count);
		for (let index = 0; index < count; index += 1) {
			expect(state.currentPlayerIndex).toBe(index);
			state = roll(state, 1, 1).state;
			state = endTurn(state);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
		expect(state.phase).toBe("awaitingRoll");
	});
});

describe("ordinary movement and Earth", () => {
	it("wraps 26 → 2 and pays Earth exactly once", () => {
		const result = roll(stateAt(26), 2, 2);
		expect(active(result.state).position).toBe(2);
		expect(active(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
	});

	it("pays exactly once when landing on Earth", () => {
		const result = roll(stateAt(24), 2, 2);
		expect(active(result.state).position).toBe(0);
		expect(active(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.path.at(-1)).toBe(0);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
	});

	it("does not trap when merely passing the Black Hole", () => {
		const result = roll(stateAt(8), 4, 4);
		expect(active(result.state).position).toBe(16);
		expect(active(result.state).inBlackHole).toBe(false);
		expect(result.events.some((event) => event.type === "black-hole-capture")).toBe(false);
	});

	it("captures only on landing at sector 14", () => {
		const result = roll(stateAt(10), 2, 2);
		expect(active(result.state).position).toBe(14);
		expect(active(result.state).inBlackHole).toBe(true);
		expect(active(result.state).blackHoleTurns).toBe(0);
		expect(result.state.phase).toBe("awaitingEndTurn");
	});

	it("does not trigger wormholes when passing their entry sectors", () => {
		const alphaPass = roll(stateAt(0), 4, 4);
		expect(active(alphaPass.state).position).toBe(8);
		expect(alphaPass.events.some((event) => event.type === "wormhole-warp")).toBe(false);
		const betaPass = roll(stateAt(15), 4, 4);
		expect(active(betaPass.state).position).toBe(23);
		expect(betaPass.events.some((event) => event.type === "wormhole-warp")).toBe(false);
	});
});

describe("wormholes", () => {
	it("warps Alpha 7 → 21 once without an Earth grant", () => {
		const result = roll(stateAt(0), 3, 4);
		expect(active(result.state).position).toBe(21);
		expect(active(result.state).credits).toBe(STARTING_CREDITS);
		expect(result.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(result.warpPath).toHaveLength(14);
		expect(result.events).toContainEqual({
			type: "wormhole-warp",
			playerId: "player-1",
			from: 7,
			to: 21,
		});
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(0);
	});

	it("warps Beta 21 → 7, crosses Earth, and pays one grant", () => {
		const result = roll(stateAt(15), 3, 3);
		expect(active(result.state).position).toBe(7);
		expect(active(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.warpPath).toContain(0);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		expect(result.events).toContainEqual({
			type: "wormhole-warp",
			playerId: "player-1",
			from: 21,
			to: 7,
		});
	});

	it("does not recursively warp back and pays once when the ordinary leg crosses Earth", () => {
		const result = roll(stateAt(25), 4, 6);
		expect(active(result.state).position).toBe(21);
		expect(active(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		expect(result.events.filter((event) => event.type === "wormhole-warp")).toHaveLength(1);
	});
});

describe("Black Hole escape matrix", () => {
	it("offers fuel or decline after a first non-double without moving", () => {
		const initial = stateAt(0, { trapped: true });
		const snapshot = JSON.stringify(initial);
		const result = roll(initial, 2, 3);
		expect(result.state.phase).toBe("awaitingEscape");
		expect(result.path).toEqual([]);
		expect(active(result.state).position).toBe(14);
		expect(active(result.state).blackHoleTurns).toBe(1);
		expect(result.state.pendingRoll?.total).toBe(5);
		expect(JSON.stringify(initial)).toBe(snapshot);
	});

	it("pays 50 CR and moves with the pending roll", () => {
		const initial = stateAt(0, { trapped: true });
		const pending = roll(initial, 2, 3).state;
		const result = payFuelAndEscape(pending);
		expect(active(result.state).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(active(result.state).position).toBe(19);
		expect(active(result.state).inBlackHole).toBe(false);
		expect(active(result.state).blackHoleTurns).toBe(0);
		expect(result.path).toEqual([15, 16, 17, 18, 19]);
		expect(result.events).toContainEqual({
			type: "fuel-payment",
			playerId: "player-1",
			amount: FUEL_COST,
		});
		expect(active(pending).credits).toBe(STARTING_CREDITS);
	});

	it("declines through endTurn and retains the escape count", () => {
		const pending = roll(stateAt(0, { trapped: true }), 2, 3).state;
		const ended = endTurn(pending);
		expect(ended.currentPlayerIndex).toBe(1);
		expect(ended.phase).toBe("awaitingRoll");
		expect(ended.pendingRoll).toBeNull();
		expect(playerAt(ended, 0).position).toBe(14);
		expect(playerAt(ended, 0).inBlackHole).toBe(true);
		expect(playerAt(ended, 0).blackHoleTurns).toBe(1);
		expect(ended.log.join(" ")).toContain("declined fuel");
	});

	it("auto-pays on the third non-double", () => {
		const result = roll(stateAt(0, { trapped: true, turns: 2 }), 2, 3);
		expect(result.state.phase).toBe("awaitingEndTurn");
		expect(active(result.state).position).toBe(19);
		expect(active(result.state).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(active(result.state).inBlackHole).toBe(false);
		expect(result.events.some((event) => event.type === "fuel-payment")).toBe(true);
	});

	it("leaves an unaffordable third auto-pay trapped without negative credits", () => {
		const result = roll(stateAt(0, { trapped: true, turns: 2, credits: 49 }), 2, 3);
		expect(result.state.phase).toBe("awaitingEndTurn");
		expect(active(result.state).position).toBe(14);
		expect(active(result.state).credits).toBe(49);
		expect(active(result.state).inBlackHole).toBe(true);
		expect(active(result.state).blackHoleTurns).toBe(0);
		expect(result.events).toContainEqual({ type: "fuel-unavailable", playerId: "player-1" });
		expect(endTurn(result.state).currentPlayerIndex).toBe(1);
	});

	it("allows doubles to escape on turn three even with no fuel money", () => {
		const result = roll(stateAt(0, { trapped: true, turns: 2, credits: 0 }), 3, 3);
		expect(active(result.state).position).toBe(20);
		expect(active(result.state).credits).toBe(0);
		expect(active(result.state).inBlackHole).toBe(false);
		expect(result.events).toContainEqual({
			type: "black-hole-escape",
			playerId: "player-1",
			method: "doubles",
		});
	});

	it("rejects an unaffordable manual payment without mutating the pending state", () => {
		const pending = roll(stateAt(0, { trapped: true, credits: 49 }), 2, 3).state;
		const snapshot = JSON.stringify(pending);
		expect(() => payFuelAndEscape(pending)).toThrow("Insufficient credits");
		expect(JSON.stringify(pending)).toBe(snapshot);
	});

	it("resolves a wormhole during a paid escape and pays Earth once", () => {
		const pending = roll(stateAt(0, { trapped: true }), 3, 4).state;
		const result = payFuelAndEscape(pending);
		expect(active(result.state).position).toBe(7);
		expect(active(result.state).credits).toBe(STARTING_CREDITS - FUEL_COST + EARTH_GRANT);
		expect(result.events.filter((event) => event.type === "wormhole-warp")).toHaveLength(1);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
	});
});

describe("transition validation", () => {
	it.each([
		[0, 1],
		[7, 1],
		[1.5, 2],
		[-1, 3],
	])("rejects invalid dice %s/%s", (first, second) => {
		const state = createGame(2);
		const snapshot = JSON.stringify(state);
		expect(() => roll(state, first, second)).toThrow(RangeError);
		expect(JSON.stringify(state)).toBe(snapshot);
	});

	it("rejects duplicate rolls and invalid phase transitions", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow("Roll dice");
		const rolled = roll(state, 1, 2).state;
		expect(() => roll(rolled, 1, 2)).toThrow("Cannot roll");
		expect(() => payFuelAndEscape(rolled)).toThrow("Cannot pay fuel");
	});

	it("validates dice face helpers", () => {
		expect(makeDice(6, 6)).toMatchObject({ total: 12, doubles: true });
		expect(makeDice(1, 6)).toMatchObject({ total: 7, doubles: false });
	});
});
