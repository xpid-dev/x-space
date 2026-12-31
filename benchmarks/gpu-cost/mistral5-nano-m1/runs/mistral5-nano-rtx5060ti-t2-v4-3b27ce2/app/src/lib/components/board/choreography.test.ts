import { describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, MovementReceipt } from "$lib/engine/types";
import {
	type ChoreographyFrame,
	ChoreographyQueue,
	getChoreographyTimeline,
	isCapturing,
	MOTION,
} from "./choreography";

function rolledAt(position: number, dice: readonly [number, number]): GameState {
	const initial = createGame(2);
	const player = initial.players[0];
	if (!player) throw new Error("Missing test player");
	const state: GameState = {
		...initial,
		players: initial.players.map((entry, index) =>
			index === 0 ? { ...entry, position } : { ...entry },
		),
	};
	return rollDiceAndMove(state, dice);
}

function receiptAt(position: number, dice: readonly [number, number]): MovementReceipt {
	const receipt = rolledAt(position, dice).receipt;
	if (!receipt) throw new Error("Missing movement receipt");
	return receipt;
}

describe("choreography timing budget", () => {
	it("fits a maximum normal roll within 3.2 seconds", () => {
		const timeline = getChoreographyTimeline(receiptAt(0, [6, 6]));
		expect(timeline.flightMs).toBe(12 * MOTION.hop);
		expect(timeline.totalMs).toBe(2_930);
		expect(timeline.totalMs).toBeLessThanOrEqual(MOTION.maxTurn);
	});

	it("overlaps a maximum warp without exceeding the ceiling", () => {
		const timeline = getChoreographyTimeline(receiptAt(23, [6, 6]));
		expect(timeline.special?.type).toBe("warp");
		expect(timeline.special?.transitionMs).toBe(450);
		expect(timeline.arrivalMs).toBe(timeline.flightMs + 270);
		expect(timeline.totalMs).toBe(MOTION.maxTurn);
	});

	it("overlaps a maximum Black Hole capture within the ceiling", () => {
		const timeline = getChoreographyTimeline(receiptAt(2, [6, 6]));
		expect(timeline.special?.type).toBe("black-hole");
		expect(timeline.special?.transitionMs).toBe(450);
		expect(timeline.totalMs).toBe(MOTION.maxTurn);
	});

	it("runs Earth telemetry concurrently with the final approach", () => {
		const timeline = getChoreographyTimeline(receiptAt(16, [6, 6]));
		expect(timeline.earth).toHaveLength(1);
		expect(timeline.totalMs).toBeLessThanOrEqual(MOTION.maxTurn);
		expect(timeline.totalMs).toBe(3_190);
	});
});

describe("choreography display positions", () => {
	it("holds the origin during dice, visits each hop, and emits an arrival beat", () => {
		vi.useFakeTimers();
		const rolled = rollDiceAndMove(createGame(2), [1, 2]);
		const receipt = rolled.receipt;
		if (!receipt) throw new Error("Missing movement receipt");
		const frames: ChoreographyFrame[] = [];
		let completed = false;
		const queue = new ChoreographyQueue(
			rolled.players,
			receipt,
			false,
			(frame) => frames.push(frame),
			() => {
				completed = true;
			},
		);
		try {
			queue.start();
			expect(frames.at(-1)?.positions[1]).toBe(0);
			expect(frames.at(-1)?.tumbling).toBe(true);

			vi.advanceTimersByTime(MOTION.dice + MOTION.settle);
			expect(frames.at(-1)?.positions[1]).toBe(1);
			vi.advanceTimersByTime(MOTION.hop);
			expect(frames.at(-1)?.positions[1]).toBe(2);
			vi.advanceTimersByTime(MOTION.hop);
			expect(frames.at(-1)?.positions[1]).toBe(3);

			vi.advanceTimersByTime(MOTION.hop);
			expect(frames.some((frame) => frame.arrival === 3)).toBe(true);
			vi.advanceTimersByTime(MOTION.arrival);
			expect(completed).toBe(true);
			expect(frames.at(-1)?.positions[1]).toBe(3);
		} finally {
			queue.cancel();
			vi.useRealTimers();
		}
	});

	it("stages Black Hole capture only after the display token reaches Space 14", () => {
		vi.useFakeTimers();
		const rolled = rolledAt(12, [1, 1]);
		const receipt = rolled.receipt;
		if (!receipt) throw new Error("Missing movement receipt");
		const timeline = getChoreographyTimeline(receipt);
		const special = timeline.special;
		if (!special) throw new Error("Missing capture timeline");
		const frames: ChoreographyFrame[] = [];
		const queue = new ChoreographyQueue(
			rolled.players,
			receipt,
			false,
			(frame) => frames.push(frame),
			() => undefined,
		);
		const lastFrame = (): ChoreographyFrame => {
			const frame = frames.at(-1);
			if (!frame) throw new Error("Missing choreography frame");
			return frame;
		};
		try {
			queue.start();
			expect(lastFrame().capturedPlayerIds).not.toContain(1);
			expect(isCapturing(lastFrame(), 1, 1, 12)).toBe(false);

			vi.advanceTimersByTime(MOTION.dice + MOTION.settle + special.startMs);
			const approaching = lastFrame();
			expect(approaching.positions[1]).toBe(13);
			expect(approaching.effect).toBe("black-hole");
			expect(approaching.capturedPlayerIds).not.toContain(1);
			expect(isCapturing(approaching, 1, 1, 13)).toBe(false);
			expect(isCapturing(approaching, 1, 1, 14)).toBe(false);

			const landingMs = timeline.flightMs - MOTION.hop;
			vi.advanceTimersByTime(landingMs - special.startMs);
			const landed = lastFrame();
			expect(landed.positions[1]).toBe(14);
			expect(landed.capturedPlayerIds).toContain(1);
			expect(isCapturing(landed, 1, 1, 14)).toBe(true);
			expect(isCapturing(landed, 1, 1, 13)).toBe(false);

			vi.advanceTimersByTime(MOTION.hop);
			expect(lastFrame().positions[1]).toBe(14);
			vi.advanceTimersByTime(timeline.arrivalMs - timeline.flightMs);
			expect(lastFrame().arrival).toBe(14);
			expect(lastFrame().effect).toBe("black-hole");
			expect(lastFrame().docked).toBe(true);

			queue.fastForward();
			const settled = lastFrame();
			expect(settled.capturedPlayerIds).toContain(1);
			expect(isCapturing(settled, 1, 1, 14)).toBe(false);
		} finally {
			queue.cancel();
			vi.useRealTimers();
		}
	});

	it("emits Earth telemetry at the crossing and arrival at the destination", () => {
		vi.useFakeTimers();
		const rolled = rolledAt(26, [2, 2]);
		const receipt = rolled.receipt;
		if (!receipt) throw new Error("Missing movement receipt");
		const timeline = getChoreographyTimeline(receipt);
		const earth = timeline.earth[0];
		if (!earth) throw new Error("Missing Earth timeline");
		const frames: ChoreographyFrame[] = [];
		const queue = new ChoreographyQueue(
			rolled.players,
			receipt,
			false,
			(frame) => frames.push(frame),
			() => undefined,
		);
		try {
			queue.start();
			vi.advanceTimersByTime(MOTION.dice + MOTION.settle + earth.startMs);
			expect(frames.at(-1)?.positions[1]).toBe(0);
			expect(frames.at(-1)?.earthAmount).toBe(200);
			vi.advanceTimersByTime(timeline.arrivalMs - earth.startMs);
			expect(frames.at(-1)?.arrival).toBe(2);
		} finally {
			queue.cancel();
			vi.useRealTimers();
		}
	});
});
