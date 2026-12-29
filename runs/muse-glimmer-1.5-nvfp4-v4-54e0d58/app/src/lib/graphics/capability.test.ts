import { describe, expect, it } from "vitest";
import { detectCapability } from "./capability";

const base = { reducedMotion: false, hardwareConcurrency: 8, canvas2d: true, webgl: true };

describe("detectCapability", () => {
	it("defaults to enhanced on capable fine-pointer devices", () => {
		expect(detectCapability(base)).toEqual({ defaultMode: "enhanced", supportsEnhanced: true });
	});
	it("forces classic and disables enhanced under reduced motion", () => {
		expect(detectCapability({ ...base, reducedMotion: true })).toEqual({
			defaultMode: "classic",
			supportsEnhanced: false,
		});
	});
	it("disables enhanced without Canvas 2D", () => {
		expect(detectCapability({ ...base, canvas2d: false })).toEqual({
			defaultMode: "classic",
			supportsEnhanced: false,
		});
	});
	it("defaults classic on low core counts or without WebGL, but keeps enhanced available", () => {
		expect(detectCapability({ ...base, hardwareConcurrency: 2 })).toEqual({
			defaultMode: "classic",
			supportsEnhanced: true,
		});
		expect(detectCapability({ ...base, webgl: false })).toEqual({
			defaultMode: "classic",
			supportsEnhanced: true,
		});
	});
	it("defaults classic for coarse (touch) pointers", () => {
		expect(detectCapability({ ...base, coarsePointer: true })).toEqual({
			defaultMode: "classic",
			supportsEnhanced: true,
		});
	});
});
