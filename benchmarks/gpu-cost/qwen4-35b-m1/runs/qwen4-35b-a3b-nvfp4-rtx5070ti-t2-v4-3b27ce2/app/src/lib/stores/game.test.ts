import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gameStore } from "./game.svelte";

/**
 * Store-level regression coverage for REV-1: the view-layer choreography
 * must animate toward the *already-settled* engine state. The two "freed
 * from the Black Hole" outcomes are distinct engine results:
 * - doubles escape → the token flies `total` hops from Sector 14;
 * - third-trapped-turn auto burn → fuel is consumed and the token stays
 *   parked at Sector 14 (zero hops). The old planner conflated them and
 *   flew a phantom flight ending the token on a wrong sector.
 *
 * Dice are scripted through Math.random (the store captures it in
 * startGame). Beats run on fake timers: the window stub is built per-test
 * from globalThis *after* vi.useFakeTimers(), so it delegates to the faked
 * clock rather than wall-clock timers.
 */

/** Die value → the rng draw that produces it (floor(r*6)+1). */
function draw(value: number): number {
	return (value - 0.5) / 6;
}

/** Stationary beats: dice 720ms + settle 200ms = 920ms before arrival. */
const STATIONARY_FLIGHT_START_MS = 920;

let queue: number[] = [];

function scriptRolls(rolls: readonly (readonly [number, number])[]): void {
	queue = rolls.flatMap(([d1, d2]) => [draw(d1), draw(d2)]);
}

function advanceAll(): void {
	vi.advanceTimersByTime(10_000);
}

/** Play one roll for the active commander and let every beat settle. */
function settledRoll(): void {
	gameStore.roll();
	advanceAll();
	expect(gameStore.phase).toBe("idle");
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("window", {
		setTimeout: globalThis.setTimeout,
		clearTimeout: globalThis.clearTimeout,
		matchMedia: () => ({ matches: false }),
	});
	gameStore.newGame();
	queue = [];
	vi.spyOn(Math, "random").mockImplementation(() => queue.shift() ?? 0.5);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("Black Hole escape choreography (REV-1 regression)", () => {
	it("keeps the token parked at Sector 14 on the third-trapped-turn auto burn", () => {
		scriptRolls([
			[2, 4], // P0 → Sector 6
			[1, 2], // P1 turn
			[3, 5], // P0 → Sector 14, captured
			[2, 3], // P1 turn
			[1, 3], // P0 trapped turn 1 (hold)
			[3, 2], // P1 turn
			[2, 4], // P0 trapped turn 2 (hold)
			[1, 2], // P1 turn
			[5, 2], // P0 trapped turn 3, non-doubles → auto fuel burn
		]);
		gameStore.startGame(2);

		settledRoll(); // P0 → 6
		expect(gameStore.display[0]).toBe(6);
		gameStore.endTurnAction();

		settledRoll(); // P1
		gameStore.endTurnAction();

		settledRoll(); // P0 captured
		expect(gameStore.display[0]).toBe(14);
		expect(gameStore.game?.players[0]?.inBlackHole).toBe(true);
		gameStore.endTurnAction();

		settledRoll(); // P1
		gameStore.endTurnAction();

		// Trapped turn 1: stationary hold — no fuel FX (nothing is consumed).
		gameStore.roll();
		vi.advanceTimersByTime(STATIONARY_FLIGHT_START_MS + 10);
		expect(gameStore.phase).toBe("arrival");
		expect(gameStore.fx).toBeNull();
		advanceAll();
		expect(gameStore.display[0]).toBe(14);
		gameStore.endTurnAction();

		settledRoll(); // P1
		gameStore.endTurnAction();

		// Trapped turn 2: stationary hold again.
		settledRoll();
		expect(gameStore.display[0]).toBe(14);
		gameStore.endTurnAction();

		settledRoll(); // P1
		gameStore.endTurnAction();

		// Trapped turn 3: fuel burns, ship is freed in place — display must
		// stay at Sector 14 (the old plan flew 7 phantom hops to Sector 21).
		gameStore.roll();
		vi.advanceTimersByTime(STATIONARY_FLIGHT_START_MS + 10);
		expect(gameStore.phase).toBe("arrival");
		expect(gameStore.fx?.kind).toBe("fuel");
		expect(gameStore.fx?.tile).toBe(14);
		advanceAll();

		expect(gameStore.phase).toBe("idle");
		expect(gameStore.display[0]).toBe(14);
		expect(gameStore.game?.players[0]?.position).toBe(14);
		expect(gameStore.game?.players[0]?.inBlackHole).toBe(false);
		expect(gameStore.game?.players[0]?.credits).toBe(1450);
		// pushLog prepends: the escape turn's two lines sit at the head.
		expect(gameStore.log[0]).toContain("Hull holds Sector 14");
		expect(gameStore.log[1]).toContain("auto-burned");
		expect(gameStore.log[1]).toContain("−50 CR");
	});

	it("flies the doubles-escape roll from Sector 14 under normal rules", () => {
		scriptRolls([
			[2, 4], // P0 → Sector 6
			[1, 2], // P1 turn
			[3, 5], // P0 → Sector 14, captured
			[2, 3], // P1 turn
			[1, 3], // P0 trapped turn 1 (hold)
			[3, 2], // P1 turn
			[2, 4], // P0 trapped turn 2 (hold)
			[1, 2], // P1 turn
			[3, 3], // P0 trapped turn 3, doubles → freed, flies 6 hops
		]);
		gameStore.startGame(2);

		settledRoll(); // P0 → 6
		gameStore.endTurnAction();
		settledRoll(); // P1
		gameStore.endTurnAction();
		settledRoll(); // P0 captured
		gameStore.endTurnAction();
		settledRoll(); // P1
		gameStore.endTurnAction();
		settledRoll(); // P0 hold 1
		gameStore.endTurnAction();
		settledRoll(); // P1
		gameStore.endTurnAction();
		settledRoll(); // P0 hold 2
		gameStore.endTurnAction();
		settledRoll(); // P1
		gameStore.endTurnAction();

		settledRoll(); // P0 doubles escape: 14 + 6 = 20
		expect(gameStore.display[0]).toBe(20);
		expect(gameStore.game?.players[0]?.position).toBe(20);
		expect(gameStore.log.join("\n")).toContain("Doubles!");
	});
});
