import { describe, expect, it } from "vitest";
import { at } from "$lib/engine/card-test-utils";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import { createMovementPlan } from "./motion";
import { createMovementTimeline } from "./motion-timeline";

describe("movement timeline", () => {
	it("schedules a Black Hole effect at the final tile arrival", () => {
		const previous = at(createGame(2), 2);
		const next = rollDiceAndMove(previous, [6, 6]);
		const plan = createMovementPlan({ previous, next, action: "roll" });
		if (!plan) throw new Error("Expected a movement plan");
		const timeline = createMovementTimeline(plan, true);
		expect(timeline.path).toBe("tile");
		expect(timeline.duration).toBe(1080);
		expect(timeline.effects).toHaveLength(1);
		expect(timeline.effects[0]?.event.type).toBe("black-hole");
		expect(timeline.effects[0]?.at).toBe(1020);
	});

	it("schedules wormhole at its source and Earth at the warp destination", () => {
		const previous = at(createGame(2), 19);
		const next = rollDiceAndMove(previous, [1, 1]);
		const plan = createMovementPlan({ previous, next, action: "roll" });
		if (!plan) throw new Error("Expected a movement plan");
		const timeline = createMovementTimeline(plan, true);
		expect(timeline.frames.map((frame) => frame.at)).toEqual([110, 160, 210]);
		expect(timeline.effects.map((effect) => [effect.event.type, effect.at])).toEqual([
			["wormhole", 160],
			["earth", 210],
		]);
	});

	it("uses the baseline endpoint when there are no tile frames", () => {
		const previous = at(createGame(2), 0);
		const next = rollDiceAndMove(previous, [1, 1]);
		const plan = createMovementPlan({ previous, next, action: "roll" });
		if (!plan) throw new Error("Expected a movement plan");
		const timeline = createMovementTimeline(plan, false);
		expect(timeline.path).toBe("baseline");
		expect(timeline.duration).toBe(420);
		expect(timeline.clearanceDuration).toBe(0);
		expect(timeline.frames).toEqual([]);
	});
});
