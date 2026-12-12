import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENHANCED_MIN_CPU,
	GRAPHICS_MODE_KEY,
	type GraphicCapabilities,
	type GraphicsMode,
	loadStoredGraphicsMode,
	persistGraphicsMode,
	readGraphicsMode,
	resolveGraphicsMode,
	type StorageLike,
	shouldDefaultToEnhanced,
} from "./graphics";

const CAPABLE: GraphicCapabilities = {
	prefersReducedMotion: false,
	hardwareConcurrency: 8,
	webgl: true,
};

function makeStorage(initial: Record<string, string> = {}): StorageLike & {
	map: Map<string, string>;
} {
	const map = new Map(Object.entries(initial));
	return {
		map,
		getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
		setItem: (key, value) => {
			map.set(key, value);
		},
	};
}

describe("shouldDefaultToEnhanced", () => {
	it("defaults to Enhanced Visuals on a capable device", () => {
		expect(shouldDefaultToEnhanced(CAPABLE)).toBe(true);
	});

	it("never defaults to Enhanced Visuals under prefers-reduced-motion", () => {
		expect(shouldDefaultToEnhanced({ ...CAPABLE, prefersReducedMotion: true })).toBe(false);
	});

	it("never defaults to Enhanced Visuals below the CPU floor", () => {
		expect(
			shouldDefaultToEnhanced({
				...CAPABLE,
				hardwareConcurrency: ENHANCED_MIN_CPU - 1,
			}),
		).toBe(false);
	});

	it("never defaults to Enhanced Visuals without WebGL", () => {
		expect(shouldDefaultToEnhanced({ ...CAPABLE, webgl: false })).toBe(false);
	});

	it("defaults to Enhanced Visuals exactly at the CPU floor", () => {
		expect(
			shouldDefaultToEnhanced({
				...CAPABLE,
				hardwareConcurrency: ENHANCED_MIN_CPU,
			}),
		).toBe(true);
	});
});

describe("resolveGraphicsMode", () => {
	it("lets a stored explicit choice win over the capability default", () => {
		expect(resolveGraphicsMode(CAPABLE, "classic")).toBe("classic");
		expect(
			resolveGraphicsMode(
				{ prefersReducedMotion: true, hardwareConcurrency: 2, webgl: false },
				"enhanced",
			),
		).toBe("enhanced");
	});

	it("falls back to the capability default when nothing is stored", () => {
		expect(resolveGraphicsMode(CAPABLE, null)).toBe("enhanced");
		expect(
			resolveGraphicsMode(
				{ prefersReducedMotion: true, hardwareConcurrency: 8, webgl: true },
				null,
			),
		).toBe("classic");
	});

	it("ignores an invalid stored value and falls back to the default", () => {
		expect(resolveGraphicsMode(CAPABLE, "turbo" as GraphicsMode)).toBe("enhanced");
	});
});

describe("loadStoredGraphicsMode", () => {
	it("returns a valid stored mode", () => {
		expect(loadStoredGraphicsMode(makeStorage({ [GRAPHICS_MODE_KEY]: "enhanced" }))).toBe(
			"enhanced",
		);
		expect(loadStoredGraphicsMode(makeStorage({ [GRAPHICS_MODE_KEY]: "classic" }))).toBe("classic");
	});

	it("returns null for a missing or invalid stored value", () => {
		expect(loadStoredGraphicsMode(makeStorage())).toBeNull();
		expect(loadStoredGraphicsMode(makeStorage({ [GRAPHICS_MODE_KEY]: "turbo" }))).toBeNull();
		expect(loadStoredGraphicsMode(makeStorage({ [GRAPHICS_MODE_KEY]: "" }))).toBeNull();
	});

	it("returns null instead of throwing when storage is unavailable", () => {
		const throwing: StorageLike = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {},
		};
		expect(loadStoredGraphicsMode(throwing)).toBeNull();
	});

	it("returns null in node/SSR (no window)", () => {
		expect(loadStoredGraphicsMode(null)).toBeNull();
	});
});

describe("persistGraphicsMode", () => {
	it("round-trips the mode through storage", () => {
		const storage = makeStorage();
		persistGraphicsMode("enhanced", storage);
		expect(loadStoredGraphicsMode(storage)).toBe("enhanced");
		persistGraphicsMode("classic", storage);
		expect(loadStoredGraphicsMode(storage)).toBe("classic");
	});

	it("swallows storage failures", () => {
		const throwing: StorageLike = {
			getItem: () => null,
			setItem: () => {
				throw new Error("quota exceeded");
			},
		};
		expect(() => persistGraphicsMode("enhanced", throwing)).not.toThrow();
	});
});

describe("readGraphicsMode", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", makeStorage());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("defaults to classic in a DOM-less environment", () => {
		// No window/document/navigator — detection must fail safe.
		expect(readGraphicsMode()).toBe("classic");
	});

	it("respects a stored stored preference in a DOM-less environment", () => {
		vi.stubGlobal("localStorage", makeStorage({ [GRAPHICS_MODE_KEY]: "enhanced" }));
		expect(readGraphicsMode()).toBe("enhanced");
	});
});
