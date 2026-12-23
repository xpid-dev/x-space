/**
 * Graphics mode unit tests (M5): the capability truth table, the preference
 * persistence round-trip + corrupt decay, and the store's reduced-motion
 * state model — all with injected fakes, no window, no timers.
 */
import { describe, expect, it, vi } from "vitest";
import {
	detectGraphicsDefault,
	type GraphicsCapabilityEnv,
	isGraphicsMode,
	MIN_CORES_FOR_ENHANCED,
} from "./graphics";
import { createGraphicsStore, type GraphicsStoreDeps } from "./graphics.svelte";
import {
	GRAPHICS_KEY,
	type KeyValueStorage,
	loadGraphicsMode,
	persistGraphicsMode,
	SAVE_KEY,
} from "./persistence";

/** In-memory KeyValueStorage fake (same shape as the persistence suite's). */
function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage {
	const map = new Map(Object.entries(initial));
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
	};
}

/** A fully capable environment — the one case that earns Enhanced Visuals. */
function capableEnv(overrides: Partial<GraphicsCapabilityEnv> = {}): GraphicsCapabilityEnv {
	return {
		reducedMotion: false,
		hardwareConcurrency: 8,
		webgl: true,
		canvas2d: true,
		...overrides,
	};
}

describe("detectGraphicsDefault", () => {
	it("returns enhanced for a fully capable environment", () => {
		expect(detectGraphicsDefault(capableEnv())).toBe("enhanced");
	});

	it("forces classic when reduced motion is on, however capable the hardware", () => {
		expect(detectGraphicsDefault(capableEnv({ reducedMotion: true }))).toBe("classic");
	});

	it("forces classic below the cores threshold and allows it at the threshold", () => {
		expect(detectGraphicsDefault(capableEnv({ hardwareConcurrency: 2 }))).toBe("classic");
		expect(
			detectGraphicsDefault(capableEnv({ hardwareConcurrency: MIN_CORES_FOR_ENHANCED - 1 })),
		).toBe("classic");
		expect(detectGraphicsDefault(capableEnv({ hardwareConcurrency: MIN_CORES_FOR_ENHANCED }))).toBe(
			"enhanced",
		);
	});

	it("forces classic when NEITHER canvas context exists", () => {
		expect(detectGraphicsDefault(capableEnv({ webgl: false, canvas2d: false }))).toBe("classic");
	});

	it("still allows enhanced with 2D canvas alone (the backdrop's real requirement)", () => {
		expect(detectGraphicsDefault(capableEnv({ webgl: false, canvas2d: true }))).toBe("enhanced");
		expect(detectGraphicsDefault(capableEnv({ webgl: true, canvas2d: false }))).toBe("enhanced");
	});
});

describe("isGraphicsMode", () => {
	it("accepts exactly the two mode strings", () => {
		expect(isGraphicsMode("classic")).toBe(true);
		expect(isGraphicsMode("enhanced")).toBe(true);
		expect(isGraphicsMode("turbo")).toBe(false);
		expect(isGraphicsMode(null)).toBe(false);
		expect(isGraphicsMode(1)).toBe(false);
	});
});

describe("graphics preference persistence", () => {
	it("round-trips a persisted mode", () => {
		const storage = fakeStorage();
		persistGraphicsMode("enhanced", storage);
		expect(loadGraphicsMode(storage)).toBe("enhanced");
		persistGraphicsMode("classic", storage);
		expect(loadGraphicsMode(storage)).toBe("classic");
	});

	it("decays corrupt or missing values to null (capability default applies)", () => {
		expect(loadGraphicsMode(fakeStorage())).toBeNull();
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "turbo" }))).toBeNull();
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "" }))).toBeNull();
	});

	it("writes under the versioned M5 key, never the match save key", () => {
		const storage = fakeStorage();
		persistGraphicsMode("enhanced", storage);
		expect(storage.getItem(GRAPHICS_KEY)).toBe("enhanced");
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});
});

/** Fake deps for the store factory; RM watcher callbacks are captured. */
function fakeDeps(
	overrides: Partial<GraphicsStoreDeps> & { initialReducedMotion?: () => boolean } = {},
): GraphicsStoreDeps & {
	fireReducedMotion(reduced: boolean): void;
	disposed: () => boolean;
} {
	let rmListener: ((reduced: boolean) => void) | null = null;
	let disposed = false;
	const deps: GraphicsStoreDeps = {
		loadPreference: () => null,
		persistPreference: () => undefined,
		detectDefault: () => "enhanced",
		initialReducedMotion: () => false,
		watchReducedMotion: (onChange) => {
			rmListener = onChange;
			return () => {
				disposed = true;
				rmListener = null;
			};
		},
		...overrides,
	};
	return {
		...deps,
		fireReducedMotion: (reduced: boolean) => rmListener?.(reduced),
		disposed: () => disposed,
	};
}

describe("graphics store", () => {
	it("falls back to the capability default when no preference is stored", () => {
		const store = createGraphicsStore(fakeDeps({ detectDefault: () => "enhanced" }));
		expect(store.preference).toBeNull();
		expect(store.mode).toBe("enhanced");
		store.dispose();

		const classicStore = createGraphicsStore(fakeDeps({ detectDefault: () => "classic" }));
		expect(classicStore.mode).toBe("classic");
		classicStore.dispose();
	});

	it("prefers a stored preference over the capability default", () => {
		const store = createGraphicsStore(
			fakeDeps({ loadPreference: () => "classic", detectDefault: () => "enhanced" }),
		);
		expect(store.mode).toBe("classic");
		expect(store.preference).toBe("classic");
		store.dispose();
	});

	it("setMode persists and flips the effective mode", () => {
		const persisted: string[] = [];
		const store = createGraphicsStore(
			fakeDeps({
				detectDefault: () => "classic",
				persistPreference: (mode) => persisted.push(mode),
			}),
		);
		store.setMode("enhanced");
		expect(store.mode).toBe("enhanced");
		expect(persisted).toEqual(["enhanced"]);
		store.toggle();
		expect(store.mode).toBe("classic");
		expect(persisted).toEqual(["enhanced", "classic"]);
		store.dispose();
	});

	it("forces classic under reduced motion while RETAINING the preference", () => {
		const persisted: string[] = [];
		const store = createGraphicsStore(
			fakeDeps({
				loadPreference: () => "enhanced",
				initialReducedMotion: () => true,
				persistPreference: (mode) => persisted.push(mode),
			}),
		);
		// Effective mode is classic; the stored preference survives untouched.
		expect(store.mode).toBe("classic");
		expect(store.preference).toBe("enhanced");
		expect(store.toggleDisabled).toBe(true);
		// A toggle while RM is on only rewrites the retained preference —
		// it can never resurrect heavy animation under RM.
		store.setMode("classic");
		expect(store.mode).toBe("classic");
		expect(persisted).toEqual(["classic"]);
		store.dispose();
	});

	it("demotes and promotes live when reduced motion flips", () => {
		const deps = fakeDeps({ loadPreference: () => "enhanced" });
		const store = createGraphicsStore(deps);
		expect(store.mode).toBe("enhanced");
		deps.fireReducedMotion(true);
		expect(store.mode).toBe("classic");
		expect(store.reducedMotion).toBe(true);
		deps.fireReducedMotion(false);
		// The retained preference returns the moment RM switches off.
		expect(store.mode).toBe("enhanced");
		expect(store.reducedMotion).toBe(false);
		store.dispose();
	});

	it("dispose detaches the reduced-motion watcher", () => {
		const deps = fakeDeps();
		const store = createGraphicsStore(deps);
		store.dispose();
		expect(deps.disposed()).toBe(true);
		// A late RM event after dispose must not throw or resurrect state.
		deps.fireReducedMotion(true);
		expect(store.reducedMotion).toBe(false);
	});

	it("never touches the match save when the preference changes", () => {
		const storage = fakeStorage();
		persistGraphicsMode("classic", storage);
		const store = createGraphicsStore(
			fakeDeps({
				loadPreference: () => loadGraphicsMode(storage),
				persistPreference: (mode) => persistGraphicsMode(mode, storage),
			}),
		);
		store.setMode("enhanced");
		expect(loadGraphicsMode(storage)).toBe("enhanced");
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		store.dispose();
	});

	it("detects the default exactly once per store (capability is stable)", () => {
		const detect = vi.fn(() => "enhanced" as const);
		const store = createGraphicsStore(fakeDeps({ detectDefault: detect }));
		store.setMode("classic");
		expect(store.detectedDefault).toBe("enhanced");
		expect(detect).toHaveBeenCalledTimes(1);
		store.dispose();
	});
});
