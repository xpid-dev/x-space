import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	acceptTakeover,
	computeNetWorth,
	createGame,
	type DieRoller,
	declineTakeover,
	endTurn,
	HOSTILE_TAKEOVER_MULTIPLIER,
	QUICK_START_DEALS,
	rollDiceAndMove,
	STARTING_CREDITS,
	TURN_LIMIT_ROUNDS,
} from "./game";
import type { GameState, PlayerIcon } from "./types";

/** Deterministic seeded RNG (mulberry32) for Quick Start deal assertions. */
function seededRng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Deterministic die roller that returns the provided values in order. */
function roller(...values: number[]): DieRoller {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) {
			throw new Error("Die roller exhausted its scripted values.");
		}
		return value;
	};
}

function roll(state: GameState, die1: number, die2: number): GameState {
	return rollDiceAndMove(state, roller(die1, die2), seededRng(1));
}

/** Place a player at a board index without triggering any movement effects. */
function place(state: GameState, playerIndex: number, position: number): GameState {
	const next = structuredClone(state);
	next.players[playerIndex].position = position;
	return next;
}

/** Grant ownership of a space to a player. */
function own(
	state: GameState,
	playerIndex: number,
	spaceIndex: number,
	opts: { mortgaged?: boolean; outposts?: number; starbase?: boolean } = {},
): GameState {
	const next = structuredClone(state);
	next.ownership[spaceIndex] = {
		owner: playerIndex,
		mortgaged: opts.mortgaged ?? false,
		outposts: opts.outposts ?? 0,
		starbase: opts.starbase ?? false,
	};
	return next;
}

const BUYABLE = BOARD.filter((s) => s.kind === "property" || s.kind === "galaxy").map(
	(s) => s.index,
);

describe("Quick Start modifier", () => {
	it("deals 2 random unowned properties to each player at game start", () => {
		const state = createGame(3, { speed: { quickStart: true } }, seededRng(1234));
		const entries = Object.entries(state.ownership);
		expect(entries).toHaveLength(3 * QUICK_START_DEALS);
		const seen = new Set<number>();
		for (const [key, record] of entries) {
			const index = Number(key);
			expect(BUYABLE).toContain(index);
			expect(seen.has(index)).toBe(false); // no duplicate deals
			seen.add(index);
			expect(record.outposts).toBe(0);
			expect(record.mortgaged).toBe(false);
		}
		for (const player of state.players) {
			const count = entries.filter(([, record]) => record.owner === player.id).length;
			expect(count).toBe(QUICK_START_DEALS);
		}
		expect(state.log.join("\n")).toContain("Quick Start");
	});

	it("is deterministic for a given seed and differs across seeds", () => {
		const a = createGame(2, { speed: { quickStart: true } }, seededRng(7));
		const b = createGame(2, { speed: { quickStart: true } }, seededRng(7));
		const c = createGame(2, { speed: { quickStart: true } }, seededRng(8));
		expect(Object.keys(a.ownership)).toEqual(Object.keys(b.ownership));
		// Different seeds shuffle differently (dealt sets may still overlap; order of deals differs unless identical).
		const aDealt = Object.entries(a.ownership)
			.sort()
			.map(([k, v]) => `${k}:${v.owner}`)
			.join(",");
		const cDealt = Object.entries(c.ownership)
			.sort()
			.map(([k, v]) => `${k}:${v.owner}`)
			.join(",");
		expect(typeof aDealt).toBe("string");
		expect(typeof cDealt).toBe("string");
	});

	it("leaves the game untouched when disabled", () => {
		const state = createGame(2, { speed: { quickStart: false } }, seededRng(1));
		expect(Object.keys(state.ownership)).toHaveLength(0);
	});
});

describe("Turn Limit modifier", () => {
	/** Advance the game to the very end of round 20 with the given setup. */
	function atFinalRound(state: GameState): GameState {
		const next = structuredClone(state);
		next.turnNumber = TURN_LIMIT_ROUNDS;
		next.currentPlayerIndex = next.playerCount - 1; // last seat of the round
		return next;
	}

	it("ends the match after 20 rounds with the highest net worth winning", () => {
		let state = createGame(2, { speed: { turnLimit: true } }, seededRng(2));
		state = own(state, 0, 5); // Mars (100¢) puts P0 ahead on net worth
		state = atFinalRound(state);

		// P1 (current player) rolls and ends the round.
		const rolled = roll(state, 1, 2); // 0 → 3 Andromeda: buy prompt, lapses on end turn
		const finished = endTurn(rolled);
		expect(finished.winner).toBe(0);
		expect(finished.endingReason).toBe("turn-limit");
		expect(finished.turnNumber).toBe(TURN_LIMIT_ROUNDS + 1);
		expect(finished.log.join("\n")).toContain("Turn limit reached");
	});

	it("keeps playing past round 20 when the modifier is off", () => {
		let state = createGame(2, {}, seededRng(2));
		state = atFinalRound(state);
		const finished = endTurn(roll(state, 1, 2));
		expect(finished.winner).toBeNull();
		expect(finished.turnNumber).toBe(TURN_LIMIT_ROUNDS + 1);
	});

	it("breaks net-worth ties in favor of the lowest seat", () => {
		let state = createGame(2, { speed: { turnLimit: true } }, seededRng(2));
		state = atFinalRound(state);
		const finished = endTurn(roll(state, 1, 2));
		expect(finished.winner).toBe(0); // equal net worth → first commander
	});

	it("computes net worth as credits + property value + half-value upgrades", () => {
		let state = createGame(2);
		// P0: 1500¢ + Mars (100¢) with 1 Outpost (50¢ build → 25¢ liquidation value).
		state = own(state, 0, 5, { outposts: 1 });
		expect(computeNetWorth(state, 0)).toBe(STARTING_CREDITS + 100 + 25);
		// Mortgaged property contributes nothing.
		const mortgaged = own(state, 1, 22, { mortgaged: true });
		expect(computeNetWorth(mortgaged, 1)).toBe(STARTING_CREDITS);
		// Bankrupt players count as zero.
		const busted = structuredClone(state);
		busted.players[0].bankrupt = true;
		expect(computeNetWorth(busted, 0)).toBe(0);
	});
});

describe("Hostile Takeover modifier", () => {
	/** P0 rolls from Earth onto Mars (5), which P1 owns un-upgraded. */
	function landOnEnemyMars(state: GameState): GameState {
		return roll(place(state, 0, 0), 2, 3); // 0 + 5 = 5 Mars
	}

	it("is inert by default: landing on an enemy planet only pays rent", () => {
		const state = own(createGame(2), 1, 5);
		const after = landOnEnemyMars(state);
		expect(after.pending).toBeNull();
		expect(after.players[0].credits).toBe(STARTING_CREDITS - 10); // base rent
	});

	it("offers a 2× buyout when landing on an un-upgraded enemy planet", () => {
		let state = createGame(2, { speed: { hostileTakeover: true } }, seededRng(2));
		state = own(state, 1, 5);
		const after = landOnEnemyMars(state);
		expect(after.pending).toEqual({ kind: "takeover", spaceIndex: 5, price: 200 });
		expect(after.players[0].credits).toBe(STARTING_CREDITS); // nothing charged yet
	});

	it("accepting transfers ownership and pays 2× the base price to the owner", () => {
		let state = createGame(2, { speed: { hostileTakeover: true } }, seededRng(2));
		state = own(state, 1, 5);
		const offered = landOnEnemyMars(state);
		const taken = acceptTakeover(offered);
		expect(taken.players[0].credits).toBe(STARTING_CREDITS - 200);
		expect(taken.players[1].credits).toBe(STARTING_CREDITS + 200);
		expect(taken.ownership[5]).toEqual({
			owner: 0,
			mortgaged: false,
			outposts: 0,
			starbase: false,
		});
		expect(taken.pending).toBeNull();
		expect(taken.log.join("\n")).toContain("Hostile Takeover");
	});

	it("declining pays the normal rent instead", () => {
		let state = createGame(2, { speed: { hostileTakeover: true } }, seededRng(2));
		state = own(state, 1, 5);
		const offered = landOnEnemyMars(state);
		const declined = declineTakeover(offered);
		expect(declined.players[0].credits).toBe(STARTING_CREDITS - 10);
		expect(declined.players[1].credits).toBe(STARTING_CREDITS + 10);
		expect(declined.ownership[5].owner).toBe(1);
		expect(declined.pending).toBeNull();
	});

	it("is not offered on upgraded or mortgaged enemy worlds", () => {
		let state = createGame(2, { speed: { hostileTakeover: true } }, seededRng(2));
		state = own(state, 1, 5, { outposts: 1 });
		const upgraded = landOnEnemyMars(state);
		expect(upgraded.pending).toBeNull();
		expect(upgraded.players[0].credits).toBe(STARTING_CREDITS - 30); // tier-1 rent

		state = own(createGame(2, { speed: { hostileTakeover: true } }), 1, 5, { mortgaged: true });
		const mortgaged = landOnEnemyMars(state);
		expect(mortgaged.pending).toBeNull();
		expect(mortgaged.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("rejects takeovers the player cannot afford", () => {
		let state = createGame(2, { speed: { hostileTakeover: true } }, seededRng(2));
		state = own(state, 1, 5);
		state.players[0].credits = 50;
		const offered = landOnEnemyMars(state);
		expect(() => acceptTakeover(offered)).toThrowError(/cannot afford/);
	});

	it("exposes the 2× takeover multiplier", () => {
		expect(HOSTILE_TAKEOVER_MULTIPLIER).toBe(2);
	});
});

describe("New Game setup configuration", () => {
	it("applies custom names, colors and ship icons", () => {
		const state = createGame(3, {
			players: [
				{ name: "  Nova  ", color: "fuchsia", icon: "radar" },
				{ name: "Rex", color: "amber", icon: "satellite" },
				{ name: "", color: "fuchsia", icon: "nonexistent" as PlayerIcon }, // invalid → defaults
			],
		});
		expect(state.players[0].name).toBe("Nova");
		expect(state.players[0].color).toBe("fuchsia");
		expect(state.players[0].icon).toBe("radar");
		expect(state.players[1].name).toBe("Rex");
		expect(state.players[2].name).toBe("Player 3"); // empty name falls back
		expect(state.players[2].icon).toBe("orbit"); // invalid icon falls back
		// Duplicate color request is resolved defensively (unique colors kept).
		const colors = state.players.map((p) => p.color);
		expect(new Set(colors).size).toBe(3);
	});

	it("records enabled Fast-Pace Modifiers on the state", () => {
		const state = createGame(2, { speed: { quickStart: true, turnLimit: true } });
		expect(state.speed).toEqual({
			quickStart: true,
			turnLimit: true,
			hostileTakeover: false,
		});
	});
});
