import { describe, expect, it } from "vitest";
import { type Capabilities, GraphicsStore } from "./graphics.svelte";
import { GRAPHICS_KEY } from "./graphicsPrefs";
import type { StorageLike } from "./persistence";

function memoryStorage(initial?: string): StorageLike {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(GRAPHICS_KEY, initial);
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
}

const capable: Capabilities = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	hasCanvas2d: true,
	hasWebgl: true,
};

describe("graphics store", () => {
	it("persists toggles and switches effective mode without touching anything else", () => {
		const storage = memoryStorage();
		const store = new GraphicsStore({
			capabilities: capable,
			storage,
			watchReducedMotion: () => () => {},
		});
		expect(store.effectiveMode).toBe("enhanced");
		store.toggle();
		expect(store.effectiveMode).toBe("classic");
		expect(storage.getItem(GRAPHICS_KEY)).toBe("classic");
		store.toggle();
		expect(store.effectiveMode).toBe("enhanced");
		expect(storage.getItem(GRAPHICS_KEY)).toBe("enhanced");
	});

	it("reduced motion overrides a stored enhanced preference live", () => {
		let notify = (_reduced: boolean) => {};
		const store = new GraphicsStore({
			capabilities: capable,
			storage: memoryStorage("enhanced"),
			watchReducedMotion: (onChange) => {
				notify = onChange;
				return () => {
					notify = () => {};
				};
			},
		});
		expect(store.effectiveMode).toBe("enhanced");
		const detach = store.attach();
		expect(store.effectiveMode).toBe("enhanced");
		notify(true);
		expect(store.reducedMotion).toBe(true);
		expect(store.effectiveMode).toBe("classic");
		expect(store.canEnhance).toBe(false);
		store.toggle();
		expect(store.effectiveMode).toBe("classic");
		expect(store.stored).toBe("enhanced");
		notify(false);
		expect(store.effectiveMode).toBe("enhanced");
		expect(store.canEnhance).toBe(true);
		detach();
		notify(true);
		expect(store.reducedMotion).toBe(false);
	});

	it("initializes synchronously and attach is idempotent", () => {
		let watchCalls = 0;
		const store = new GraphicsStore({
			capabilities: capable,
			storage: memoryStorage(),
			watchReducedMotion: () => {
				watchCalls += 1;
				return () => {};
			},
		});
		expect(store.effectiveMode).toBe("enhanced");
		const first = store.attach();
		const second = store.attach();
		expect(watchCalls).toBe(1);
		second();
		first();
		const third = store.attach();
		expect(watchCalls).toBe(2);
		third();
	});
});
