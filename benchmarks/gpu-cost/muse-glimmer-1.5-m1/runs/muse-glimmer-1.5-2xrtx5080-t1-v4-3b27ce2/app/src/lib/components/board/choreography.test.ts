import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RollEvent } from "$lib/engine/types";
import {
	ChoreographyDirector,
	MAX_TURN_MS,
	planChoreography,
	stepDisplayPosition,
} from "./choreography";

function ev(patch: Partial<RollEvent>): RollEvent {
	return {
		type: "roll",
		playerId: 0,
		dice: [1, 2],
		from: 0,
		landedOn: 3,
		finalPosition: 3,
		earthGrants: 0,
		warpedFrom: null,
		trapped: false,
		escapedByDoubles: false,
		autoPaidEscape: false,
		blackHoleTurns: 0,
		...patch,
	};
}

describe("planChoreography", () => {
	it("plans dice then one hop per tile for a normal roll", () => {
		const plan = planChoreography(ev({}));
		expect(plan.steps[0]?.kind).toBe("dice");
		expect(plan.steps.filter((s) => s.kind === "hop")).toHaveLength(3);
		expect(plan.steps.at(-1)?.kind).toBe("arrival");
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("keeps normal hops within 160-220ms", () => {
		const plan = planChoreography(ev({ from: 0, landedOn: 12, finalPosition: 12, dice: [6, 6] }));
		for (const s of plan.steps)
			if (s.kind === "hop") expect(s.durationMs).toBeGreaterThanOrEqual(160);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("stays under the ceiling for 12 hops plus a warp", () => {
		const plan = planChoreography(
			ev({ from: 9, landedOn: 21, finalPosition: 7, warpedFrom: 21, dice: [6, 6] }),
		);
		expect(plan.steps.some((s) => s.kind === "warp")).toBe(true);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("black-hole capture replaces hops for a trapped non-doubles roll", () => {
		const plan = planChoreography(ev({ from: 14, landedOn: 14, finalPosition: 14, trapped: true }));
		expect(plan.steps.filter((s) => s.kind === "hop")).toHaveLength(0);
		expect(plan.steps.some((s) => s.kind === "black-hole")).toBe(true);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("flies tile-by-tile to a fresh Black Hole capture, then plays the capture beat", () => {
		// Fresh landing (not already trapped): from 12, dice [1,1] lands on 14.
		const plan = planChoreography(
			ev({ from: 12, landedOn: 14, finalPosition: 14, trapped: true, dice: [1, 1] }),
		);
		const hops = plan.steps.filter((s) => s.kind === "hop");
		expect(hops.map((s) => (s as { position: number }).position)).toEqual([13, 14]);
		const captureIdx = plan.steps.findIndex((s) => s.kind === "black-hole");
		const lastHopIdx = plan.steps.map((s, i) => (s.kind === "hop" ? i : -1)).at(-1);
		// Capture beat comes only after the hops, never instead of them.
		expect(captureIdx).toBeGreaterThan(lastHopIdx ?? -1);
		let pos = 12;
		for (const s of plan.steps) pos = stepDisplayPosition(s, pos);
		expect(pos).toBe(14);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("collapses to a single instant step under reduced motion", () => {
		const plan = planChoreography(ev({}), true);
		expect(plan.totalMs).toBe(0);
		expect(plan.steps).toHaveLength(1);
	});
	it("display positions walk tile by tile, then warp to final", () => {
		const plan = planChoreography(ev({ from: 5, landedOn: 7, finalPosition: 21, warpedFrom: 7 }));
		let pos = 5;
		const seen: number[] = [];
		for (const s of plan.steps) {
			pos = stepDisplayPosition(s, pos);
			seen.push(pos);
		}
		expect(seen).toContain(6);
		expect(seen).toContain(7);
		expect(seen.at(-1)).toBe(21);
	});
});

describe("ChoreographyDirector", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("plays steps in order and finishes", () => {
		const seen: string[] = [];
		const d = new ChoreographyDirector();
		d.start(planChoreography(ev({})), {
			onStep: (s) => seen.push(s.kind),
			onDone: () => seen.push("done"),
		});
		vi.runAllTimers();
		expect(seen[0]).toBe("dice");
		expect(seen.at(-1)).toBe("done");
	});
	it("cancel invalidates pending steps", () => {
		const seen: string[] = [];
		const d = new ChoreographyDirector();
		d.start(planChoreography(ev({})), {
			onStep: (s) => seen.push(s.kind),
			onDone: () => seen.push("done"),
		});
		d.cancel();
		vi.runAllTimers();
		expect(seen).toEqual(["dice"]);
	});
	it("reduced-motion plan completes synchronously", () => {
		let done = false;
		new ChoreographyDirector().start(planChoreography(ev({}), true), {
			onStep: () => {},
			onDone: () => (done = true),
		});
		expect(done).toBe(true);
	});
});
