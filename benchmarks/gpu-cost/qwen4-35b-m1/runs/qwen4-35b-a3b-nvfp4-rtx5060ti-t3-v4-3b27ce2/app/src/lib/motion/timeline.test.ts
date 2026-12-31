import { describe, expect, it } from "vitest";
import type { GameEvent } from "$lib/engine/types";
import { planTimeline, TURN_BUDGET_MS, type TurnTimeline } from "./timeline";

function moveEvent(pathLength: number): GameEvent {
	const path = Array.from({ length: pathLength }, (_, i) => i % 28);
	return { type: "move", player: "p1", from: 0, to: pathLength, path };
}

function warpEvent(): GameEvent {
	return { type: "warp", player: "p1", from: 7, to: 21, corner: "wormhole-alpha" };
}

function captureEvent(): GameEvent {
	return { type: "blackHoleCapture", player: "p1" };
}

const diceEvent: GameEvent = {
	type: "dice",
	player: "p1",
	faces: [3, 4],
	total: 7,
};

function expectWithinBudget(timeline: TurnTimeline): void {
	expect(timeline.totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
	// DESIGN-BRIEF §5 beat ranges (per-tile may compress in the extreme case).
	expect(timeline.diceTumbleMs).toBeGreaterThanOrEqual(650);
	expect(timeline.diceTumbleMs).toBeLessThanOrEqual(850);
	expect(timeline.diceSettleMs).toBeGreaterThanOrEqual(180);
	expect(timeline.diceSettleMs).toBeLessThanOrEqual(240);
	if (timeline.tiles > 0) {
		expect(timeline.perTileMs).toBeGreaterThanOrEqual(120);
	}
	if (timeline.warpMs > 0) {
		expect(timeline.warpMs).toBeGreaterThanOrEqual(750);
		expect(timeline.warpMs).toBeLessThanOrEqual(950);
	}
	if (timeline.captureMs > 0) {
		expect(timeline.captureMs).toBeGreaterThanOrEqual(700);
		expect(timeline.captureMs).toBeLessThanOrEqual(900);
	}
}

describe("planTimeline", () => {
	it("keeps every 2–12 tile flight with or without an effect beat within the 3.2s budget", () => {
		for (let tiles = 2; tiles <= 12; tiles += 1) {
			for (const effect of [[], [warpEvent()], [captureEvent()]] as GameEvent[][]) {
				const timeline = planTimeline([diceEvent, moveEvent(tiles), ...effect]);
				expectWithinBudget(timeline);
			}
		}
	});

	it("holds the 160–220ms per-tile band for ordinary rolls (no compression needed)", () => {
		// Roll of 7 ≈ 1.2–1.5s of flight per DESIGN-BRIEF §5.
		const seven = planTimeline([diceEvent, moveEvent(7)]);
		expect(seven.perTileMs).toBeGreaterThanOrEqual(160);
		expect(seven.perTileMs).toBeLessThanOrEqual(220);
		expect(seven.tiles * seven.perTileMs).toBeGreaterThanOrEqual(1120);
		expect(seven.tiles * seven.perTileMs).toBeLessThanOrEqual(1540);
		// 12-tile worst case without effects still fits the readable band.
		const twelve = planTimeline([diceEvent, moveEvent(12)]);
		expect(twelve.perTileMs).toBeGreaterThanOrEqual(160);
		expect(twelve.perTileMs).toBeLessThanOrEqual(220);
		expect(twelve.totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
	});

	it("compresses fixed beats only for the extreme 12-tile + wormhole case", () => {
		const extreme = planTimeline([diceEvent, moveEvent(12), warpEvent()]);
		expect(extreme.totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
		expect(extreme.perTileMs).toBeLessThan(160); // documented deviation floor
		expect(extreme.diceTumbleMs).toBe(650);
		expect(extreme.warpMs).toBe(750);
		// A 7-tile warp turn never needs compression.
		const warpSeven = planTimeline([diceEvent, moveEvent(7), warpEvent()]);
		expect(warpSeven.perTileMs).toBeGreaterThanOrEqual(160);
		expect(warpSeven.diceTumbleMs).toBe(760);
	});

	it("plays dice-only beats for trapped non-doubles turns (no flight)", () => {
		const trapped: GameEvent = { type: "blackHoleEscape", player: "p1", via: "autoFuel", paid: 50 };
		const timeline = planTimeline([diceEvent, trapped]);
		expect(timeline.tiles).toBe(0);
		expect(timeline.perTileMs).toBe(0);
		expect(timeline.arrivalMs).toBe(0);
		expect(timeline.totalMs).toBe(timeline.diceTumbleMs + timeline.diceSettleMs);
		expectWithinBudget(timeline);
	});

	it("never teleports: any flight keeps a per-tile hop", () => {
		for (let tiles = 2; tiles <= 12; tiles += 1) {
			const timeline = planTimeline([diceEvent, moveEvent(tiles)]);
			expect(timeline.perTileMs).toBeGreaterThan(0);
			expect(timeline.totalMs).toBeGreaterThan(200);
		}
	});
});
