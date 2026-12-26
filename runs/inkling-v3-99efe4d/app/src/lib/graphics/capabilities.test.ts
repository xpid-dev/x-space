import { describe, expect, test } from "vitest";
import {
	type CapabilityReport,
	defaultMode,
	detectCapabilities,
	MIN_CONCURRENCY,
} from "./capabilities";

const capable: CapabilityReport = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	canvas2d: true,
	webgl: true,
};

describe("default graphics mode", () => {
	test("a capable, unhindered device defaults to enhanced", () => {
		expect(defaultMode(capable)).toBe("enhanced");
	});

	test("prefers-reduced-motion force-classic even on a capable device", () => {
		expect(defaultMode({ ...capable, reducedMotion: true })).toBe("classic");
	});

	test("a device with no canvas support cannot paint — classic", () => {
		expect(defaultMode({ ...capable, canvas2d: false, webgl: false })).toBe("classic");
	});

	test("a device with only WebGL can still paint via the enhanced layer", () => {
		expect(defaultMode({ ...capable, canvas2d: false, webgl: true })).toBe("enhanced");
	});

	test("a device with only 2D canvas can paint — enhanced", () => {
		expect(defaultMode({ ...capable, canvas2d: true, webgl: false })).toBe("enhanced");
	});

	test("low hardware concurrency forces classic", () => {
		expect(defaultMode({ ...capable, hardwareConcurrency: MIN_CONCURRENCY - 1 })).toBe("classic");
	});

	test("exactly MIN_CONCURRENCY cores is enough", () => {
		expect(defaultMode({ ...capable, hardwareConcurrency: MIN_CONCURRENCY })).toBe("enhanced");
	});

	test("unknown/missing concurrency reads as 0 — classic", () => {
		expect(defaultMode({ ...capable, hardwareConcurrency: 0 })).toBe("classic");
	});
});

describe("detectCapabilities", () => {
	test("returns a report for an injected environment", () => {
		const report = detectCapabilities({
			reducedMotion: true,
			hardwareConcurrency: 4,
			canvas2d: true,
			webgl: false,
		});
		expect(report).toEqual({
			reducedMotion: true,
			hardwareConcurrency: 4,
			canvas2d: true,
			webgl: false,
		});
	});

	test("the pure decision stays consistent across full-report round-trips", () => {
		const report = detectCapabilities(capable);
		expect(defaultMode(report)).toBe("enhanced");
	});
});
