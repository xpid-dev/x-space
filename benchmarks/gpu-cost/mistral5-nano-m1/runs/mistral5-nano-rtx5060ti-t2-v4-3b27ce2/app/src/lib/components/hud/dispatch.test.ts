import { describe, expect, it, vi } from "vitest";
import {
	type ChoreographyFrame,
	ChoreographyQueue,
	getChoreographyTimeline,
	MOTION,
} from "$lib/components/board/choreography";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { dispatchMessages } from "./dispatch";

describe("mission dispatch choreography", () => {
	it("withholds final docking until the display token arrives", () => {
		vi.useFakeTimers();
		const initial = createGame(2);
		const state: GameState = {
			...initial,
			players: initial.players.map((player, index) =>
				index === 0 ? { ...player, position: 26 } : player,
			),
		};
		const rolled = rollDiceAndMove(state, [2, 2]);
		const receipt = rolled.receipt;
		if (!receipt) throw new Error("Missing movement receipt");
		const timeline = getChoreographyTimeline(receipt);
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
			vi.advanceTimersByTime(46);
			const duringDice = lastFrame();
			expect(duringDice.positions[1]).toBe(26);
			expect(dispatchMessages(receipt, duringDice)).toEqual([
				"Flight in progress · awaiting sector telemetry",
			]);

			vi.advanceTimersByTime(MOTION.dice + MOTION.settle + timeline.arrivalMs - 46);
			const arrived = lastFrame();
			expect(arrived.positions[1]).toBe(2);
			expect(arrived.docked).toBe(true);
			expect(dispatchMessages(receipt, arrived).at(-1)).toBe("Docked at Venus · Sector 02");
		} finally {
			queue.cancel();
			vi.useRealTimers();
		}
	});
});
