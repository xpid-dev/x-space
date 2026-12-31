import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { Dice, GameState, MovementReceipt } from "$lib/engine/types";
import {
	CAPTURE_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	EARTH_MS,
	MAX_TURN_MS,
	planChoreography,
	STEP_MS,
	WARP_EXIT_MS,
	WARP_MS,
} from "./choreography";

function receiptAt(position: number, dice: Dice): MovementReceipt {
	const base = createGame(2);
	const players = base.players.map((player, index) =>
		index === 0 ? { ...player, position } : player,
	);
	const state: GameState = { ...base, players };
	const receipt = rollDiceAndMove(state, dice).lastMovement;
	if (!receipt) throw new Error("Expected a movement receipt.");
	return receipt;
}

function event(plan: ReturnType<typeof planChoreography>, kind: string) {
	const match = plan.events.find((candidate) => candidate.kind === kind);
	if (!match) throw new Error(`Missing ${kind} event.`);
	return match;
}

describe("event-relative choreography", () => {
	it("starts capture when the ship enters sector 14, not at dice completion", () => {
		const plan = planChoreography(receiptAt(12, [1, 1]), true);
		const capture = event(plan, "capture");
		expect(capture.at).toBe(DICE_TUMBLE_MS + DICE_SETTLE_MS + STEP_MS);
		expect(capture.duration).toBe(CAPTURE_MS);
		expect(capture.position).toBe(14);
	});

	it("starts Earth at the actual crossing hop", () => {
		const plan = planChoreography(receiptAt(26, [6, 6]), true);
		const earth = event(plan, "earth");
		expect(earth.at).toBe(DICE_TUMBLE_MS + DICE_SETTLE_MS + STEP_MS);
		expect(earth.duration).toBe(EARTH_MS);
		expect(earth.position).toBe(0);
	});

	it("flies into the portal, then exits only after the final warp position", () => {
		const receipt = receiptAt(5, [1, 1]);
		const plan = planChoreography(receipt, true);
		const warp = event(plan, "warp");
		const normalSteps = plan.events.filter((candidate) => candidate.kind === "step");
		const entry = normalSteps[normalSteps.length - 1];
		const warpSteps = plan.events.filter((candidate) => candidate.kind === "warp-step");
		const finalWarpStep = warpSteps[warpSteps.length - 1];
		if (!entry || !finalWarpStep) throw new Error("Missing warp boundary event.");
		expect(entry.duration).toBe(STEP_MS);
		expect(warp.at).toBe(entry.at + STEP_MS);
		expect(warpSteps.map((step) => step.position)).toEqual(receipt.warp?.path);
		expect(warp.duration).toBe(WARP_MS);
		const exit = event(plan, "warp-exit");
		expect(exit.at).toBe(warp.at + WARP_MS);
		expect(exit.at).toBe(finalWarpStep.at);
		expect(exit.duration).toBe(WARP_EXIT_MS);
		expect(plan.settledAt).toBeGreaterThanOrEqual(exit.at + exit.duration);
	});

	it("gives Beta’s Earth flyby its full duration inside the warp budget", () => {
		const plan = planChoreography(receiptAt(19, [1, 1]), true);
		const warp = event(plan, "warp");
		const earth = event(plan, "earth");
		expect(earth.at - warp.at).toBeCloseTo(WARP_MS - EARTH_MS, 8);
		expect(earth.at + earth.duration).toBeCloseTo(warp.at + WARP_MS, 8);
		expect(plan.settledAt).toBeLessThanOrEqual(3200);
	});

	it("finishes the dice transition before flight and settles empty trapped rolls afterward", () => {
		const normal = planChoreography(receiptAt(0, [1, 2]), true);
		const reveal = event(normal, "dice-reveal");
		const firstStep = normal.events.find((candidate) => candidate.kind === "step");
		if (!firstStep) throw new Error("Missing first step.");
		expect(firstStep.at).toBe(reveal.at + reveal.duration);

		const base = createGame(2);
		const players = base.players.map((player, index) =>
			index === 0 ? { ...player, position: 14, inBlackHole: true, blackHoleTurns: 1 } : player,
		);
		const trapped = rollDiceAndMove({ ...base, players }, [1, 2]).lastMovement;
		if (!trapped) throw new Error("Expected a trapped-roll receipt.");
		const plan = planChoreography(trapped, true);
		expect(plan.events.filter((candidate) => candidate.kind === "step")).toHaveLength(0);
		const trappedReveal = event(plan, "dice-reveal");
		expect(plan.settledAt).toBeGreaterThanOrEqual(trappedReveal.at + trappedReveal.duration);
	});

	it("starts capture at entry and preserves the full spiral", () => {
		const plan = planChoreography(receiptAt(2, [6, 6]), true);
		const capture = event(plan, "capture");
		const steps = plan.events.filter((candidate) => candidate.kind === "step");
		const entry = steps[steps.length - 1];
		if (!entry) throw new Error("Missing capture entry step.");
		expect(capture.duration).toBe(CAPTURE_MS);
		expect(capture.at).toBe(entry.at);
		expect(plan.settledAt).toBeGreaterThanOrEqual(capture.at + capture.duration);
	});

	it("checks every roll and keeps normal turns within the 3.2 second ceiling", () => {
		let count = 0;
		let latestNormal = 0;
		let specialCount = 0;
		for (let position = 0; position < 28; position += 1) {
			for (let first = 1; first <= 6; first += 1) {
				for (let second = 1; second <= 6; second += 1) {
					const receipt = receiptAt(position, [first, second]);
					const plan = planChoreography(receipt, true);
					const finalEventEnd = Math.max(
						...plan.events.map((candidate) => candidate.at + candidate.duration),
					);
					expect(plan.settledAt).toBe(finalEventEnd);
					if (receipt.warp || receipt.captured) {
						specialCount += 1;
					} else {
						latestNormal = Math.max(latestNormal, plan.settledAt);
					}
					count += 1;
				}
			}
		}
		expect(count).toBe(28 * 36);
		expect(specialCount).toBeGreaterThan(0);
		expect(latestNormal).toBeLessThanOrEqual(MAX_TURN_MS);
	});
});
