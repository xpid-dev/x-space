import { describe, expect, it } from "vitest";
import { type CapabilitySnapshot, decideDefault } from "./capabilities";

const base: CapabilitySnapshot = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	webgl: true,
	canvas2d: true,
};

describe("decideDefault", () => {
	it("reduced motion always wins", () => {
		expect(decideDefault({ ...base, reducedMotion: true })).toBe("classic");
	});
	it("capable device defaults to enhanced", () => {
		expect(decideDefault(base)).toBe("enhanced");
	});
	it("unknown or zero concurrency is not a blocker", () => {
		expect(decideDefault({ ...base, hardwareConcurrency: null })).toBe("enhanced");
		expect(decideDefault({ ...base, hardwareConcurrency: 0 })).toBe("enhanced");
	});
	it("single core or no canvas2d defaults to classic", () => {
		expect(decideDefault({ ...base, hardwareConcurrency: 1 })).toBe("classic");
		expect(decideDefault({ ...base, canvas2d: false })).toBe("classic");
	});
	it("WebGL absence does not gate the 2D starfield", () => {
		expect(decideDefault({ ...base, webgl: false })).toBe("enhanced");
	});
});
