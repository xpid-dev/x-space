import { get } from "svelte/store";
import { describe, expect, it } from "vitest";
import { createGraphicsStore, GRAPHICS_KEY } from "./graphics";

function fakeStorage(seed: Record<string, string> = {}) {
	const map = new Map(Object.entries(seed));
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		map,
	};
}

describe("graphics store", () => {
	it("falls back to the detected default and persists explicit choices", () => {
		const storage = fakeStorage();
		const store = createGraphicsStore({ storage, defaultMode: "enhanced", supportsEnhanced: true });
		expect(get(store).storedMode).toBe("enhanced");
		expect(get(store.effectiveMode)).toBe("enhanced");
		store.setMode("classic");
		expect(storage.map.get(GRAPHICS_KEY)).toBe("classic");
		expect(get(createGraphicsStore({ storage, supportsEnhanced: true })).storedMode).toBe(
			"classic",
		);
	});
	it("validates stored values and tolerates hostile storage", () => {
		expect(
			get(
				createGraphicsStore({
					storage: fakeStorage({ [GRAPHICS_KEY]: "ultra" }),
					defaultMode: "enhanced",
				}),
			).storedMode,
		).toBe("enhanced");
		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		const store = createGraphicsStore({
			storage: hostile,
			defaultMode: "enhanced",
			supportsEnhanced: true,
		});
		expect(() => store.setMode("classic")).not.toThrow();
		expect(get(store).storedMode).toBe("classic");
	});
	it("forces classic under reduced motion but preserves the stored preference", () => {
		const storage = fakeStorage({ [GRAPHICS_KEY]: "enhanced" });
		const store = createGraphicsStore({ storage, supportsEnhanced: true });
		expect(get(store.effectiveMode)).toBe("enhanced");
		store.setEnvironment({ reducedMotion: true });
		expect(get(store.effectiveMode)).toBe("classic");
		expect(get(store).storedMode).toBe("enhanced");
		store.setEnvironment({ reducedMotion: false });
		expect(get(store.effectiveMode)).toBe("enhanced");
	});
	it("forces classic when enhanced is unsupported", () => {
		const store = createGraphicsStore({ storage: fakeStorage({ [GRAPHICS_KEY]: "enhanced" }) });
		expect(get(store.effectiveMode)).toBe("classic");
	});
	it("never writes to storage on creation (no clobbering a valid preference)", () => {
		const storage = fakeStorage({ [GRAPHICS_KEY]: "enhanced" });
		createGraphicsStore({ storage, defaultMode: "classic" });
		expect(storage.map.get(GRAPHICS_KEY)).toBe("enhanced");
	});
});
