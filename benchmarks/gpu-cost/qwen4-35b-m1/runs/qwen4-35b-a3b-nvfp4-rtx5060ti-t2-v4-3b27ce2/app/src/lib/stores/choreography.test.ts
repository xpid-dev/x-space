/**
 * Regression tests for QA-1 (beat-order staging): while the engine state is
 * already settled, the director must pin the mover on its pre-roll tile
 * through the dice tumble, and anchor the arrival hold on the landed tile —
 * never on the settled (possibly warped) pos — so the token cannot flash on
 * the destination and snap back when the flight beat begins.
 *
 * Fake timers advance the director's beats deterministically (no wall-clock
 * polling); pacing comes from the exported computeTurnTimings contract.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Rng } from "$lib/engine/types";
import {
	choreography,
	computeTurnTimings,
	playTurn,
	resetChoreography,
} from "./choreography.svelte";

/** Deterministic RNG yielding 1 on both dice (total 2). */
const ONES: Rng = () => 1 / 12;

describe("choreography beat staging (QA-1)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetChoreography();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("pins the mover on its pre-roll tile while the dice tumble", async () => {
		const previous = createGame(2);
		const next = rollDiceAndMove(previous, ONES); // 0 -> 2, path [1, 2]
		expect(next.players[0]?.pos).toBe(2);

		const timings = computeTurnTimings(
			next.events.find((e) => e.type === "moved")?.path.length ?? 0,
			false,
		);
		const done = playTurn(previous, next);
		// Beat 1 begins synchronously: the engine pos is already settled (2),
		// but the view must still draw the ship on its origin.
		expect(choreography.animating).toBe(true);
		expect(choreography.stage).toEqual({ player: 0, pos: 0 });
		expect(choreography.flight).toBeNull();

		await vi.advanceTimersByTimeAsync(timings.tumble + timings.settle);
		// Flight beat is running; the stage stays pinned at the origin until it
		// ends (the flight hop takes visual priority in Board.svelte).
		expect(choreography.flight).not.toBeNull();
		expect(choreography.stage).toEqual({ player: 0, pos: 0 });

		await vi.runAllTimersAsync();
		await done;
		expect(choreography.animating).toBe(false);
		expect(choreography.stage).toBeNull();
	});

	it("anchors the arrival hold on the landed corner, not the warp destination", async () => {
		const base = createGame(2);
		const previous: GameState = {
			...base,
			players: base.players.map((player) => (player.id === 0 ? { ...player, pos: 5 } : player)),
		};
		const next = rollDiceAndMove(previous, ONES); // 5 -> 7 (Wormhole Alpha) -> warp 21
		expect(next.players[0]?.pos).toBe(21);
		expect(next.events.some((event) => event.type === "wormhole-warp")).toBe(true);

		const timings = computeTurnTimings(2, true);
		const done = playTurn(previous, next);
		expect(choreography.stage).toEqual({ player: 0, pos: 5 });

		await vi.advanceTimersByTimeAsync(timings.tumble + timings.settle);
		expect(choreography.flight).not.toBeNull();
		// Hops + arrival hold complete: the stage must hold the landed corner.
		await vi.advanceTimersByTimeAsync(timings.hop * 2 + timings.arrival);
		expect(choreography.warp).not.toBeNull();
		// Mid-warp the settled pos is 21, but the stage keeps the landed corner
		// (7) so the token never flashes on the destination early.
		expect(choreography.stage).toEqual({ player: 0, pos: 7 });

		await vi.runAllTimersAsync();
		await done;
		expect(choreography.animating).toBe(false);
		expect(choreography.stage).toBeNull();
	});
});
