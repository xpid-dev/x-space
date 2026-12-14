/**
 * Milestone 5 — capability detection unit tests: the default Graphics Mode
 * policy must be deterministic and DOM-free, so `recommendMode` is tested as
 * a pure function over synthetic probes.
 */
import { describe, expect, it } from "vitest";
import { type CapabilityProbe, probeEnvironment, recommendMode } from "./capabilities";

function probe(overrides: Partial<CapabilityProbe> = {}): CapabilityProbe {
	return {
		reducedMotion: false,
		cores: 8,
		webgl: true,
		canvas2d: true,
		...overrides,
	};
}

describe("recommendMode", () => {
	it("defaults a capable machine to Enhanced Visuals", () => {
		expect(recommendMode(probe())).toBe("enhanced");
	});

	it("forces Classic when reduced motion is preferred", () => {
		expect(recommendMode(probe({ reducedMotion: true }))).toBe("classic");
	});

	it("forces Classic without Canvas 2D", () => {
		expect(recommendMode(probe({ canvas2d: false }))).toBe("classic");
	});

	it("forces Classic without WebGL", () => {
		expect(recommendMode(probe({ webgl: false }))).toBe("classic");
	});

	it("forces Classic on modest hardware (fewer than 4 threads)", () => {
		expect(recommendMode(probe({ cores: 2 }))).toBe("classic");
		expect(recommendMode(probe({ cores: 3 }))).toBe("classic");
	});

	it("treats a hidden core count (0) as no evidence against Enhanced", () => {
		expect(recommendMode(probe({ cores: 0 }))).toBe("enhanced");
	});

	it("reduced motion wins over every other signal", () => {
		expect(recommendMode(probe({ reducedMotion: true, cores: 16, webgl: true }))).toBe("classic");
	});
});

describe("probeEnvironment (headless)", () => {
	it("reports the weakest possible probe without a DOM and defaults to Classic", () => {
		const environment = probeEnvironment();
		expect(environment.canvas2d).toBe(false);
		expect(environment.webgl).toBe(false);
		expect(recommendMode(environment)).toBe("classic");
	});
});
