import { afterEach, describe, expect, it, vi } from "vitest";
import {
	defaultMode,
	detectCapabilities,
	MIN_CORES_FOR_ENHANCED,
	prefersReducedMotion,
} from "./capabilities";

/**
 * Capability detection must be deterministic and Node-safe: every probe is
 * typeof-guarded so prerender (Node) and vitest never touch real globals
 * unless a test stubs them.
 */

interface EnvOptions {
	/** true → WebGL context available; null → getContext returns null; omit → no document. */
	webgl?: boolean | null;
	cores?: number;
	reduce?: boolean;
}

function stubEnvironment(options: EnvOptions): void {
	if (options.webgl !== undefined) {
		const context = options.webgl ? {} : null;
		vi.stubGlobal("document", {
			createElement: () => ({ getContext: () => context }),
		});
	}
	vi.stubGlobal("navigator", { hardwareConcurrency: options.cores ?? 1 });
	vi.stubGlobal("window", {
		matchMedia: (query: string) => ({
			matches: query.includes("reduced-motion") ? (options.reduce ?? false) : false,
			addEventListener: () => {},
			removeEventListener: () => {},
		}),
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("detectCapabilities", () => {
	it("is safe in Node (no DOM) and reports a non-capable device", () => {
		const caps = detectCapabilities();
		expect(caps.webgl).toBe(false);
		expect(caps.reduceMotion).toBe(false);
		expect(caps.cores).toBeTypeOf("number");
	});

	it("reports WebGL, cores, and reduced motion from stubbed globals", () => {
		stubEnvironment({ webgl: true, cores: 8, reduce: true });
		expect(detectCapabilities()).toEqual({ webgl: true, cores: 8, reduceMotion: true });
	});

	it("treats a null WebGL context as unsupported", () => {
		stubEnvironment({ webgl: null, cores: 8 });
		expect(detectCapabilities().webgl).toBe(false);
	});
});

describe("prefersReducedMotion", () => {
	it("follows the matchMedia result", () => {
		stubEnvironment({ reduce: true });
		expect(prefersReducedMotion()).toBe(true);
		stubEnvironment({ reduce: false });
		expect(prefersReducedMotion()).toBe(false);
	});
});

describe("defaultMode", () => {
	it("defaults to Classic when the device is not capable", () => {
		stubEnvironment({ webgl: true, cores: MIN_CORES_FOR_ENHANCED - 1 });
		expect(defaultMode()).toBe("classic");
		stubEnvironment({ webgl: null, cores: 16 });
		expect(defaultMode()).toBe("classic");
		stubEnvironment({ webgl: true, cores: 16, reduce: true });
		expect(defaultMode()).toBe("classic");
	});

	it("defaults to Enhanced on a capable, motion-OK device", () => {
		stubEnvironment({ webgl: true, cores: MIN_CORES_FOR_ENHANCED });
		expect(defaultMode()).toBe("enhanced");
		stubEnvironment({ webgl: true, cores: 16 });
		expect(defaultMode()).toBe("enhanced");
	});

	it("defaults to Classic in bare Node (prerender safety)", () => {
		expect(defaultMode()).toBe("classic");
	});
});
