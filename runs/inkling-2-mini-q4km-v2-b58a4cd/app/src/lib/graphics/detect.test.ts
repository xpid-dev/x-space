/**
 * Graphics mode detection — pure decision function tests.
 *
 * The hardware probe (`detectCapabilities`) is a thin browser-only shim;
 * everything user-facing lives in `chooseGraphicsMode`, so it is exercised
 * with fabricated capability payloads here.
 */
import { describe, expect, it } from "vitest";
import {
	chooseGraphicsMode,
	defaultGraphicsMode,
	detectCapabilities,
	type GraphicsCapabilities,
	MIN_HARDWARE_CORES,
} from "./detect";

const caps = (overrides: Partial<GraphicsCapabilities> = {}): GraphicsCapabilities => ({
	prefersReducedMotion: false,
	hardwareConcurrency: 8,
	hasCanvas2d: true,
	hasWebGL: true,
	...overrides,
});

describe("chooseGraphicsMode", () => {
	it("enhances a capable device with motion allowed", () => {
		expect(chooseGraphicsMode(caps())).toBe("enhanced");
	});

	it("defaults to classic when reduced motion is requested, regardless of hardware", () => {
		expect(chooseGraphicsMode(caps({ prefersReducedMotion: true }))).toBe("classic");
	});

	it("defaults to classic below the minimum core count", () => {
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: MIN_HARDWARE_CORES - 1 }))).toBe(
			"classic",
		);
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: 0 }))).toBe("classic");
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: 2 }))).toBe("classic");
	});

	it("enhances exactly at the core threshold", () => {
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: MIN_HARDWARE_CORES }))).toBe("enhanced");
	});

	it("defaults to classic when 2D canvas is unavailable (the renderer)", () => {
		expect(chooseGraphicsMode(caps({ hasCanvas2d: false }))).toBe("classic");
	});

	it("ignores WebGL absence — the backdrop renders on Canvas 2D", () => {
		expect(chooseGraphicsMode(caps({ hasWebGL: false }))).toBe("enhanced");
	});

	it("is conservative when capabilities are partially unknown", () => {
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: 0, hasCanvas2d: true }))).toBe("classic");
		expect(chooseGraphicsMode(caps({ hardwareConcurrency: 0, hasCanvas2d: false }))).toBe(
			"classic",
		);
	});
});

describe("defaultGraphicsMode", () => {
	it("never throws and always returns a valid mode", () => {
		const mode = defaultGraphicsMode();
		expect(["classic", "enhanced"]).toContain(mode);
	});
});

describe("detectCapabilities", () => {
	it("returns a well-shaped payload without throwing", () => {
		const probe = detectCapabilities();
		expect(typeof probe.prefersReducedMotion).toBe("boolean");
		expect(typeof probe.hardwareConcurrency).toBe("number");
		expect(probe.hardwareConcurrency).toBeGreaterThanOrEqual(0);
		expect(typeof probe.hasCanvas2d).toBe("boolean");
		expect(typeof probe.hasWebGL).toBe("boolean");
	});
});
