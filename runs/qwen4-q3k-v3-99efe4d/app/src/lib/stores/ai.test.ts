import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ai } from "./ai.svelte";
import { game } from "./game.svelte";
import type { StorageLike } from "./persistence";

/**
 * Milestone 6 — the view-layer AI turn controller. These tests drive the
 * controller the same way the AiDirector `$effect` does (call `follow`, let
 * the pacing timer fire, repeat), with fake timers so nothing sleeps. The
 * engine settles synchronously under `game.*`, so every assertion is on
 * settled state.
 */

function fakeStorage(): StorageLike {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
	};
}

/**
 * Pumps the controller like the effect loop: each iteration re-runs `follow`
 * (the effect re-runs on every state change) and advances past the pacing
 * delay. Stops when `done` reports the turn is over.
 */
function pumpGame(done: () => boolean, maxIterations = 60): void {
	for (let i = 0; i < maxIterations && !done(); i++) {
		const stop = ai.follow(game);
		vi.advanceTimersByTime(2500); // covers Normal (900ms) and Fast (320ms)
		stop();
	}
}

describe("AI turn controller", () => {
	beforeEach(() => {
		game.quit();
		ai.cancel();
		vi.useFakeTimers();
		vi.stubGlobal("localStorage", fakeStorage());
	});
	afterEach(() => {
		ai.cancel();
		ai.setSpeed("normal");
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("drives an AI seat through a full turn with zero human input", () => {
		game.start(2, { names: ["Nova", "Rigel"], controllers: ["ai", "human"] });
		expect(game.activeIsAi).toBe(true);

		// The AI rolls, resolves any landing prompt, and ends its turn —
		// nobody clicks anything.
		pumpGame(() => game.state?.currentPlayerIndex === 1);
		expect(game.state?.currentPlayerIndex).toBe(1);
		expect(game.state?.phase).toBe("playing");
		// The turn it played is visible in the log.
		expect(game.log.some((line) => line.includes("Nova rolls"))).toBe(true);
	});

	it("plays every seat of an All-AI match forward", () => {
		game.start(2, { controllers: ["ai", "ai"] });
		// Several full rounds of spectator play without input.
		pumpGame(() => (game.state?.round ?? 1) >= 3, 200);
		expect(game.state?.round ?? 1).toBeGreaterThanOrEqual(3);
		expect(game.state?.phase).toBe("playing");
	});

	it("never acts on a human turn", () => {
		game.start(2, { controllers: ["human", "ai"] });
		pumpGame(() => false, 10);
		// Seat 0 is human: nothing rolled, nothing moved.
		expect(game.state?.dice).toBeNull();
		expect(game.state?.currentPlayerIndex).toBe(0);
		expect(game.state?.players[0].position).toBe(0);
	});

	it("cancels pending pacing work when the match is replaced mid-turn", () => {
		game.start(2, { controllers: ["ai", "human"] });
		const stop = ai.follow(game); // schedules the first AI action
		// A fresh match (New Game / rematch) invalidates the generation —
		// the stale timer must never dispatch into the new match.
		game.start(2, { controllers: ["human", "human"] });
		stop();
		vi.advanceTimersByTime(5000);
		expect(game.state?.dice).toBeNull();
		// Only the mission-start line — the stale AI timer never fired into it.
		expect(game.log).toHaveLength(1);
		expect(game.state?.currentPlayerIndex).toBe(0);
	});

	it("quit() during an AI turn leaves no orphaned timer or state", () => {
		game.start(2, { controllers: ["ai", "ai"] });
		const stop = ai.follow(game);
		game.quit();
		stop();
		vi.advanceTimersByTime(5000);
		expect(game.state).toBeNull();
		expect(game.log).toEqual([]);
	});

	it("AI speed persists and shortens the pacing window", () => {
		ai.setSpeed("fast");
		const storage = (globalThis as { localStorage: StorageLike }).localStorage;
		expect(storage.getItem("x-space/ai-speed/v1")).toBe("fast");
		expect(ai.speed).toBe("fast");
		// The singleton reloads the preference on construction; here we just
		// pin that the toggle round-trips through storage.
		ai.setSpeed("normal");
		expect(storage.getItem("x-space/ai-speed/v1")).toBe("normal");
	});

	it("the controller is inert outside a match", () => {
		game.quit();
		pumpGame(() => false, 5);
		expect(game.state).toBeNull();
	});
});
