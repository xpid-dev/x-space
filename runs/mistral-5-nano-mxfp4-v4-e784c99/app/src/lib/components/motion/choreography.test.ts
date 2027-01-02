import { afterEach, describe, expect, it, vi } from "vitest";
import { BOARD } from "$lib/engine/board";
import { CARD_CATALOG, resolveCard } from "$lib/engine/cards";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type {
	DiceValue,
	FlightResult,
	GameState,
	MovementEvent,
	MovementResult,
	SpaceIndex,
} from "$lib/engine/types";
import {
	type ChoreographyCallbacks,
	ChoreographyRunner,
	effectDuration,
	getMotionPlan,
	MOTION,
} from "./choreography";

function stateAt(position: SpaceIndex, credits = 1_500): GameState {
	const state = createGame(2);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, credits } : player,
		),
	};
}

function trappedState(turns = 0): GameState {
	const state = stateAt(14);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, inBlackHole: true, blackHoleTurns: turns } : player,
		),
	};
}

function recorder(startedAt = Date.now()) {
	const order: string[] = [];
	const events: MovementEvent[] = [];
	const effects: { kind: string; at: number; duration: number }[] = [];
	const segments: { kind: string; duration: number }[] = [];
	const times: { settled: number | null } = { settled: null };
	const callbacks: ChoreographyCallbacks = {
		onTumbleComplete: () => order.push("tumble"),
		onFlightStart: () => order.push("flight"),
		onSegment: (segment, _index, duration) => {
			order.push(`segment:${segment.from}>${segment.to}:${duration}`);
			segments.push({ kind: segment.kind, duration });
		},
		onEffect: (effect) => {
			order.push(`effect:${effect.kind}:${effect.space}`);
			effects.push({
				kind: effect.kind,
				at: Date.now() - startedAt,
				duration: effectDuration(effect.kind, 1, effect.durationMs),
			});
		},
		onEvent: (event) => {
			events.push(event);
			order.push(`event:${event.type}`);
		},
		onArrival: () => order.push("arrival"),
		onSettled: () => {
			order.push("settled");
			times.settled = Date.now() - startedAt;
		},
	};
	return { order, events, effects, segments, times, callbacks };
}

function cardFlight(position: SpaceIndex, cardId: string) {
	const state: GameState = {
		...stateAt(position),
		phase: "card",
		resolution: { kind: "card", playerId: 0, cardId, deck: "anomaly" },
	};
	const result = resolveCard(state);
	if (!result.flight) throw new Error("Expected card flight");
	return result.flight;
}

function segmentDuration(result: FlightResult): number {
	return result.segments.reduce(
		(total, segment) => total + (segment.kind === "step" ? MOTION.hop : 0),
		0,
	);
}

afterEach(() => {
	vi.useRealTimers();
});

describe("motion timing plan", () => {
	it("keeps an ordinary twelve-hop roll below the ceiling at 160 ms per tile", () => {
		const result = rollDiceAndMove(stateAt(0), [6, 6]);
		const plan = getMotionPlan(result);
		expect(plan.hopCount).toBe(12);
		expect(plan.hopMs).toBe(160);
		expect(plan.totalMs).toBe(2930);
		expect(plan.totalMs).toBeLessThanOrEqual(MOTION.ceiling);
	});

	it("keeps every legal dice path within the causal ceiling without shortening hops", () => {
		for (const { index } of BOARD) {
			for (let first = 1; first <= 6; first += 1) {
				for (let second = 1; second <= 6; second += 1) {
					const result = rollDiceAndMove(stateAt(index), [first, second] as [DiceValue, DiceValue]);
					const plan = getMotionPlan(result);
					expect(plan.hopMs).toBe(160);
					expect(plan.totalMs).toBeGreaterThanOrEqual(
						MOTION.diceTumble + MOTION.diceSettle + segmentDuration(result),
					);
					expect(plan.totalMs).toBeLessThanOrEqual(MOTION.ceiling);
					if (result.segments.some((segment) => segment.kind === "warp")) {
						expect(plan.specialDuration).toBe(MOTION.warp);
					}
				}
			}
		}
	});

	it("settles special paths within the ceiling while retaining full effect tails", () => {
		expect(getMotionPlan(rollDiceAndMove(stateAt(23), [6, 6])).totalMs).toBe(2930);
		expect(getMotionPlan(rollDiceAndMove(stateAt(2), [6, 6])).totalMs).toBe(2930);
		expect(getMotionPlan(cardFlight(0, "anomaly-gravity-surge"), false).totalMs).toBe(3150);
		expect(getMotionPlan(cardFlight(4, "anomaly-warp-beacon"), false).totalMs).toBe(2670);
		expect(getMotionPlan(cardFlight(0, "anomaly-gravity-surge"), false).hopCount).toBe(14);
		for (const [position, cardId] of [
			[13, "anomaly-hyperjump"],
			[7, "anomaly-warp-beacon"],
		] as const) {
			expect(getMotionPlan(cardFlight(position, cardId), false).hopCount).toBe(14);
		}
	});

	it("replays a short card flight with its reveal and dialog exit", () => {
		const result = rollDiceAndMove(stateAt(0), [1, 2]);
		const plan = getMotionPlan(result, false);
		expect(plan.hopCount).toBe(3);
		expect(plan.hopMs).toBe(160);
		expect(plan.flightMs).toBe(3 * MOTION.hop + MOTION.arrival);
		expect(plan.totalMs).toBe(1390);
	});

	it("keeps every card movement path readable and within the causal ceiling", () => {
		for (const card of CARD_CATALOG) {
			if (card.effect.type !== "move") continue;
			for (const { index: position } of BOARD) {
				const flight = cardFlight(position, card.id);
				const plan = getMotionPlan(flight, false);
				expect(plan.hopMs).toBe(160);
				expect(plan.sequenceMs).toBe(730);
				expect(plan.totalMs).toBeGreaterThanOrEqual(plan.sequenceMs + segmentDuration(flight));
				expect(plan.totalMs).toBeLessThanOrEqual(MOTION.ceiling);
				if (flight.segments.some((segment) => segment.kind === "warp")) {
					expect(plan.specialDuration).toBeGreaterThanOrEqual(750);
					expect(plan.specialDuration).toBeLessThanOrEqual(950);
				}
			}
		}
	});
});

describe("choreography runner", () => {
	it("publishes a zero-step warp causally and settles before its full visual tail", async () => {
		vi.useFakeTimers();
		const result = cardFlight(7, "anomaly-wormhole-detour");
		const { order, events, effects, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result, false);
		expect(events.map((event) => event.type)).toEqual(["wormhole-enter", "wormhole-warp"]);
		expect(order).toContain("effect:warp:7");
		expect(order).toContain("effect:warp-exit:21");
		expect(order).toContain("segment:7>21:0");
		expect(order.at(-1)).toBe("arrival");
		expect(effects.find((effect) => effect.kind === "warp")?.duration).toBe(MOTION.warp);
		expect(effects.find((effect) => effect.kind === "warp-exit")?.duration).toBe(MOTION.warpExit);
		const settlement = Math.max(MOTION.arrival, MOTION.dialogExit);
		await vi.advanceTimersByTimeAsync(settlement - 1);
		expect(times.settled).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(times.settled).toBe(settlement);
		runner.cancel();
	});

	it("holds the dice settle before starting the first ship hop", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(stateAt(0), [1, 2]);
		const { order, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle - 1);
		expect(order).toEqual(["tumble"]);
		await vi.advanceTimersByTimeAsync(1);
		expect(order).toEqual(["tumble", "flight", "segment:0>1:160"]);
		runner.cancel();
	});

	it("keeps warp events causal without waiting for decorative tails", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(stateAt(19), [1, 1]);
		const plan = getMotionPlan(result);
		const { order, events, effects, segments, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle + 2 * MOTION.hop);
		expect(order).toContain("segment:21>7:0");
		expect(events.map((event) => event.type)).toEqual([
			"wormhole-enter",
			"wormhole-warp",
			"earth-grant",
		]);
		expect(order.indexOf("effect:warp:21")).toBeLessThan(order.indexOf("segment:21>7:0"));
		expect(order.indexOf("event:wormhole-warp")).toBeLessThan(order.indexOf("effect:warp-exit:7"));
		expect(order.at(-1)).toBe("arrival");
		expect(effects.find((effect) => effect.kind === "earth")?.duration).toBe(MOTION.earth);
		expect(effects.find((effect) => effect.kind === "warp-exit")?.duration).toBe(MOTION.warpExit);
		expect(
			segments
				.filter((segment) => segment.kind === "step")
				.every((segment) => segment.duration === MOTION.hop),
		).toBe(true);
		await vi.advanceTimersByTimeAsync(MOTION.arrival - 1);
		expect(times.settled).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(times.settled).toBe(plan.totalMs);
		expect(times.settled).toBeLessThanOrEqual(MOTION.ceiling);
		runner.cancel();
	});

	it("replays the longest card flight with full hops and capture tail", async () => {
		vi.useFakeTimers();
		const result = cardFlight(0, "anomaly-gravity-surge");
		const plan = getMotionPlan(result, false);
		const { segments, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		await vi.advanceTimersByTimeAsync(plan.sequenceMs);
		runner.play(result, false);
		await vi.advanceTimersByTimeAsync(plan.totalMs);
		expect(plan.hopCount).toBe(14);
		expect(
			segments
				.filter((segment) => segment.kind === "step")
				.every((segment) => segment.duration === 160),
		).toBe(true);
		expect(times.settled).toBe(plan.totalMs);
		runner.cancel();
	});

	it("starts capture after landing without delaying causal settlement", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(stateAt(2), [6, 6]);
		const plan = getMotionPlan(result);
		const { order, effects, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle + 12 * MOTION.hop);
		expect(order.indexOf("event:black-hole-capture")).toBeLessThan(
			order.indexOf("effect:capture:14"),
		);
		expect(effects.find((effect) => effect.kind === "capture")?.duration).toBe(MOTION.capture);
		await vi.advanceTimersByTimeAsync(MOTION.arrival - 1);
		expect(times.settled).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(times.settled).toBe(plan.totalMs);
		expect(times.settled).toBeLessThanOrEqual(MOTION.ceiling);
		runner.cancel();
	});

	it("starts Earth only after its grant and retains the full badge", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(stateAt(9), [6, 6]);
		const plan = getMotionPlan(result);
		const { order, effects, segments, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(plan.totalMs);
		expect(order.indexOf("event:earth-grant")).toBeLessThan(order.indexOf("effect:earth:0"));
		expect(effects.find((effect) => effect.kind === "earth")?.duration).toBe(MOTION.earth);
		expect(
			segments
				.filter((segment) => segment.kind === "step")
				.every((segment) => segment.duration === MOTION.hop),
		).toBe(true);
		expect(effects.find((effect) => effect.kind === "warp")?.duration).toBe(MOTION.warp);
		expect(times.settled).toBe(plan.totalMs);
		runner.cancel();
	});

	it("emits zero-segment trapped events after the dice settle", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(trappedState(), [1, 2]);
		const { order, events, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle);
		expect(events.map((event) => event.type)).toEqual(["black-hole-trapped"]);
		expect(order).toEqual(["tumble", "flight", "event:black-hole-trapped", "arrival"]);
		await vi.advanceTimersByTimeAsync(MOTION.arrival);
		expect(order.at(-1)).toBe("settled");
		runner.cancel();
	});

	it("settles ordinary arrival while the Earth badge remains independent", async () => {
		vi.useFakeTimers();
		const result = rollDiceAndMove(stateAt(26), [1, 1]);
		const plan = getMotionPlan(result);
		const { order, events, effects, times, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle + 2 * MOTION.hop);
		expect(events.map((event) => event.type)).toEqual(["earth-grant"]);
		expect(order.at(-1)).toBe("arrival");
		expect(order.indexOf("event:earth-grant")).toBeLessThan(order.indexOf("effect:earth:0"));
		expect(effects.find((effect) => effect.kind === "earth")?.duration).toBe(MOTION.earth);
		await vi.advanceTimersByTimeAsync(MOTION.arrival - 1);
		expect(times.settled).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(times.settled).toBe(plan.totalMs);
		runner.cancel();
	});

	it("does not emit more events after cancellation", async () => {
		vi.useFakeTimers();
		const result: MovementResult = rollDiceAndMove(stateAt(19), [1, 1]);
		const { events, callbacks } = recorder();
		const runner = new ChoreographyRunner(callbacks);
		runner.play(result);
		await vi.advanceTimersByTimeAsync(MOTION.diceTumble + MOTION.diceSettle);
		runner.cancel();
		const count = events.length;
		await vi.advanceTimersByTimeAsync(5_000);
		expect(events).toHaveLength(count);
	});
});
