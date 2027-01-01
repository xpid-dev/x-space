import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MoveRecord } from "$lib/engine/types";
import { ChoreographyDirector, planFor } from "./choreography";

function record(overrides: Partial<MoveRecord> = {}): MoveRecord {
	return {
		playerId: 0,
		dice: [3, 4],
		path: [1, 2, 3, 4, 5, 6, 7, 21],
		from: 0,
		to: 21,
		earthGrant: false,
		warp: "alpha",
		trapped: false,
		escaped: false,
		autoPaid: false,
		...overrides,
	};
}

describe("ChoreographyDirector scheduling", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("waits the full warp beat before showing the warp destination", () => {
		const plan = planFor(record());
		const steps: number[] = [];
		const done = vi.fn();
		new ChoreographyDirector().play(record(), false, (p) => steps.push(p), done);

		// Entry tile (7) lands after dice + settle + 6 hops.
		const entryAt = plan.diceMs + plan.diceSettleMs + 6 * plan.hopMs;
		vi.advanceTimersByTime(entryAt);
		expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(done).not.toHaveBeenCalled();

		// One hop after the entry tile the destination must NOT appear yet:
		// the warp leg costs warpMs, not hopMs.
		vi.advanceTimersByTime(plan.hopMs);
		expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);

		vi.advanceTimersByTime(plan.warpMs - plan.hopMs);
		expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
		expect(done).not.toHaveBeenCalled();

		vi.advanceTimersByTime(plan.arrivalMs);
		expect(done).toHaveBeenCalledTimes(1);
		// Scheduled total matches the pinned plan exactly.
		expect(vi.getTimerCount()).toBe(0);
	});

	it("schedules a standard roll as dice + hops + arrival", () => {
		const rec = record({ warp: null, path: [1, 2, 3], to: 3 });
		const plan = planFor(rec);
		const steps: number[] = [];
		const done = vi.fn();
		new ChoreographyDirector().play(rec, false, (p) => steps.push(p), done);

		vi.advanceTimersByTime(plan.diceMs + plan.diceSettleMs - 1);
		expect(steps).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(steps).toEqual([1]);
		vi.advanceTimersByTime(2 * plan.hopMs);
		expect(steps).toEqual([1, 2, 3]);
		expect(done).not.toHaveBeenCalled();
		vi.advanceTimersByTime(plan.arrivalMs);
		expect(done).toHaveBeenCalledTimes(1);
	});

	it("adds the Black Hole beat after landing on space 14", () => {
		const rec = record({ warp: null, path: [14], to: 14, trapped: true });
		const plan = planFor(rec);
		const done = vi.fn();
		new ChoreographyDirector().play(rec, false, () => {}, done);

		vi.advanceTimersByTime(plan.diceMs + plan.diceSettleMs);
		vi.advanceTimersByTime(plan.arrivalMs - 1);
		expect(done).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1 + plan.blackHoleMs);
		expect(done).toHaveBeenCalledTimes(1);
	});

	it("collapses to instant under reduced motion", () => {
		const steps: number[] = [];
		const done = vi.fn();
		new ChoreographyDirector().play(record(), true, (p) => steps.push(p), done);
		expect(steps).toEqual([21]);
		expect(done).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});
});
