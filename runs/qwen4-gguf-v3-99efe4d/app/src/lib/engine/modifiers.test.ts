/**
 * Milestone 3 Fast-Pace Modifiers and the Escape Thrusters release paths:
 * Quick Start deals, round counting, the Turn Limit verdict, and every way a
 * trapped ship can burn (or keep) its keepable card. Pure engine tests.
 */
import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { hasEscapeThrusters } from "./cards";
import { netWorth } from "./economy";
import {
	createGame,
	DEFAULT_MODIFIERS,
	endTurn,
	payFuelAndRelease,
	rollDiceAndMove,
	START_CREDITS,
	TURN_LIMIT_ROUNDS,
} from "./game";
import type { DiceRoll, GameConfig, GameState, PlayerCount } from "./types";

const roll = (d1: number, d2: number): DiceRoll => [d1, d2];

function active(state: GameState) {
	return state.players[state.currentPlayerIndex];
}

/** Deterministic LCG so deal tests never flake. */
function seededRng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 0x100000000;
	};
}

function config(count: PlayerCount, quickStart: boolean, turnLimit: boolean): GameConfig {
	return {
		players: Array.from({ length: count }, (_, i) => ({
			name: `Pilot ${i + 1}`,
			color: "",
			icon: "",
		})),
		modifiers: { ...DEFAULT_MODIFIERS, quickStart, turnLimit },
	};
}

/** Traps the active player on the Black Hole with optional held cards. */
function trapped(count: PlayerCount, held: boolean): GameState {
	const state = createGame(count);
	return {
		...state,
		players: state.players.map((p) => ({
			...p,
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
			heldCards: held ? ["escapeThrusters"] : [],
		})),
	};
}

describe("createGame configuration", () => {
	it("carries custom names, colors, and icons onto the players", () => {
		const state = createGame({
			players: [
				{ name: "Zed", color: "oklch(0.5 0.2 30)", icon: "ghost" },
				{ name: "Ash", color: "oklch(0.6 0.1 200)", icon: "bot" },
			],
			modifiers: DEFAULT_MODIFIERS,
		});
		expect(state.players[0].name).toBe("Zed");
		expect(state.players[0].color).toBe("oklch(0.5 0.2 30)");
		expect(state.players[0].icon).toBe("ghost");
		expect(state.players[1].name).toBe("Ash");
		expect(state.players[1].heldCards).toEqual([]);
	});

	it("keeps the player-count shorthand with default pilots", () => {
		const state = createGame(3);
		expect(state.players).toHaveLength(3);
		expect(state.players[0].name).toBe("Nova");
		expect(state.modifiers).toEqual(DEFAULT_MODIFIERS);
		expect(state.round).toBe(0);
		expect(state.lastRoll).toBeNull();
	});

	it("rejects unsupported crew sizes", () => {
		expect(() => createGame(5 as PlayerCount)).toThrow();
		expect(() =>
			createGame({
				players: [{ name: "Solo", color: "", icon: "" }],
				modifiers: DEFAULT_MODIFIERS,
			}),
		).toThrow();
	});
});

describe("Quick Start modifier", () => {
	it("deals exactly 2 unowned planets per pilot, round-robin from a shuffled pool", () => {
		const state = createGame(config(4, true, false), seededRng(11));
		const owned = Object.entries(state.owners).map(([index, owner]) => ({
			index: Number(index),
			owner,
		}));
		expect(owned).toHaveLength(8);
		for (let i = 0; i < 4; i += 1) {
			const hand = owned.filter((entry) => entry.owner === i);
			expect(hand).toHaveLength(2);
			for (const entry of hand) {
				// Planets only — galaxies are never dealt.
				expect(BOARD[entry.index].kind).toBe("property");
			}
		}
		// No duplicates: every dealt space has exactly one owner.
		expect(new Set(owned.map((entry) => entry.index)).size).toBe(8);
		// Each pilot's log records their opening hand.
		const quickLogs = state.log.filter((entry) => entry.text.startsWith("Quick Start:"));
		expect(quickLogs).toHaveLength(4);
	});

	it("is deterministic under a seeded rng", () => {
		const a = createGame(config(3, true, false), seededRng(77));
		const b = createGame(config(3, true, false), seededRng(77));
		expect(a.owners).toEqual(b.owners);
	});

	it("deals nothing when the modifier is off", () => {
		const state = createGame(config(4, false, false), seededRng(3));
		expect(state.owners).toEqual({});
		expect(state.log).toHaveLength(0);
	});
});

describe("rounds and the Turn Limit modifier", () => {
	it("counts a round each time play wraps to seat 0", () => {
		let state = createGame(2);
		state = endTurn(state); // 0 → 1
		expect(state.round).toBe(0);
		state = endTurn(state); // 1 → 0
		expect(state.round).toBe(1);
		state = endTurn(state);
		state = endTurn(state);
		expect(state.round).toBe(2);
		expect(state.turnCount).toBe(4);
	});

	it("ends the match at round 20 with the highest net worth", () => {
		let state = createGame(config(2, false, true));
		// Give pilot 1 a lead before the clock runs out.
		state = {
			...state,
			players: state.players.map((p) => (p.id === 1 ? { ...p, credits: p.credits + 500 } : p)),
		};
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 2; i += 1) {
			state = endTurn(state);
		}
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(state.winner).toBe(1);
		expect(state.log.some((entry) => entry.text.includes("wins on net worth"))).toBe(true);
		// The finished match refuses further turns.
		expect(() => endTurn(state)).toThrow();
	});

	it("breaks net-worth ties toward the lowest seat", () => {
		let state = createGame(config(3, false, true));
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 3; i += 1) {
			state = endTurn(state);
		}
		expect(state.winner).toBe(0);
	});

	it("counts mortgaged holdings at half value in the verdict", () => {
		let state = createGame(config(2, false, true));
		// Pilot 1 owns The Moon (700₡) mortgaged → net worth contribution 350₡,
		// still ahead of pilot 0's empty ledger.
		state = {
			...state,
			owners: { 27: 1 },
			mortgaged: { 27: true },
		};
		expect(netWorth(state, 1)).toBe(START_CREDITS + 350);
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 2; i += 1) {
			state = endTurn(state);
		}
		expect(state.winner).toBe(1);
	});

	it("never ends the match when the modifier is off", () => {
		let state = createGame(config(2, false, false));
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 4; i += 1) {
			state = endTurn(state);
		}
		expect(state.winner).toBeNull();
		expect(state.round).toBe(TURN_LIMIT_ROUNDS * 2);
	});
});

describe("Escape Thrusters release paths", () => {
	it("burns for a free manual release (no fuel cost)", () => {
		const state = trapped(2, true);
		const freed = payFuelAndRelease(state);
		expect(active(freed).inBlackHole).toBe(false);
		expect(active(freed).credits).toBe(START_CREDITS);
		expect(active(freed).heldCards).toEqual([]);
		expect(hasEscapeThrusters(active(freed))).toBe(false);
		expect(freed.decks.subspaceTransmission.discardPile).toContain("escapeThrusters");
		expect(freed.log.some((entry) => entry.text.includes("Escape Thrusters"))).toBe(true);
	});

	it("burns for a free auto-pay on the third trapped turn", () => {
		const state = trapped(2, true);
		const held = {
			...state,
			players: state.players.map((p) => ({ ...p, blackHoleTurns: 2 })),
		};
		const freed = rollDiceAndMove(held, roll(1, 2)); // non-doubles → 3rd turn
		expect(active(freed).inBlackHole).toBe(false);
		expect(active(freed).position).toBe(14);
		expect(active(freed).credits).toBe(START_CREDITS);
		expect(active(freed).heldCards).toEqual([]);
		expect(freed.decks.subspaceTransmission.discardPile).toContain("escapeThrusters");
	});

	it("is kept when doubles blow the ship out anyway", () => {
		const state = trapped(2, true);
		const freed = rollDiceAndMove(state, roll(3, 3)); // doubles: 14 → 20
		expect(active(freed).inBlackHole).toBe(false);
		expect(active(freed).position).toBe(20);
		expect(active(freed).heldCards).toEqual(["escapeThrusters"]);
		expect(active(freed).credits).toBe(START_CREDITS);
	});

	it("still costs fuel when no card is held", () => {
		const state = trapped(2, false);
		const freed = payFuelAndRelease(state);
		expect(active(freed).inBlackHole).toBe(false);
		expect(active(freed).credits).toBe(START_CREDITS - 100);
	});
});
