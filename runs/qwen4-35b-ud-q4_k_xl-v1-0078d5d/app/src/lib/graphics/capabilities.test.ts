import { describe, expect, it } from "vitest";
import { type CapabilityEnv, evaluateDefaultMode, MIN_CORES_FOR_ENHANCED } from "./capabilities";

/** A capable baseline environment; individual tests knock out one feature. */
function capableEnv(overrides: Partial<CapabilityEnv> = {}): CapabilityEnv {
	return {
		prefersReducedMotion: false,
		hardwareConcurrency: 8,
		webgl: true,
		canvas: true,
		...overrides,
	};
}

describe("evaluateDefaultMode — capability detection", () => {
	it("defaults capable devices to Enhanced Visuals", () => {
		expect(evaluateDefaultMode(capableEnv())).toBe("enhanced");
	});

	it("defaults to Classic HUD when prefers-reduced-motion is set", () => {
		expect(evaluateDefaultMode(capableEnv({ prefersReducedMotion: true }))).toBe("classic");
	});

	it("defaults to Classic HUD without canvas support", () => {
		expect(evaluateDefaultMode(capableEnv({ canvas: false, webgl: false }))).toBe("classic");
	});

	it("defaults to Classic HUD without WebGL even with many cores", () => {
		expect(evaluateDefaultMode(capableEnv({ webgl: false }))).toBe("classic");
	});

	it(`defaults to Classic HUD below ${MIN_CORES_FOR_ENHANCED} CPU cores`, () => {
		expect(evaluateDefaultMode(capableEnv({ hardwareConcurrency: 2 }))).toBe("classic");
		expect(evaluateDefaultMode(capableEnv({ hardwareConcurrency: 3 }))).toBe("classic");
	});

	it("treats unknown core counts as capable (browser default)", () => {
		expect(evaluateDefaultMode(capableEnv({ hardwareConcurrency: null }))).toBe("enhanced");
	});

	it("requires every capability: reduced motion beats a fully capable device", () => {
		const env = capableEnv({ prefersReducedMotion: true });
		expect(evaluateDefaultMode(env)).toBe("classic");
	});
});
