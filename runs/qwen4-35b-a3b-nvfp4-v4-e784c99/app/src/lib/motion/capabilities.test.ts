/**
 * M5 capability detection — pure injectable-env tests (no DOM in Vitest).
 */
import { describe, expect, it } from "vitest";
import {
	type CanvasProbe,
	type CapabilityEnv,
	coreCount,
	detectDefaultGraphics,
	detectReducedMotion,
	isGraphicsMode,
	MIN_CORES_FOR_ENHANCED,
	supportsCanvas,
	supportsWebGL,
} from "./capabilities";

function fakeCanvas(provides: string[]): CanvasProbe {
	return {
		getContext(kind: string): unknown {
			return provides.includes(kind) ? {} : null;
		},
	};
}

function fakeEnv(options: {
	reduced?: boolean;
	cores?: number;
	canvas2d?: boolean;
	webgl?: "none" | "webgl" | "experimental-webgl";
}): CapabilityEnv {
	return {
		matchMedia:
			options.reduced === undefined ? null : () => ({ matches: options.reduced === true }),
		hardwareConcurrency: options.cores,
		makeCanvas: () =>
			fakeCanvas([
				...(options.canvas2d === false ? [] : ["2d"]),
				...(options.webgl === "webgl" ? ["webgl"] : []),
				...(options.webgl === "experimental-webgl" ? ["experimental-webgl"] : []),
			]),
	};
}

describe("detectReducedMotion", () => {
	it("reads the OS preference through the injected probe", () => {
		expect(detectReducedMotion(fakeEnv({ reduced: true }))).toBe(true);
		expect(detectReducedMotion(fakeEnv({ reduced: false }))).toBe(false);
	});

	it("defaults to false when matchMedia is unavailable or throws", () => {
		expect(detectReducedMotion({})).toBe(false);
		expect(
			detectReducedMotion({
				matchMedia: () => {
					throw new Error("denied");
				},
			}),
		).toBe(false);
		expect(
			detectReducedMotion({
				matchMedia: () => null,
			}),
		).toBe(false);
	});
});

describe("supportsCanvas / supportsWebGL", () => {
	it("reports 2D canvas support", () => {
		expect(supportsCanvas(fakeEnv({ canvas2d: true }))).toBe(true);
		expect(supportsCanvas(fakeEnv({ canvas2d: false }))).toBe(false);
		expect(supportsCanvas({ makeCanvas: null })).toBe(false);
	});

	it("accepts modern and legacy WebGL probes", () => {
		expect(supportsWebGL(fakeEnv({ webgl: "webgl" }))).toBe(true);
		expect(supportsWebGL(fakeEnv({ webgl: "experimental-webgl" }))).toBe(true);
		expect(supportsWebGL(fakeEnv({ webgl: "none" }))).toBe(false);
	});

	it("degrades to false when context creation throws", () => {
		expect(
			supportsWebGL({
				makeCanvas: () => {
					throw new Error("blocked");
				},
			}),
		).toBe(false);
		expect(
			supportsCanvas({
				makeCanvas: () => {
					throw new Error("blocked");
				},
			}),
		).toBe(false);
	});
});

describe("coreCount", () => {
	it("reports finite positive core counts and 0 otherwise", () => {
		expect(coreCount(fakeEnv({ cores: 8 }))).toBe(8);
		expect(coreCount(fakeEnv({ cores: 0 }))).toBe(0);
		expect(coreCount(fakeEnv({ cores: Number.NaN }))).toBe(0);
		expect(coreCount({})).toBe(0);
	});
});

describe("detectDefaultGraphics", () => {
	it("defaults capable hardware to Enhanced", () => {
		const env = fakeEnv({ cores: MIN_CORES_FOR_ENHANCED, webgl: "webgl" });
		expect(detectDefaultGraphics(env)).toBe("enhanced");
	});

	it("stays Classic under reduced motion regardless of hardware", () => {
		const env = fakeEnv({ reduced: true, cores: 16, webgl: "webgl" });
		expect(detectDefaultGraphics(env)).toBe("classic");
	});

	it("stays Classic below the core floor or without WebGL", () => {
		expect(detectDefaultGraphics(fakeEnv({ cores: 3, webgl: "webgl" }))).toBe("classic");
		expect(detectDefaultGraphics(fakeEnv({ cores: 8, webgl: "none" }))).toBe("classic");
		expect(detectDefaultGraphics(fakeEnv({ cores: 8, canvas2d: false }))).toBe("classic");
	});

	it("never throws without an injected environment (node/global fallback)", () => {
		expect(["classic", "enhanced"]).toContain(detectDefaultGraphics());
	});
});

describe("isGraphicsMode", () => {
	it("guards only the two known tiers", () => {
		expect(isGraphicsMode("classic")).toBe(true);
		expect(isGraphicsMode("enhanced")).toBe(true);
		expect(isGraphicsMode("ultra")).toBe(false);
		expect(isGraphicsMode(null)).toBe(false);
		expect(isGraphicsMode(42)).toBe(false);
	});
});
