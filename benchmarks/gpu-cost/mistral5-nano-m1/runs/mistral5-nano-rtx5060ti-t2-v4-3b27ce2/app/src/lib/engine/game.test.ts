import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import {
	BLACK_HOLE_FUEL,
	createGame,
	EARTH_GRANT,
	endTurn,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { DiceInput, GameState, Player } from "./types";

function playerAt(state: GameState, index = 0): Player {
	const player = state.players[index];
	if (!player) throw new Error(`Missing test player ${index}`);
	return player;
}

function withPlayer(state: GameState, index: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, playerIndex) =>
			playerIndex === index ? { ...player, ...patch } : { ...player },
		),
	};
}

function at(position: number, patch: Partial<Player> = {}): GameState {
	return withPlayer(createGame(2), 0, { position, ...patch });
}

function trapped(turns = 0, credits = STARTING_CREDITS): GameState {
	return at(14, { inBlackHole: true, blackHoleTurns: turns, credits });
}

describe("board data", () => {
	it("defines the complete indexed ring and mechanic discriminants", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD.filter((space) => space.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "card")).toHaveLength(4);
		expect(spaceAt(0)).toMatchObject({ name: "Earth", mechanic: "earth" });
		expect(spaceAt(7)).toMatchObject({ mechanic: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ mechanic: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ mechanic: "wormhole-beta" });
		expect(spaceAt(27).name).toBe("The Moon");
		for (const space of BOARD) {
			if (space.kind === "property") expect(space.rentTiers).toHaveLength(5);
			if (space.kind === "galaxy") expect(space.rents).toEqual([25, 50, 100, 200]);
		}
	});

	it("rejects positions outside the ring", () => {
		expect(() => spaceAt(-1)).toThrow(/invalid board position/i);
		expect(() => spaceAt(28)).toThrow(/invalid board position/i);
		expect(() => spaceAt(1.5)).toThrow(/invalid board position/i);
	});
});

describe("game creation and turn rotation", () => {
	it.each([2, 3, 4])("creates %i ships at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("ready");
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
		}
	});

	it.each([2, 3, 4])("rotates through all %i players", (count) => {
		let state = createGame(count);
		for (let turn = 0; turn < count; turn += 1) {
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe((turn + 1) % count);
			expect(state.phase).toBe("ready");
		}
	});

	it.each([0, 1, 5, 2.5])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(/player count/i);
	});
});

describe("movement and Mission Grants", () => {
	it("moves clockwise and records normal tile hops", () => {
		const state = rollDiceAndMove(createGame(2), [1, 2]);
		expect(playerAt(state).position).toBe(3);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS);
		expect(state.receipt?.path).toEqual([1, 2, 3]);
		expect(state.receipt?.steps).toEqual([
			{ from: 0, to: 1 },
			{ from: 1, to: 2 },
			{ from: 2, to: 3 },
		]);
		expect(state.phase).toBe("awaiting-end");
	});

	it("wraps from 26 to 2 and pays Earth exactly once", () => {
		const state = rollDiceAndMove(at(26), [2, 2]);
		expect(playerAt(state).position).toBe(2);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.receipt?.path).toEqual([27, 0, 1, 2]);
		expect(state.receipt?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("pays for an exact Earth landing without a second grant", () => {
		const state = rollDiceAndMove(at(25), [1, 2]);
		expect(playerAt(state).position).toBe(0);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.receipt?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});

	it("does not pay when a roll does not cross Earth", () => {
		const state = rollDiceAndMove(at(1), [2, 3]);
		expect(playerAt(state).position).toBe(6);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS);
	});

	it("derives dice totals and doubles from injected values", () => {
		const inconsistent: DiceInput = { first: 3, second: 3, total: 99, doubles: false };
		const state = rollDiceAndMove(createGame(2), inconsistent);
		expect(state.lastRoll).toEqual({ first: 3, second: 3, total: 6, doubles: true });
		expect(playerAt(state).position).toBe(6);
	});

	it("uses an injected RNG when dice are omitted", () => {
		const values = [0, 0.5];
		const state = rollDiceAndMove(createGame(2), undefined, () => values.shift() ?? 0);
		expect(state.lastRoll).toMatchObject({ first: 1, second: 4, total: 5 });
		expect(playerAt(state).position).toBe(5);
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta once without an Earth grant", () => {
		const state = rollDiceAndMove(at(5), [1, 1]);
		expect(playerAt(state).position).toBe(21);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS);
		expect(state.receipt?.warp).toMatchObject({ from: 7, to: 21, earthCrossed: false });
		expect(state.receipt?.warp?.path).toHaveLength(14);
		expect(state.receipt?.path).toEqual([6, 7]);
	});

	it("warps Beta to Alpha across Earth and pays once", () => {
		const state = rollDiceAndMove(at(19), [1, 1]);
		expect(playerAt(state).position).toBe(7);
		expect(playerAt(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.receipt?.warp).toMatchObject({ from: 21, to: 7, earthCrossed: true });
		expect(state.receipt?.warp?.path).toContain(0);
		expect(state.receipt?.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});
});

describe("Black Hole turns", () => {
	it("traps a ship that lands on Space 14", () => {
		const state = rollDiceAndMove(at(12), [1, 1]);
		expect(playerAt(state)).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		expect(state.receipt?.capture).toBe(true);
		expect(state.phase).toBe("awaiting-end");
	});

	it("frees and moves a trapped player on doubles", () => {
		const state = rollDiceAndMove(trapped(2), [3, 3]);
		expect(playerAt(state)).toMatchObject({
			position: 20,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.receipt?.escapeMethod).toBe("doubles");
	});

	it("holds a non-double roll for an optional paid escape", () => {
		const rolled = rollDiceAndMove(trapped(), [2, 3]);
		expect(rolled.phase).toBe("awaiting-escape");
		expect(playerAt(rolled)).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		expect(rolled.pendingRoll?.total).toBe(5);
		const paid = payBlackHoleEscape(rolled);
		expect(playerAt(paid)).toMatchObject({
			position: 19,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.receipt?.escapeMethod).toBe("fuel");
	});

	it("resolves wormhole and Earth effects after a paid escape", () => {
		const rolled = rollDiceAndMove(trapped(), [2, 5]);
		const paid = payBlackHoleEscape(rolled);
		expect(playerAt(paid).position).toBe(7);
		expect(playerAt(paid).credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL + EARTH_GRANT);
		expect(paid.receipt?.warp).toMatchObject({ from: 21, to: 7, earthCrossed: true });
	});

	it("keeps the trap and counter when a player chooses to remain", () => {
		const rolled = rollDiceAndMove(trapped(), [2, 3]);
		const ended = endTurn(rolled);
		expect(ended.currentPlayerIndex).toBe(1);
		expect(ended.phase).toBe("ready");
		expect(ended.pendingRoll).toBeNull();
		expect(playerAt(ended, 0)).toMatchObject({ inBlackHole: true, blackHoleTurns: 1 });
	});

	it("auto-pays on trapped turn three when affordable", () => {
		const state = rollDiceAndMove(trapped(2), [2, 3]);
		expect(playerAt(state)).toMatchObject({
			position: 19,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.receipt?.escapeMethod).toBe("auto-fuel");
		expect(state.phase).toBe("awaiting-end");
	});

	it("never creates negative credits or phantom movement on the third turn", () => {
		const state = rollDiceAndMove(trapped(2, 40), [2, 3]);
		expect(state.phase).toBe("awaiting-escape");
		expect(playerAt(state)).toMatchObject({ position: 14, credits: 40, inBlackHole: true });
		expect(() => payBlackHoleEscape(state)).toThrow(/insufficient/i);
		const ended = endTurn(state);
		expect(playerAt(ended, 0)).toMatchObject({ position: 14, credits: 40, inBlackHole: true });
	});
});

describe("validation and immutability", () => {
	it.each([
		[0, 6],
		[7, 1],
		[1.5, 2],
		[1, Number.NaN],
	] as const)("rejects invalid dice %j", (first, second) => {
		expect(() => rollDiceAndMove(createGame(2), [first, second])).toThrow(/invalid die/i);
	});

	it("rejects invalid RNG values", () => {
		expect(() => rollDiceAndMove(createGame(2), undefined, () => 1)).toThrow(/rng/i);
		expect(() => rollDiceAndMove(createGame(2), undefined, () => -0.1)).toThrow(/rng/i);
	});

	it("rejects malformed positions and invalid phase actions", () => {
		expect(() => rollDiceAndMove(at(28), [1, 1])).toThrow(/position/i);
		const rolled = rollDiceAndMove(createGame(2), [1, 1]);
		expect(() => rollDiceAndMove(rolled, [1, 1])).toThrow(/finish/i);
		expect(() => payBlackHoleEscape(createGame(2))).toThrow(/roll/i);
	});

	it("does not mutate input state across roll, payment, and end-turn", () => {
		const initial = trapped();
		const snapshot = structuredClone(initial);
		const rolled = rollDiceAndMove(initial, [2, 3]);
		expect(initial).toEqual(snapshot);
		const paidSnapshot = structuredClone(rolled);
		const paid = payBlackHoleEscape(rolled);
		expect(rolled).toEqual(paidSnapshot);
		const endedSnapshot = structuredClone(paid);
		endTurn(paid);
		expect(paid).toEqual(endedSnapshot);
		expect(playerAt(paid).position).toBe(19);
	});
});
