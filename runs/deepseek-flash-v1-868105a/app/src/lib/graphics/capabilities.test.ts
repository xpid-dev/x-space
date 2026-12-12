import { describe, expect, it } from "vitest";
import {
	capabilityLabel,
	defaultGraphicsMode,
	detectGraphicsCapabilities,
	ENHANCED_MIN_CORES,
	evaluateCapabilities,
	resolveGraphicsMode,
} from "./capabilities";

const capable = evaluateCapabilities({
	reducedMotion: false,
	hardwareConcurrency: 8,
	canvas: true,
	webgl: true,
});

describe("capability evaluation", () => {
	it("supports enhanced visuals on a capable device", () => {
		expect(capable.supportsEnhanced).toBe(true);
		expect(capable.reason).toBe("capable");
		expect(defaultGraphicsMode(capable)).toBe("enhanced");
	});

	it("forces classic when prefers-reduced-motion is set", () => {
		const caps = evaluateCapabilities({
			reducedMotion: true,
			hardwareConcurrency: 16,
			canvas: true,
			webgl: true,
		});
		expect(caps.supportsEnhanced).toBe(false);
		expect(caps.reason).toBe("reduced-motion");
		expect(defaultGraphicsMode(caps)).toBe("classic");
	});

	it("rejects low-core, canvas-less, and WebGL-less devices", () => {
		const lowPower = evaluateCapabilities({
			reducedMotion: false,
			hardwareConcurrency: ENHANCED_MIN_CORES - 1,
			canvas: true,
			webgl: true,
		});
		const noCanvas = evaluateCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 8,
			canvas: false,
			webgl: true,
		});
		const noWebgl = evaluateCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 8,
			canvas: true,
			webgl: false,
		});

		expect(lowPower.reason).toBe("low-power");
		expect(noCanvas.reason).toBe("no-canvas");
		expect(noWebgl.reason).toBe("no-webgl");
		expect([lowPower, noCanvas, noWebgl].every((caps) => !caps.supportsEnhanced)).toBe(true);
	});

	it("normalizes missing or nonsensical hardware signals", () => {
		const caps = evaluateCapabilities({
			reducedMotion: false,
			hardwareConcurrency: Number.NaN,
			canvas: true,
			webgl: true,
		});
		expect(caps.hardwareConcurrency).toBe(1);
		expect(caps.supportsEnhanced).toBe(false);
	});
});

describe("graphics mode resolution", () => {
	it("uses the capability default when nothing is stored", () => {
		expect(resolveGraphicsMode(null, capable)).toEqual({
			mode: "enhanced",
			forced: false,
			reason: null,
		});
		expect(resolveGraphicsMode("bogus", capable).mode).toBe("enhanced");
	});

	it("honours a stored classic preference on capable hardware", () => {
		expect(resolveGraphicsMode("classic", capable).mode).toBe("classic");
	});

	it("honours a stored enhanced preference on capable hardware", () => {
		expect(resolveGraphicsMode("enhanced", capable).mode).toBe("enhanced");
	});

	it("overrides a stored enhanced preference when reduced motion is active", () => {
		const reduced = evaluateCapabilities({
			reducedMotion: true,
			hardwareConcurrency: 8,
			canvas: true,
			webgl: true,
		});
		expect(resolveGraphicsMode("enhanced", reduced)).toEqual({
			mode: "classic",
			forced: true,
			reason: "reduced-motion",
		});
	});

	it("overrides enhanced on weak hardware and reports why", () => {
		const weak = evaluateCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 2,
			canvas: true,
			webgl: true,
		});
		expect(resolveGraphicsMode("enhanced", weak)).toEqual({
			mode: "classic",
			forced: true,
			reason: "low-power",
		});
	});
});

describe("browser detection with injected probes", () => {
	it("combines injected signals without touching the DOM", () => {
		const caps = detectGraphicsCapabilities({
			reducedMotion: () => false,
			hardwareConcurrency: () => 6,
			deviceMemory: () => 8,
			canvas: () => true,
			webgl: () => true,
		});
		expect(caps).toMatchObject({
			reducedMotion: false,
			hardwareConcurrency: 6,
			deviceMemory: 8,
			supportsEnhanced: true,
		});
	});

	it("falls back safely when probe methods are missing", () => {
		const caps = detectGraphicsCapabilities({});
		expect(caps.canvas).toBe(false);
		expect(caps.webgl).toBe(false);
		expect(caps.supportsEnhanced).toBe(false);
	});

	it("labels every default reason for the UI", () => {
		const reasons = [
			capable,
			evaluateCapabilities({ reducedMotion: true, canvas: true, webgl: true }),
			evaluateCapabilities({
				reducedMotion: false,
				hardwareConcurrency: 2,
				canvas: true,
				webgl: true,
			}),
			evaluateCapabilities({
				reducedMotion: false,
				hardwareConcurrency: 8,
				canvas: false,
				webgl: false,
			}),
			evaluateCapabilities({
				reducedMotion: false,
				hardwareConcurrency: 8,
				canvas: true,
				webgl: false,
			}),
		];
		for (const caps of reasons) {
			expect(capabilityLabel(caps).length).toBeGreaterThan(10);
		}
	});
});
