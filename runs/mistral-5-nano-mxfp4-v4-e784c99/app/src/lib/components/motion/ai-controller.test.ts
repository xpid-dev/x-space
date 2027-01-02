import { afterEach, describe, expect, it, vi } from "vitest";
import { AiTurnController } from "./ai-controller";

afterEach(() => vi.useRealTimers());

describe("AI turn controller", () => {
	it("paces one step and invalidates stale timers", async () => {
		vi.useFakeTimers();
		const step = vi.fn();
		const controller = new AiTurnController(step);
		controller.update(true, 600);
		controller.update(true, 600);
		await vi.advanceTimersByTimeAsync(599);
		expect(step).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(step).toHaveBeenCalledTimes(1);
		controller.update(true, 600);
		controller.invalidateTimer();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(step).toHaveBeenCalledTimes(1);
		controller.dispose();
	});

	it("pauses and resumes without leaking a timer", async () => {
		vi.useFakeTimers();
		const step = vi.fn();
		const controller = new AiTurnController(step);
		controller.update(true, 600);
		controller.pause();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(step).not.toHaveBeenCalled();
		controller.resume();
		controller.update(true, 0);
		await vi.advanceTimersByTimeAsync(0);
		expect(step).toHaveBeenCalledTimes(1);
		controller.dispose();
	});

	it("supports instant stepping and permanent disposal", async () => {
		vi.useFakeTimers();
		const step = vi.fn();
		const controller = new AiTurnController(step);
		controller.update(true, 0);
		await vi.advanceTimersByTimeAsync(0);
		expect(step).toHaveBeenCalledTimes(1);
		controller.update(true, 600);
		controller.dispose();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(step).toHaveBeenCalledTimes(1);
	});
});
