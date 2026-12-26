/**
 * Regression tests for the AI turn controller (Milestone 6 remediation).
 *
 * The controller is the only thing that drives AI Pilot turns in the shipped
 * app — a regression here silences the match in the real UI (roll loops,
 * no turn boundaries, the HUD never flipping) while the pure engine and
 * headless sim still pass. These tests drive the real controller (the same
 * singleton the +page effect starts) through a seeded all-AI match under
 * fake timers and assert the two things the live failure never produced:
 * a turn boundary (the HUD seat changes) and a completed match (a winner).
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { aiController } from "./ai-controller.svelte";
import { aiSpeedStore } from "./ai-speed.svelte";
import { gameStore } from "./game.svelte";

function startAllAiMatch(seed = 7) {
	gameStore.seed = seed;
	gameStore.startGame({
		playerCount: 2,
		names: ["AI Pilot 1", "AI Pilot 2"],
		colors: ["#22d3ee", "#a78bfa"],
		icons: ["Rocket", "Drone"],
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		seats: [
			{ kind: "ai", profile: "aggressive" },
			{ kind: "ai", profile: "aggressive" },
		],
	});
}

/** Pump fake timers until the match ends or the iteration ceiling is hit. */
async function pumpUntilWinner(maxIterations = 600) {
	const state0 = gameStore.state;
	let sawSeat1 = false;
	let lastPlayer = state0?.currentPlayerIndex ?? 0;
	for (let i = 0; i < maxIterations; i++) {
		await vi.advanceTimersByTimeAsync(1000);
		const state = gameStore.state;
		if (!state) break;
		if (state.winnerIndex !== null) return { winner: true, sawSeat1, lastPlayer };
		if (state.currentPlayerIndex !== lastPlayer) {
			lastPlayer = state.currentPlayerIndex;
			if (state.currentPlayerIndex === 1) sawSeat1 = true;
		}
	}
	return { winner: false, sawSeat1, lastPlayer };
}

describe("AI controller — live loop", () => {
	beforeEach(() => {
		aiController.stop();
		aiSpeedStore.setSpeed("fast");
		vi.useFakeTimers();
	});

	afterEach(() => {
		aiController.stop();
		gameStore.reset();
		aiSpeedStore.setSpeed("normal");
		vi.useRealTimers();
	});

	test("an all-AI match progresses and reaches a winner — never spins on rolls", async () => {
		startAllAiMatch(7);
		aiController.start();

		const { winner, sawSeat1 } = await pumpUntilWinner(600);

		// Turn boundary: the HUD seat changed (the AI handed off to seat 1).
		expect(sawSeat1).toBe(true);
		// The match completes — a winner is declared (not an endless roll loop).
		expect(winner).toBe(true);
	});

	test("the loop does nothing for a human seat", async () => {
		gameStore.seed = 7;
		gameStore.startGame({
			playerCount: 2,
			names: ["Player 1", "Player 2"],
			colors: ["#22d3ee", "#a78bfa"],
			icons: ["Rocket", "Drone"],
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			seats: [{ kind: "human" }, { kind: "human" }],
		});
		const before = gameStore.state;

		aiController.start();
		for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(1000);

		// No tick fired — the state is untouched and the match is not advanced.
		expect(gameStore.state).toBe(before);
		expect(gameStore.state?.currentPlayerIndex).toBe(0);
	});

	test("the loop stops once the active seat hands off to a human", async () => {
		gameStore.seed = 7;
		gameStore.startGame({
			playerCount: 2,
			names: ["AI Pilot 1", "Player 2"],
			colors: ["#22d3ee", "#a78bfa"],
			icons: ["Rocket", "Drone"],
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			seats: [{ kind: "ai", profile: "aggressive" }, { kind: "human" }],
		});

		aiController.start();

		// Pump until the AI hands off (active seat becomes the human).
		let handedOff = false;
		for (let i = 0; i < 200; i++) {
			await vi.advanceTimersByTimeAsync(1000);
			const state = gameStore.state;
			if (!state) break;
			if (state.currentPlayerIndex === 1 && state.winnerIndex === null) {
				handedOff = true;
				break;
			}
		}

		expect(handedOff).toBe(true);

		// The loop stops — the human seat is left exactly where the AI left it:
		// the same state object, same player, no further transitions.
		const after = gameStore.state;
		const log = gameStore.state?.log.length;
		for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(1000);
		expect(gameStore.state).toBe(after);
		expect(gameStore.state?.log.length).toBe(log);
	});
});
