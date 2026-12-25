import { describe, expect, it, vi } from "vitest";
import {
	type CanvasLike,
	type Capabilities,
	canUseEnhanced,
	defaultGraphicsMode,
	detectCapabilities,
	GRAPHICS_KEY,
	loadGraphicsPreference,
	probeCanvasSupport,
	resolveEffectiveMode,
	saveGraphicsPreference,
} from "./graphicsPrefs";
import type { StorageLike } from "./persistence";

const capable: Capabilities = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	hasCanvas2d: true,
	hasWebgl: true,
};

describe("graphics default matrix", () => {
	it("defaults to enhanced only for capable, motion-friendly devices", () => {
		expect(defaultGraphicsMode(capable)).toBe("enhanced");
		expect(defaultGraphicsMode({ ...capable, reducedMotion: true })).toBe("classic");
		expect(defaultGraphicsMode({ ...capable, hasCanvas2d: false })).toBe("classic");
		expect(defaultGraphicsMode({ ...capable, hasWebgl: false })).toBe("classic");
		expect(defaultGraphicsMode({ ...capable, hardwareConcurrency: 3 })).toBe("classic");
		expect(defaultGraphicsMode({ ...capable, hardwareConcurrency: 0 })).toBe("classic");
	});

	it("honors explicit preferences when canvas 2D exists", () => {
		const lowPower: Capabilities = { ...capable, hardwareConcurrency: 2, hasWebgl: false };
		expect(resolveEffectiveMode("enhanced", lowPower)).toBe("enhanced");
		expect(resolveEffectiveMode("classic", capable)).toBe("classic");
	});

	it("reduced motion or missing canvas 2D always forces classic", () => {
		expect(resolveEffectiveMode("enhanced", { ...capable, reducedMotion: true })).toBe("classic");
		expect(resolveEffectiveMode("enhanced", { ...capable, hasCanvas2d: false })).toBe("classic");
		expect(canUseEnhanced({ ...capable, reducedMotion: true })).toBe(false);
		expect(canUseEnhanced({ ...capable, hasCanvas2d: false })).toBe(false);
		expect(canUseEnhanced(capable)).toBe(true);
	});
});

describe("graphics preference persistence", () => {
	function memoryStorage(initial?: string): StorageLike & { data: Map<string, string> } {
		const data = new Map<string, string>();
		if (initial !== undefined) data.set(GRAPHICS_KEY, initial);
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

	it("round-trips both modes", () => {
		const storage = memoryStorage();
		expect(loadGraphicsPreference(storage)).toBeNull();
		expect(saveGraphicsPreference("enhanced", storage)).toBe(true);
		expect(storage.data.get(GRAPHICS_KEY)).toBe("enhanced");
		expect(loadGraphicsPreference(storage)).toBe("enhanced");
		expect(saveGraphicsPreference("classic", storage)).toBe(true);
		expect(loadGraphicsPreference(storage)).toBe("classic");
	});

	it("treats missing, invalid, or throwing storage safely", () => {
		expect(loadGraphicsPreference(null)).toBeNull();
		expect(saveGraphicsPreference("enhanced", null)).toBe(false);
		expect(loadGraphicsPreference(memoryStorage("turbo"))).toBeNull();
		const throwing: StorageLike = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {},
		};
		expect(loadGraphicsPreference(throwing)).toBeNull();
		expect(saveGraphicsPreference("classic", throwing)).toBe(false);
	});
});

describe("capability probing", () => {
	it("releases the WebGL probe context through WEBGL_lose_context", () => {
		const loseContext = vi.fn();
		let created = 0;
		const createCanvas = (): CanvasLike => {
			created += 1;
			const isFirst = created === 1;
			return {
				getContext: (kind) => {
					if (kind === "2d") return isFirst ? {} : null;
					if (kind === "webgl") {
						return {
							getExtension: (name: string) =>
								name === "WEBGL_lose_context" ? { loseContext } : null,
						};
					}
					return null;
				},
			};
		};
		expect(probeCanvasSupport(createCanvas)).toEqual({ hasCanvas2d: true, hasWebgl: true });
		expect(loseContext).toHaveBeenCalledTimes(1);
	});

	it("survives throwing or missing canvases", () => {
		expect(
			probeCanvasSupport(() => ({
				getContext: () => {
					throw new Error("blocked");
				},
			})),
		).toEqual({ hasCanvas2d: false, hasWebgl: false });

		const caps = detectCapabilities({
			reducedMotion: true,
			hardwareConcurrency: 12,
			createCanvas: () => null,
		});
		expect(caps).toEqual({
			reducedMotion: true,
			hardwareConcurrency: 12,
			hasCanvas2d: false,
			hasWebgl: false,
		});
	});
});
