import { describe, expect, it } from "vitest";
import {
	createGame,
	endTurn,
	getMatchResult,
	isTurnLimitReached,
	netWorth,
	passHostileTakeover,
	propertyValue,
	rollDiceAndMove,
	takeoverHostileSpace,
} from "./game";
import type { GameState, Rng } from "./types";

function dice(d1: number, d2: number): Rng {
	const values = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01];
	let call = 0;
	return () => values[call++ % values.length];
}

function constRng(value = 0.42): Rng {
	return () => value;
}

function withPositions(state: GameState, positions: Partial<Record<number, number>>): GameState {
	return {
		...state,
		players: state.players.map((p) => {
			const position = positions[p.id];
			return position !== undefined ? { ...p, position } : { ...p };
		}),
	};
}

describe("Quick Start modifier", () => {
	it("deals exactly 2 uniquely distributed unowned properties per player", () => {
		const state = createGame(2, { speedModifiers: { quickStart: true }, rng: constRng() });
		const ownedIndexes = Object.keys(state.properties).map(Number);
		expect(ownedIndexes).toHaveLength(4); // 2 players × 2 properties

		const byPlayer = new Map<number, number[]>();
		for (const index of ownedIndexes) {
			const owner = state.properties[index].ownerId;
			byPlayer.set(owner, [...(byPlayer.get(owner) ?? []), index]);
		}
		expect(byPlayer.get(1)).toHaveLength(2);
		expect(byPlayer.get(2)).toHaveLength(2);

		// Spaces are uniquely distributed: no double-dealing.
		const all = ownedIndexes;
		expect(new Set(all).size).toBe(all.length);
	});

	it("logs the quick start deals", () => {
		const state = createGame(2, { speedModifiers: { quickStart: true }, rng: constRng() });
		const quickStartLogs = state.log.filter((e) => e.text.includes("quick-started"));
		expect(quickStartLogs).toHaveLength(4);
	});

	it("deals zero properties by default", () => {
		const state = createGame(2, { rng: constRng() });
		expect(Object.keys(state.properties)).toHaveLength(0);
	});

	it("gives 4 players 2 quick-started properties each", () => {
		const state = createGame(4, { speedModifiers: { quickStart: true }, rng: constRng() });
		expect(Object.keys(state.properties)).toHaveLength(8);
		for (const p of state.players) {
			const mine = Object.values(state.properties).filter((own) => own.ownerId === p.id);
			expect(mine).toHaveLength(2);
		}
	});
});

describe("Turn Limit modifier", () => {
	it("ends the match at round 21 with the highest net worth as winner", () => {
		const state = createGame(2, { speedModifiers: { turnLimit: true }, rng: constRng() });
		expect(isTurnLimitReached(state)).toBe(false);

		const over = { ...state, turn: 40 };
		const next = endTurn(over);
		expect(next.turn).toBe(41);

		const result = getMatchResult(next);
		expect(result?.kind).toBe("net-worth");
		// Both players start equal — the earliest player wins the tie.
		expect(result?.winner.id).toBe(1);
	});

	it("highest net worth wins, beating turn count", () => {
		const base = createGame(2, { speedModifiers: { turnLimit: true }, rng: constRng() });
		const state: GameState = {
			...base,
			turn: 41,
			players: [
				{ ...base.players[0], credits: 300 },
				{ ...base.players[1], credits: 2500 },
			],
		};
		const result = getMatchResult(state);
		expect(result?.kind).toBe("net-worth");
		expect(result?.winner.id).toBe(2);
	});

	it("is inactive when the modifier is off", () => {
		const state = createGame(2, { speedModifiers: { turnLimit: false }, rng: constRng() });
		const over = { ...state, turn: 41 };
		expect(isTurnLimitReached(over)).toBe(false);
		expect(getMatchResult(over)).toBeNull();
		const next = endTurn(over);
		expect(next.turn).toBe(42);
	});

	it("works with 3 players (turn 61 = round 21)", () => {
		const state = createGame(3, { speedModifiers: { turnLimit: true }, rng: constRng() });
		const before = { ...state, turn: 60 };
		expect(isTurnLimitReached(before)).toBe(false);
		const after = { ...state, turn: 61 };
		expect(isTurnLimitReached(after)).toBe(true);
	});

	it("last-standing wins take precedence over the turn limit", () => {
		const state = createGame(2, { speedModifiers: { turnLimit: true }, rng: constRng() });
		const withBankrupt: GameState = {
			...state,
			turn: 41,
			players: [
				{ ...state.players[0], eliminated: true, credits: 0 },
				{ ...state.players[1], credits: 5000 },
			],
		};
		const result = getMatchResult(withBankrupt);
		expect(result?.kind).toBe("last-standing");
		expect(result?.winner.id).toBe(2);
	});

	it("propertyValue excludes mortgaged spaces and includes upgrades", () => {
		const state: GameState = {
			...createGame(2, { rng: constRng() }),
			properties: {
				1: { ownerId: 1, upgrades: 2, mortgaged: false }, // Mercury 100 + 60 + 100
				2: { ownerId: 2, upgrades: 0, mortgaged: false }, // Venus 120
				5: { ownerId: 1, upgrades: 1, mortgaged: true }, // Mars mortgaged — excluded
			},
		};
		expect(propertyValue(state, 1)).toBe(100 + 60 + 100);
		expect(propertyValue(state, 2)).toBe(120);
		expect(netWorth(state, 1)).toBe(1000 + 260);
	});
});

describe("Hostile Takeover modifier", () => {
	function takeoverCase(modifier = true, upgrades = 0, ownerId = 2): GameState {
		const state = createGame(2, {
			speedModifiers: { hostileTakeover: modifier },
			rng: constRng(),
		});
		return {
			...state,
			players: [
				{ ...state.players[0], position: 0 },
				{ ...state.players[1], position: 0 },
			],
			properties: {
				6: { ownerId, upgrades, mortgaged: false }, // Phobos (price 150)
			},
		};
	}

	it("offers a takeover on an opponent's un-upgraded planet", () => {
		const state = takeoverCase();
		const next = rollDiceAndMove(state, dice(4, 2)); // 6 pips → lands on Phobos (6)
		expect(next.pendingInteraction).toMatchObject({
			kind: "hostile-takeover",
			spaceIndex: 6,
			sellerId: 2,
			amount: 2 * 150,
			rent: 8, // Phobos base rent
		});
	});

	it("transfers credits and ownership on takeover", () => {
		const next = rollDiceAndMove(takeoverCase(), dice(4, 2));
		const took = takeoverHostileSpace(next);
		expect(took.players[0].credits).toBe(1000 - 300);
		expect(took.players[1].credits).toBe(1000 + 300);
		expect(took.properties[6]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(took.pendingInteraction).toBeNull();
	});

	it("refuses takeover when the player cannot afford it", () => {
		const state = takeoverCase();
		const broke = {
			...state,
			players: [{ ...state.players[0], credits: 200 }, state.players[1]],
		};
		const next = rollDiceAndMove(broke, dice(4, 2));
		expect(next.pendingInteraction).toMatchObject({ kind: "hostile-takeover" });
		const took = takeoverHostileSpace(next);
		expect(took).toBe(next); // unchanged
	});

	it("passing pays the normal rent instead", () => {
		const next = rollDiceAndMove(takeoverCase(), dice(4, 2));
		const passed = passHostileTakeover(next);
		expect(passed.players[0].credits).toBe(1000 - 8);
		expect(passed.players[1].credits).toBe(1000 + 8);
		expect(passed.properties[6].ownerId).toBe(2); // ownership unchanged
		expect(passed.pendingInteraction).toBeNull();
	});

	it("offers no takeover when the planet is upgraded", () => {
		const next = rollDiceAndMove(takeoverCase(true, 1), dice(4, 2)); // 1 outpost
		// Rent for 1 outpost = 16 CR. P1 can pay → no pending interaction.
		expect(next.pendingInteraction).toBeNull();
		expect(next.players[0].credits).toBe(1000 - 16);
	});

	it("offers no takeover when the modifier is off", () => {
		const next = rollDiceAndMove(takeoverCase(false), dice(4, 2));
		expect(next.pendingInteraction).toBeNull();
		expect(next.players[0].credits).toBe(1000 - 8);
	});

	it("offers no takeover on galaxies", () => {
		const state = createGame(2, {
			speedModifiers: { hostileTakeover: true },
			rng: constRng(),
		});
		const placed = withPositions(state, { 1: 1 });
		const withGalaxy = {
			...placed,
			properties: {
				3: { ownerId: 2, upgrades: 0, mortgaged: false }, // Andromeda (galaxy)
			},
		};
		const next = rollDiceAndMove(withGalaxy, dice(1, 1)); // 2 pips → land on Andromeda (3)
		expect(next.pendingInteraction).toBeNull(); // rent of 40 is paid silently
		expect(next.players[0].credits).toBe(1000 - 40);
	});

	it("logs the hostile takeover", () => {
		const next = rollDiceAndMove(takeoverCase(), dice(4, 2));
		const took = takeoverHostileSpace(next);
		expect(took.log.some((e) => e.text.includes("took over"))).toBe(true);
	});
});
