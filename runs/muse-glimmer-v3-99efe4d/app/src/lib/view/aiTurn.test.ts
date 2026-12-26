import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiTurnController } from "./aiTurn.svelte";

describe("AiTurnController", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("fires exactly once after the delay", () => {
		const controller = new AiTurnController();
		const run = vi.fn();
		controller.schedule(700, run);
		vi.advanceTimersByTime(699);
		expect(run).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(run).toHaveBeenCalledTimes(1);
		controller.destroy();
	});

	it("rescheduling replaces the pending step instead of stacking", () => {
		const controller = new AiTurnController();
		const first = vi.fn();
		const second = vi.fn();
		controller.schedule(700, first);
		controller.schedule(250, second);
		vi.advanceTimersByTime(1000);
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
		controller.destroy();
	});

	it("cancel prevents the pending step and destroy clears state", () => {
		const controller = new AiTurnController();
		const run = vi.fn();
		controller.schedule(100, run);
		expect(controller.pending).toBe(true);
		controller.cancel();
		expect(controller.pending).toBe(false);
		vi.advanceTimersByTime(1000);
		expect(run).not.toHaveBeenCalled();
		controller.schedule(100, run);
		controller.destroy();
		expect(controller.pending).toBe(false);
		vi.advanceTimersByTime(1000);
		expect(run).not.toHaveBeenCalled();
	});
});
