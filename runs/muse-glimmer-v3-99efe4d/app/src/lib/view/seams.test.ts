import { describe, expect, it } from "vitest";
import { DEFAULT_STEP_DELAY_MS, parseDiceQueue, parseStepDelay } from "./seams";

describe("parseStepDelay", () => {
	it("defaults when the seam is absent or malformed", () => {
		expect(parseStepDelay("")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?dice=1,1")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?anim-ms=abc")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?anim-ms=1.5")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?anim-ms=0")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?anim-ms=-5")).toBe(DEFAULT_STEP_DELAY_MS);
		expect(parseStepDelay("?anim-ms=30001")).toBe(DEFAULT_STEP_DELAY_MS);
	});

	it("honours in-range delays", () => {
		expect(parseStepDelay("?anim-ms=1")).toBe(1);
		expect(parseStepDelay("?anim-ms=180")).toBe(180);
		expect(parseStepDelay("?dice=6,6&anim-ms=10000")).toBe(10_000);
		expect(parseStepDelay("?anim-ms=30000")).toBe(30_000);
	});
});

describe("parseDiceQueue", () => {
	it("parses valid queues and skips malformed entries", () => {
		expect(parseDiceQueue("?dice=1,1;6,6")).toEqual([
			[1, 1],
			[6, 6],
		]);
		expect(parseDiceQueue("?dice=0,7;2")).toEqual([]);
		expect(parseDiceQueue("")).toEqual([]);
	});
});
