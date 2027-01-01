import { describe, expect, it, vi } from "vitest";
import { CHOREO_BUDGET_MS, computeChoreoTiming, wait } from "./choreography";

describe("wait cancellation", () => {
	it("resolves when the deadline elapses without cancellation", async () => {
		await expect(wait(5, () => false)).resolves.toBeUndefined();
	});

	it("rejects with cancelled when the predicate flips mid-wait", async () => {
		vi.useFakeTimers();
		try {
			const promise = wait(1000, () => cancelled);
			let cancelled = false;
			vi.advanceTimersByTime(100);
			cancelled = true;
			vi.advanceTimersByTime(30);
			await expect(promise).rejects.toThrow("cancelled");
		} finally {
			vi.useRealTimers();
		}
	});

	it("rejects immediately on the first poll when already cancelled", async () => {
		vi.useFakeTimers();
		try {
			const promise = wait(1000, () => true);
			vi.advanceTimersByTime(30);
			await expect(promise).rejects.toThrow("cancelled");
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("computeChoreoTiming", () => {
	it("stays within the 3200ms budget even for a 12-step special roll", () => {
		const timing = computeChoreoTiming(12, true);
		expect(timing.totalMs).toBeLessThanOrEqual(CHOREO_BUDGET_MS);
		expect(timing.totalMs).toBe(
			timing.diceMs + timing.settleMs + timing.stepMs * 12 + timing.specialMs + timing.arrivalMs,
		);
	});
});
