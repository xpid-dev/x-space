import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Rng, RollResult } from "$lib/engine/types";
import { Choreography, type ChoreographyCallbacks } from "./choreography";

function rngFor(...values: number[]): Rng {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) throw new Error("Dice RNG queue exhausted.");
		return value;
	};
}

function resultAt(position: number, first: number, second: number, trapped = false): RollResult {
	const initial = createGame(2);
	const state: GameState = {
		...initial,
		players: initial.players.map((player, index) =>
			index === 0
				? { ...player, position, inBlackHole: trapped, blackHoleTurns: trapped ? 0 : 0 }
				: player,
		),
		turn: { phase: "awaiting-roll" },
	};
	return rollDiceAndMove(state, rngFor((first - 1) / 6, (second - 1) / 6));
}

function record(result: RollResult, reducedMotion = false) {
	const events: string[] = [];
	const callbacks: ChoreographyCallbacks = {
		onHop: ({ from, to }) => events.push(`hop:${from}>${to}`),
		onFlightEnd: () => events.push("flight-end"),
		onStep: (playerId, position) => events.push(`step:${playerId}:${position}`),
		onFx: (fx) =>
			events.push(`fx:${fx?.kind ?? "none"}${fx?.kind === "warp" ? `:${fx.from}>${fx.to}` : ""}`),
		onEarthFx: (active) => events.push(`earth:${active}`),
		onDiceLocked: () => events.push("dice-lock"),
		onSettled: () => events.push("settled"),
	};
	const choreography = new Choreography();
	const promise = choreography.play(result, callbacks, reducedMotion);
	return { events, choreography, promise };
}

function expectSettledAfterFx(events: readonly string[]): void {
	expect(events.at(-1)).toBe("settled");
	expect(events.lastIndexOf("fx:none")).toBeLessThan(events.length - 1);
}

afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
});

describe("choreography regression contracts", () => {
	it("locks both dice before starting every readable hop", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(0, 1, 2));
		vi.advanceTimersByTime(829);
		expect(events).not.toContain("dice-lock");
		expect(events.some((event) => event.startsWith("hop:"))).toBe(false);
		vi.advanceTimersByTime(1);
		expect(events).toContain("dice-lock");
		expect(events).toContain("hop:0>1");
		vi.advanceTimersByTime(160);
		expect(events).toContain("hop:1>2");
		vi.advanceTimersByTime(160);
		expect(events).toContain("hop:2>3");
		vi.advanceTimersByTime(339);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
	});

	it("settles warp only after the destination and arrival hold", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(5, 1, 1));
		vi.advanceTimersByTime(1149);
		expect(events).toContain("hop:6>7");
		expect(events).not.toContain("fx:warp:7>21");
		vi.advanceTimersByTime(1);
		expect(events).toContain("fx:warp:7>21");
		vi.advanceTimersByTime(749);
		expect(events).not.toContain("step:0:21");
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expect(events).toContain("step:0:21");
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(179);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
	});

	it("settles capture only after its arrival hold", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(12, 1, 1));
		vi.advanceTimersByTime(1150);
		expect(events).toContain("step:0:14");
		expect(events).toContain("fx:black-hole");
		vi.advanceTimersByTime(699);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(179);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
	});

	it("keeps Earth badges inside the same bounded settlement", () => {
		vi.useFakeTimers();
		const warp = record(resultAt(19, 1, 1));
		vi.advanceTimersByTime(1525);
		expect(warp.events).toContain("earth:true");
		vi.advanceTimersByTime(375);
		expect(warp.events).toContain("step:0:21");
		vi.advanceTimersByTime(180);
		expect(warp.events).not.toContain("settled");
		vi.advanceTimersByTime(95);
		expectSettledAfterFx(warp.events);
		expect(warp.events.filter((event) => event === "earth:false")).toHaveLength(2);
		expect(warp.events.lastIndexOf("earth:false")).toBeLessThan(warp.events.length - 1);
		warp.choreography.cancel();
		vi.clearAllTimers();

		const ordinary = record(resultAt(22, 3, 3));
		vi.advanceTimersByTime(1790);
		expect(ordinary.events).toContain("earth:true");
		vi.advanceTimersByTime(180);
		expect(ordinary.events).not.toContain("settled");
		vi.advanceTimersByTime(470);
		expectSettledAfterFx(ordinary.events);
		expect(ordinary.events.filter((event) => event === "earth:false")).toHaveLength(2);
		expect(ordinary.events.lastIndexOf("earth:false")).toBeLessThan(ordinary.events.length - 1);
	});

	it("caps a maximum-length Earth flyby without cutting its badge short", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(16, 6, 6));
		vi.advanceTimersByTime(2499);
		expect(events).not.toContain("earth:true");
		vi.advanceTimersByTime(1);
		expect(events).toContain("earth:true");
		vi.advanceTimersByTime(250);
		expect(events).toContain("step:0:0");
		vi.advanceTimersByTime(399);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
		expect(events.filter((event) => event === "earth:false")).toHaveLength(2);
		expect(events.lastIndexOf("earth:false")).toBeLessThan(events.length - 1);
		const eventCount = events.length;
		vi.advanceTimersByTime(5000);
		expect(events).toHaveLength(eventCount);
	});

	it("caps a maximum-length warp after its destination and arrival", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(23, 6, 6));
		vi.advanceTimersByTime(2219);
		expect(events).not.toContain("fx:warp:7>21");
		vi.advanceTimersByTime(1);
		expect(events).toContain("fx:warp:7>21");
		vi.advanceTimersByTime(530);
		expect(events).toContain("step:0:7");
		expect(events).not.toContain("step:0:21");
		vi.advanceTimersByTime(220);
		expect(events).toContain("step:0:21");
		vi.advanceTimersByTime(179);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
	});

	it("caps a maximum-length capture after its arrival", () => {
		vi.useFakeTimers();
		const { events } = record(resultAt(2, 6, 6));
		vi.advanceTimersByTime(2269);
		expect(events).not.toContain("fx:black-hole");
		vi.advanceTimersByTime(1);
		expect(events).toContain("fx:black-hole");
		vi.advanceTimersByTime(480);
		expect(events).toContain("step:0:14");
		vi.advanceTimersByTime(220);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(179);
		expect(events).not.toContain("settled");
		vi.advanceTimersByTime(1);
		expectSettledAfterFx(events);
	});

	it("settles instantly in reduced motion and cancels pending callbacks", async () => {
		vi.useFakeTimers();
		const instant = record(resultAt(0, 1, 2), true);
		expect(instant.events).toContain("dice-lock");
		expect(instant.events).toContain("step:0:3");
		expect(instant.events).toContain("settled");
		expect(instant.events.some((event) => event.startsWith("hop:"))).toBe(false);
		await instant.promise;

		const running = record(resultAt(0, 1, 2));
		vi.advanceTimersByTime(1000);
		running.choreography.cancel();
		const settledEventCount = running.events.length;
		vi.advanceTimersByTime(5000);
		expect(running.events).toHaveLength(settledEventCount);
		expect(running.events).toContain("fx:none");
		expect(running.events).toContain("earth:false");
	});
});
