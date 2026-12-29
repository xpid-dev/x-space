import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Player } from "$lib/engine/types";
import {
	analyzeRoll,
	effectDurationMs,
	newlyTrappedPlayerId,
	planMovement,
	trappedPlayerIds,
} from "./effects";

function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

function atPosition(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
		),
	};
}

function withDeckTop(
	state: GameState,
	deck: "cosmic-anomaly" | "subspace",
	cardId: string,
): GameState {
	return { ...state, decks: { ...state.decks, [deck]: { drawPile: [cardId], discardPile: [] } } };
}

describe("analyzeRoll", () => {
	it("steps the dice path on a plain roll", () => {
		const prev = createGame(2, { rng: () => 0.5 });
		const next = rollDiceAndMove(prev, diceRng([2, 1]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.diceVisits.map((v) => v.position)).toEqual([1, 2, 3]);
		expect(analysis.warped).toBe(false);
		expect(analysis.earthPayout).toBe(false);
		expect(planMovement(prev, next)).toMatchObject({ kind: "step", to: 3 });
	});
	it("warps 7 -> 21 with no payout", () => {
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 5);
		const next = rollDiceAndMove(prev, diceRng([1, 1]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.diceVisits.at(-1)).toEqual({ position: 21, warpFrom: 7 });
		expect(analysis.warped).toBe(true);
		expect(analysis.earthPayout).toBe(false);
	});
	it("warps 21 -> 7 and pays Earth", () => {
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 12);
		const next = rollDiceAndMove(prev, diceRng([6, 3]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.diceVisits.at(-1)).toEqual({ position: 7, warpFrom: 21 });
		expect(analysis.earthPayout).toBe(true);
		expect(next.players[0]?.credits).toBe(1700);
	});
	it("pays Earth on wrap-around without a warp", () => {
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 26);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.diceVisits.map((v) => v.position)).toEqual([27, 0, 1, 2]);
		expect(analysis.warped).toBe(false);
		expect(analysis.earthPayout).toBe(true);
	});
	it("recomputes a move-to card warp from the dice-settled position", () => {
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:wormhole-drift",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.cardVisits).toEqual([{ position: 21, warpFrom: 7 }]);
		expect(analysis.warped).toBe(true);
	});
	it("never warps or pays on a move-back card", () => {
		const prev = withDeckTop(
			createGame(2, { rng: () => 0.5 }),
			"cosmic-anomaly",
			"cosmic-anomaly:backtrack",
		);
		const next = rollDiceAndMove(prev, diceRng([2, 2]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.cardVisits.map((v) => v.position)).toEqual([3, 2, 1, 0, 27, 26, 25, 24]);
		expect(analysis.warped).toBe(false);
		expect(analysis.earthPayout).toBe(false);
	});
	it("pays Earth when a move-forward card wraps past 0", () => {
		// Subspace (25): roll 1+1 lands 25, Quantum Leap +5 wraps to 2.
		const prev = withDeckTop(
			atPosition(createGame(2, { rng: () => 0.5 }), 23),
			"subspace",
			"subspace:quantum-leap",
		);
		const next = rollDiceAndMove(prev, diceRng([1, 1]), () => 0.5);
		const analysis = analyzeRoll(prev, next);
		expect(analysis.cardVisits.map((v) => v.position)).toEqual([26, 27, 0, 1, 2]);
		expect(analysis.earthPayout).toBe(true);
	});
	it("reports a trapped stay as a roll with no visits (direct plan)", () => {
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 14, { inBlackHole: true });
		const next = rollDiceAndMove(prev, diceRng([1, 2]), () => 0.5);
		expect(analyzeRoll(prev, next).diceVisits).toEqual([]);
		expect(planMovement(prev, next)).toEqual({ kind: "direct", to: 14 });
		expect(newlyTrappedPlayerId(prev, next)).toBeNull();
	});
	it("returns no roll for non-roll commits and initial paint", () => {
		const state = createGame(2, { rng: () => 0.5 });
		expect(analyzeRoll(null, state).isRoll).toBe(false);
		expect(planMovement(null, state)).toEqual({ kind: "direct", to: 0 });
		expect(analyzeRoll(state, state).isRoll).toBe(false);
	});
	it("effectDurationMs is finite and covers the longest animation", () => {
		expect(effectDurationMs(false, false)).toBe(0);
		expect(effectDurationMs(true, false)).toBe(900);
		expect(effectDurationMs(false, true)).toBe(1600);
		expect(effectDurationMs(true, true)).toBe(1600);
	});
	it("tracks persistent trap state", () => {
		const prev = atPosition(createGame(2, { rng: () => 0.5 }), 12);
		const next = rollDiceAndMove(prev, diceRng([1, 1]), () => 0.5);
		expect(next.players[0]?.position).toBe(14);
		expect(trappedPlayerIds(next)).toEqual([0]);
		expect(newlyTrappedPlayerId(prev, next)).toBe(0);
	});
});
