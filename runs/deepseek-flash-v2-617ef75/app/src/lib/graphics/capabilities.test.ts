import { describe, expect, it } from "vitest";
import {
	clearStoredGraphicsMode,
	DEFAULT_ASSUMED_CORES,
	detectGraphicsCapabilities,
	GRAPHICS_STORAGE_KEY,
	type GraphicsCapabilities,
	type GraphicsStorage,
	parseGraphicsMode,
	readStoredGraphicsMode,
	recommendGraphicsMode,
	writeStoredGraphicsMode,
} from "./capabilities";

const capable: GraphicsCapabilities = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	canvas2d: true,
	webgl: true,
};

function memoryStorage(initial: Record<string, string> = {}): GraphicsStorage & {
	data: Map<string, string>;
} {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
}

describe("graphics capability recommendation", () => {
	it("picks Enhanced Visuals for a capable device", () => {
		expect(recommendGraphicsMode(capable)).toBe("enhanced");
	});

	it("always falls back to Classic HUD for reduced motion even on powerful hardware", () => {
		expect(recommendGraphicsMode({ ...capable, reducedMotion: true })).toBe("classic");
	});

	it("falls back to Classic HUD when cores, 2D canvas, or WebGL are missing", () => {
		expect(recommendGraphicsMode({ ...capable, hardwareConcurrency: 2 })).toBe("classic");
		expect(recommendGraphicsMode({ ...capable, canvas2d: false })).toBe("classic");
		expect(recommendGraphicsMode({ ...capable, webgl: false })).toBe("classic");
	});

	it("accepts exactly the minimum enhanced core count", () => {
		expect(recommendGraphicsMode({ ...capable, hardwareConcurrency: 4 })).toBe("enhanced");
		expect(recommendGraphicsMode({ ...capable, hardwareConcurrency: 3 })).toBe("classic");
	});
});

describe("capability detection", () => {
	it("normalizes a synthetic probe", () => {
		expect(
			detectGraphicsCapabilities({
				reducedMotion: true,
				hardwareConcurrency: 9.8,
				canvas2d: true,
				webgl: true,
			}),
		).toEqual({
			reducedMotion: true,
			hardwareConcurrency: 9,
			canvas2d: true,
			webgl: true,
		});
	});

	it("uses a sensible default core count when reported cores are unusable", () => {
		const result = detectGraphicsCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 0,
			canvas2d: true,
			webgl: true,
		});
		expect(result.hardwareConcurrency).toBe(DEFAULT_ASSUMED_CORES);
	});

	it("returns a safe Classic-compatible probe on a headless server", () => {
		const result = detectGraphicsCapabilities();
		expect(result.canvas2d).toBe(false);
		expect(result.webgl).toBe(false);
		expect(recommendGraphicsMode(result)).toBe("classic");
	});
});

describe("persisted graphics mode preferences", () => {
	it("parses only known modes", () => {
		expect(parseGraphicsMode("classic")).toBe("classic");
		expect(parseGraphicsMode("enhanced")).toBe("enhanced");
		expect(parseGraphicsMode(null)).toBeNull();
		expect(parseGraphicsMode("ultra")).toBeNull();
	});

	it("writes, reads, and clears the explicit preference", () => {
		const storage = memoryStorage();
		expect(readStoredGraphicsMode(storage)).toBeNull();
		expect(writeStoredGraphicsMode("enhanced", storage)).toBe(true);
		expect(storage.data.get(GRAPHICS_STORAGE_KEY)).toBe("enhanced");
		expect(readStoredGraphicsMode(storage)).toBe("enhanced");
		writeStoredGraphicsMode("classic", storage);
		expect(readStoredGraphicsMode(storage)).toBe("classic");
		clearStoredGraphicsMode(storage);
		expect(storage.data.has(GRAPHICS_STORAGE_KEY)).toBe(false);
	});

	it("removes corrupt stored values instead of throwing", () => {
		const storage = memoryStorage({ [GRAPHICS_STORAGE_KEY]: "{broken" });
		expect(readStoredGraphicsMode(storage)).toBeNull();
		expect(storage.data.has(GRAPHICS_STORAGE_KEY)).toBe(false);
	});

	it("returns safely when storage is unavailable", () => {
		const throwing: GraphicsStorage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
			removeItem: () => {
				throw new Error("blocked");
			},
		};
		expect(readStoredGraphicsMode(throwing)).toBeNull();
		expect(writeStoredGraphicsMode("classic", throwing)).toBe(false);
		expect(() => clearStoredGraphicsMode(throwing)).not.toThrow();
	});
});
