import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame, payFuel, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, RollResult } from "$lib/engine/types";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	ChoreographyStore,
	DICE_TUMBLE_MS,
	EARTH_FLYBY_MS,
	HOP_MS,
	WARP_MS,
} from "./choreography.svelte";

vi.mock("$app/environment", () => ({ browser: true }));

function rngFor(...values: number[]): () => number {
	let index = 0;
	return () => {
		const value = values[Math.min(index, values.length - 1)] ?? 1;
		index += 1;
		return (value - 1) / 6;
	};
}

function stateAt(position: number, trapped = false): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("Missing test player");
	state.players[0] = {
		...player,
		position,
		inBlackHole: trapped,
		blackHoleTurns: 0,
	};
	return state;
}

function rollAt(position: number, ...dice: number[]): RollResult {
	return rollDiceAndMove(stateAt(position), rngFor(...dice));
}

function storeFor(state: GameState): ChoreographyStore {
	const store = new ChoreographyStore();
	store.sync(state);
	return store;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("window", { matchMedia: vi.fn(() => ({ matches: false })) });
});

afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("choreography remediation regressions", () => {
	it("resumes fuel movement without tumbling already-rolled dice", () => {
		const held = rollDiceAndMove(stateAt(14, true), rngFor(5, 6));
		const paid = payFuel(held.state);
		const store = storeFor(held.state);
		const startedAt = Date.now();
		store.play(paid, "settled");

		expect(store.tumbling).toBe(false);
		expect(store.phase).toBe("flight");
		vi.advanceTimersByTime(paid.path.length * HOP_MS + ARRIVAL_MS);
		expect(store.settled[0]).toBe(true);
		expect(store.positions[0]).toBe(25);
		expect(store.phase).toBe("idle");
		expect(Date.now() - startedAt).toBeLessThanOrEqual(3200);
	});

	it("opens the warp at entry and preserves the staged warp and exit beats", () => {
		const result = rollAt(5, 1, 1);
		const store = storeFor(result.state);
		store.play(result);
		vi.advanceTimersByTime(DICE_TUMBLE_MS + HOP_MS);

		expect(store.flightPosition).toBe(7);
		expect(store.special?.from).toBe(7);
		expect(store.flightKind).toBe("hop");
		vi.advanceTimersByTime(HOP_MS);
		expect(store.flightPosition).toBe(21);
		expect(store.flightKind).toBe("warp");
		expect(store.flightDuration).toBe(WARP_MS - HOP_MS - ARRIVAL_MS);
		expect(store.warpExit).toBe(false);
		vi.advanceTimersByTime(WARP_MS - HOP_MS - ARRIVAL_MS - 1);
		expect(store.warpExit).toBe(false);
		vi.advanceTimersByTime(1);
		expect(store.warpExit).toBe(true);
		vi.advanceTimersByTime(ARRIVAL_MS);
		expect(store.settled[0]).toBe(true);
		expect(store.positions[0]).toBe(21);
	});

	it("plays capture only at Space 14 and overlaps its arrival beat", () => {
		const result = rollAt(2, 6, 6);
		const store = storeFor(result.state);
		const startedAt = Date.now();
		store.play(result);
		vi.advanceTimersByTime(DICE_TUMBLE_MS + (result.path.length - 1) * HOP_MS);

		expect(store.flightPosition).toBe(14);
		expect(store.special?.kind).toBe("capture");
		expect(store.flightKind).toBe("capture");
		expect(store.flightDuration).toBe(CAPTURE_MS);
		vi.advanceTimersByTime(CAPTURE_MS - ARRIVAL_MS - 1);
		expect(store.arrivalPulse).toBeNull();
		vi.advanceTimersByTime(1);
		expect(store.arrivalPulse).toBe(0);
		vi.advanceTimersByTime(ARRIVAL_MS - 1);
		expect(store.settled[0]).toBe(false);
		vi.advanceTimersByTime(1);
		expect(store.settled[0]).toBe(true);
		expect(store.positions[0]).toBe(14);
		expect(store.flightPlayer).toBeNull();
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(Date.now() - startedAt).toBeLessThanOrEqual(3200);
	});

	it("expires Earth flyby effects for normal and warp paths", () => {
		const normal = rollAt(26, 2, 2);
		const normalStore = storeFor(normal.state);
		normalStore.play(normal);
		vi.advanceTimersByTime(DICE_TUMBLE_MS + HOP_MS);
		expect(normalStore.earthPulse).toBe(true);
		vi.advanceTimersByTime(EARTH_FLYBY_MS - 1);
		expect(normalStore.earthPulse).toBe(true);
		vi.advanceTimersByTime(1);
		expect(normalStore.earthPulse).toBe(false);

		const warp = rollAt(19, 1, 1);
		const warpStore = storeFor(warp.state);
		warpStore.play(warp);
		vi.advanceTimersByTime(DICE_TUMBLE_MS + HOP_MS);
		expect(warpStore.earthPulse).toBe(true);
		vi.advanceTimersByTime(EARTH_FLYBY_MS);
		expect(warpStore.earthPulse).toBe(false);
	});

	it("collapses reduced-motion Earth events without a lingering pulse", () => {
		vi.stubGlobal("window", { matchMedia: vi.fn(() => ({ matches: true })) });
		const result = rollAt(26, 2, 2);
		const store = storeFor(result.state);
		store.play(result);
		expect(store.settled[0]).toBe(true);
		expect(store.positions[0]).toBe(2);
		expect(store.earthPulse).toBe(false);
		expect(store.phase).toBe("idle");
	});

	it("settles a 12-hop wormhole turn within the 3.2s ceiling", () => {
		const result = rollAt(23, 6, 6);
		const store = storeFor(result.state);
		const startedAt = Date.now();
		store.play(result);
		vi.advanceTimersByTime(DICE_TUMBLE_MS + (result.path.length - 1) * HOP_MS);
		expect(store.flightPosition).toBe(7);
		expect(store.special?.kind).toBe("warp");
		vi.advanceTimersByTime(WARP_MS);
		expect(store.settled[0]).toBe(true);
		expect(store.positions[0]).toBe(21);
		expect(Date.now() - startedAt).toBeLessThanOrEqual(3200);
	});
});
