import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveEffect, EffectPayload } from "./choreography";
import { EffectRuntime } from "./flight-runtime";

const capture: EffectPayload = { kind: "capture", playerId: 0, space: 14 };

afterEach(() => {
	vi.useRealTimers();
});

describe("EffectRuntime", () => {
	it("expires effects and reports the empty visual state once", () => {
		vi.useFakeTimers();
		let effects: readonly ActiveEffect[] = [];
		const onEmpty = vi.fn();
		const runtime = new EffectRuntime((next) => (effects = [...next]), onEmpty);
		runtime.show(capture, 1, true);
		expect(effects).toHaveLength(1);
		vi.advanceTimersByTime(699);
		expect(effects).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(effects).toEqual([]);
		expect(onEmpty).toHaveBeenCalledOnce();
		runtime.dispose();
	});

	it("cancels pending effects on clear and ignores shows after dispose", () => {
		vi.useFakeTimers();
		let effects: readonly ActiveEffect[] = [];
		const onEmpty = vi.fn();
		const runtime = new EffectRuntime((next) => (effects = [...next]), onEmpty);
		runtime.show(capture, 1, true);
		runtime.clear();
		expect(effects).toEqual([]);
		vi.advanceTimersByTime(1000);
		expect(onEmpty).not.toHaveBeenCalled();
		runtime.dispose();
		runtime.show(capture, 1, true);
		expect(effects).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("honors disabled motion and explicit scaled durations", () => {
		vi.useFakeTimers();
		let effects: readonly ActiveEffect[] = [];
		const runtime = new EffectRuntime((next) => (effects = [...next]), vi.fn());
		runtime.show(capture, 1, false);
		expect(effects).toEqual([]);
		runtime.show({ ...capture, durationMs: 100 }, 0.5, true);
		vi.advanceTimersByTime(49);
		expect(effects).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(effects).toEqual([]);
		runtime.dispose();
	});
});
