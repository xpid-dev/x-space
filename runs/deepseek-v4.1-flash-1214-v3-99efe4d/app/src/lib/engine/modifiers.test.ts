import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { createGame, endTurn } from "./game";
import { declareBankruptcy } from "./liquidation";
import {
	dealQuickStart,
	mergeModifiers,
	netWorth,
	netWorthFor,
	TURN_LIMIT_ROUNDS,
	turnLimitWinnerId,
} from "./modifiers";
import { DEFAULT_MODIFIERS } from "./setup";
import type { GameState, Ownership, Player } from "./types";

function seededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function withPlayers(
	state: GameState,
	updates: Partial<Record<number, Partial<Player>>>,
): GameState {
	return {
		...state,
		players: state.players.map((player) => ({ ...player, ...updates[player.id] })),
	};
}

function withOwnership(state: GameState, index: number, entry: Ownership | null): GameState {
	return {
		...state,
		ownership: state.ownership.map((candidate, spaceIndex) =>
			spaceIndex === index ? entry : candidate,
		),
	};
}

function advance(state: GameState): GameState {
	return endTurn({ ...state, phase: "awaiting-end-turn" });
}

describe("modifier defaults", () => {
	it("keeps all optional fast-pace modifiers off by default", () => {
		expect(DEFAULT_MODIFIERS).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(createGame(2).modifiers).toEqual(DEFAULT_MODIFIERS);
		expect(mergeModifiers({ hostileTakeover: true })).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: true,
		});
	});

	it("does not deal properties when Quick Start is off", () => {
		const state = createGame(4, { rng: seededRng(2) });
		expect(state.ownership.every((entry) => entry === null)).toBe(true);
	});
});

describe("Quick Start", () => {
	it.each([2, 3, 4] as const)(
		"deals every commander two distinct unowned planets for %i players",
		(count) => {
			const state = createGame(count, {
				modifiers: { quickStart: true },
				rng: seededRng(7),
			});
			const counts = new Array<number>(count).fill(0);
			let total = 0;
			for (const [index, entry] of state.ownership.entries()) {
				if (!entry) continue;
				total += 1;
				counts[entry.ownerId] = (counts[entry.ownerId] ?? 0) + 1;
				expect(entry.level).toBe(0);
				expect(entry.mortgaged).toBe(false);
				expect(getSpace(index).kind).toBe("property");
			}
			expect(total).toBe(count * 2);
			expect(counts).toEqual(new Array<number>(count).fill(2));
			for (const player of state.players) {
				expect(player.credits).toBe(1500);
			}
		},
	);

	it("never deals galaxies, corners, or card spaces and is seed-deterministic", () => {
		const first = createGame(4, { modifiers: { quickStart: true }, rng: seededRng(20) });
		const second = createGame(4, { modifiers: { quickStart: true }, rng: seededRng(20) });
		expect(first.ownership).toEqual(second.ownership);
		const ownedIndexes = first.ownership.flatMap((entry, index) => (entry ? [index] : []));
		expect(ownedIndexes).toHaveLength(8);
		expect(new Set(ownedIndexes).size).toBe(8);
		for (const index of ownedIndexes) {
			const space = getSpace(index);
			expect(space.kind).toBe("property");
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(index).not.toBe(3);
				expect(index).not.toBe(10);
				expect(index).not.toBe(17);
				expect(index).not.toBe(24);
			}
		}
		const custom = dealQuickStart(first.ownership, 2, seededRng(99));
		expect(custom).toHaveLength(first.ownership.length);
	});
});

describe("Turn Limit", () => {
	it("increments rounds only when the turn wraps past the last seat", () => {
		let state = createGame(3, { rng: seededRng(6), modifiers: { turnLimit: true } });
		expect(state.round).toBe(1);
		state = advance(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.round).toBe(1);
		state = advance(state);
		expect(state.currentPlayerIndex).toBe(2);
		expect(state.round).toBe(1);
		state = advance(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("ends after exactly 20 completed rounds and crowns the highest net worth", () => {
		let state = withPlayers(
			createGame(2, {
				modifiers: { turnLimit: true },
				rng: seededRng(8),
				players: [{}, {}],
			}),
			{ 1: { credits: 1600 } },
		);
		for (let turn = 0; turn < TURN_LIMIT_ROUNDS * 2 - 1; turn += 1) {
			state = advance(state);
		}
		expect(state.phase).toBe("awaiting-roll");
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(state.currentPlayerIndex).toBe(1);
		state = advance(state);
		expect(state.phase).toBe("game-over");
		expect(state.victoryReason).toBe("turn-limit");
		expect(state.winnerId).toBe(1);
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(state.lastEvent).toEqual({
			type: "time-limit",
			winnerId: 1,
			round: TURN_LIMIT_ROUNDS,
		});
	});

	it("keeps playing past 20 rounds when Turn Limit is disabled", () => {
		let state = createGame(2, { rng: seededRng(9) });
		for (let turn = 0; turn < TURN_LIMIT_ROUNDS * 2; turn += 1) {
			state = advance(state);
		}
		expect(state.phase).toBe("awaiting-roll");
		expect(state.round).toBe(TURN_LIMIT_ROUNDS + 1);
		expect(state.winnerId).toBeNull();
	});

	it("computes net worth from credits plus base planet and galaxy prices", () => {
		const base = withPlayers(createGame(2, { rng: seededRng(10) }), {
			0: { credits: 1000 },
			1: { credits: 660 },
		});
		let state = withOwnership(base, 1, { ownerId: 0, level: 4, mortgaged: true });
		state = withOwnership(state, 24, { ownerId: 0, level: 0, mortgaged: false });
		state = withOwnership(state, 27, { ownerId: 1, level: 0, mortgaged: false });
		expect(netWorth(state, 0)).toBe(1000 + 60 + 300);
		expect(netWorth(state, 1)).toBe(660 + 400);
		expect(netWorthFor(state.players, state.ownership, 99)).toBe(0);
		// Net worth ties break on liquid credits, then on lowest seat id.
		expect(turnLimitWinnerId(state.players, state.ownership)).toBe(0);
		const tieBase = withPlayers(createGame(2, { rng: seededRng(10) }), {
			0: { credits: 660 },
			1: { credits: 660 },
		});
		const tieState = withOwnership(
			withOwnership(tieBase, 1, { ownerId: 0, level: 0, mortgaged: false }),
			2,
			{ ownerId: 1, level: 0, mortgaged: false },
		);
		expect(netWorthFor(tieState.players, tieState.ownership, 0)).toBe(720);
		expect(netWorthFor(tieState.players, tieState.ownership, 1)).toBe(720);
		expect(turnLimitWinnerId(tieState.players, tieState.ownership)).toBe(0);
	});

	it("excludes eliminated commanders from the Turn Limit ranking", () => {
		const base = withPlayers(createGame(3, { rng: seededRng(14) }), {
			0: { credits: 5000, active: false, bankrupt: true },
			1: { credits: 1200 },
			2: { credits: 1100 },
		});
		expect(turnLimitWinnerId(base.players, base.ownership)).toBe(1);
	});

	it("finalizes immediately when a bankruptcy hand-off wraps on round 20", () => {
		const base = withPlayers(createGame(3, { modifiers: { turnLimit: true }, rng: seededRng(4) }), {
			0: { credits: 1500 },
			1: { credits: 1000 },
			2: { credits: 100 },
		});
		const liquidating: GameState = {
			...base,
			round: TURN_LIMIT_ROUNDS,
			currentPlayerIndex: 2,
			phase: "liquidation",
			debt: { amount: 50, creditorId: 0, reason: "rent" },
		};
		const next = declareBankruptcy(liquidating);
		expect(next.phase).toBe("game-over");
		expect(next.victoryReason).toBe("turn-limit");
		expect(next.winnerId).toBe(0);
		expect(next.round).toBe(TURN_LIMIT_ROUNDS);
		expect(next.players[2].bankrupt).toBe(true);
		expect(next.players[0].credits).toBe(1600);
		expect(next.lastEvent).toEqual({
			type: "time-limit",
			winnerId: 0,
			round: TURN_LIMIT_ROUNDS,
		});
	});

	it("continues the match when a bankruptcy wrap happens before round 20", () => {
		const base = withPlayers(createGame(3, { modifiers: { turnLimit: true }, rng: seededRng(5) }), {
			0: { credits: 1500 },
			1: { credits: 1000 },
			2: { credits: 100 },
		});
		const liquidating: GameState = {
			...base,
			round: 19,
			currentPlayerIndex: 2,
			phase: "liquidation",
			debt: { amount: 50, creditorId: null, reason: "rent" },
		};
		const next = declareBankruptcy(liquidating);
		expect(next.phase).toBe("awaiting-roll");
		expect(next.currentPlayerIndex).toBe(0);
		expect(next.round).toBe(20);
	});
});
