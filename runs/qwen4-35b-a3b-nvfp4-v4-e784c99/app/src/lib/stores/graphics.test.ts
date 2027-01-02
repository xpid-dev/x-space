/**
 * M5 graphics store — mode derivation, persistence, and the reduced-motion
 * override. The store is module-singleton state, so every case re-imports
 * it after resetting modules (fresh pref/reduced state each time).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GRAPHICS_KEY } from "./persistence";

function installMemoryStorage(backing?: Map<string, string>): Map<string, string> {
	const store = backing ?? new Map<string, string>();
	const shim: Storage = {
		get length() {
			return store.size;
		},
		clear() {
			store.clear();
		},
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		key(index: number) {
			return [...store.keys()][index] ?? null;
		},
		removeItem(key: string) {
			store.delete(key);
		},
		setItem(key: string, value: string) {
			store.set(key, value);
		},
	};
	Object.defineProperty(globalThis, "localStorage", {
		value: shim,
		configurable: true,
		writable: true,
	});
	return store;
}

function installWindow(reduced: boolean): void {
	Object.defineProperty(globalThis, "window", {
		value: {
			matchMedia: () => ({
				matches: reduced,
				addEventListener: () => {},
				removeEventListener: () => {},
			}),
		},
		configurable: true,
		writable: true,
	});
}

async function freshStore() {
	vi.resetModules();
	return import("./graphics.svelte");
}

afterEach(() => {
	vi.resetModules();
	// @ts-expect-error — delete an injected global between cases.
	delete globalThis.window;
	// @ts-expect-error — delete an injected global between cases.
	delete globalThis.localStorage;
});

describe("graphics store (M5)", () => {
	it("boots to the detected default when no preference is stored", async () => {
		installMemoryStorage();
		const { graphics } = await freshStore();
		// Node has no canvas/WebGL: the detected default is Classic.
		expect(graphics.mode).toBe("classic");
		expect(graphics.reducedMotion).toBe(false);
	});

	it("honours a stored enhanced preference even on weak hardware", async () => {
		const backing = installMemoryStorage();
		backing.set(GRAPHICS_KEY, "enhanced");
		const { graphics } = await freshStore();
		expect(graphics.mode).toBe("enhanced");
	});

	it("falls back to the default for corrupt or foreign stored values", async () => {
		const backing = installMemoryStorage();
		backing.set(GRAPHICS_KEY, "ultra-hd");
		const { graphics } = await freshStore();
		expect(graphics.mode).toBe("classic");
	});

	it("toggleGraphics flips, persists, and round-trips the mode", async () => {
		const backing = installMemoryStorage();
		const { graphics, toggleGraphics } = await freshStore();
		expect(graphics.mode).toBe("classic");

		toggleGraphics();
		expect(graphics.mode).toBe("enhanced");
		expect(backing.get(GRAPHICS_KEY)).toBe("enhanced");

		toggleGraphics();
		expect(graphics.mode).toBe("classic");
		expect(backing.get(GRAPHICS_KEY)).toBe("classic");

		// A reload re-reads the persisted preference.
		const reloaded = await freshStore();
		expect(reloaded.graphics.mode).toBe("classic");
	});

	it("forces Classic under reduced motion without clobbering the preference", async () => {
		const backing = installMemoryStorage();
		backing.set(GRAPHICS_KEY, "enhanced");
		installWindow(true);
		const { graphics, toggleGraphics } = await freshStore();
		expect(graphics.mode).toBe("classic");
		expect(graphics.reducedMotion).toBe(true);
		// The stored preference survives the override (restored on OS flip).
		expect(backing.get(GRAPHICS_KEY)).toBe("enhanced");

		toggleGraphics();
		expect(graphics.mode).toBe("classic");
		expect(backing.get(GRAPHICS_KEY)).toBe("classic");
	});
});
