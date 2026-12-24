import { describe, expect, it } from "vitest";
import { game } from "$lib/stores/game.svelte";
import {
	type CapabilityEnv,
	createGraphicsStore,
	detectDefaultGraphics,
	type GraphicsHost,
	type GraphicsMode,
} from "./graphics.svelte";
import {
	GRAPHICS_KEY,
	loadGraphics,
	parseGraphicsMode,
	SAVE_KEY,
	type StorageLike,
	writeGraphics,
} from "./persistence";

/** In-memory StorageLike fake — the unit-test seam for persistence. */
function fakeStorage(): StorageLike & { dump(): Record<string, string> } {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
		dump: () => Object.fromEntries(map),
	};
}

/** A configurable host — the unit-test seam for the graphics store. */
function fakeHost(options: { env?: Partial<CapabilityEnv>; mode?: GraphicsMode | null } = {}) {
	const writes: GraphicsMode[] = [];
	const env: CapabilityEnv = {
		reducedMotion: false,
		canvas2d: true,
		webgl: true,
		hardwareConcurrency: 8,
		...options.env,
	};
	let mode = options.mode ?? null;
	let watcher: ((reduced: boolean) => void) | null = null;
	const host: GraphicsHost = {
		readMode: () => mode,
		writeMode: (next) => {
			writes.push(next);
			mode = next;
		},
		capabilities: () => env,
		watchReducedMotion: (onChange) => {
			watcher = onChange;
			return () => {
				watcher = null;
			};
		},
	};
	return { host, writes, fireReducedMotion: (reduced: boolean) => watcher?.(reduced) };
}

describe("detectDefaultGraphics — capability matrix", () => {
	const capable: CapabilityEnv = {
		reducedMotion: false,
		canvas2d: true,
		webgl: true,
		hardwareConcurrency: 8,
	};

	it("reduced motion outranks everything — Classic", () => {
		expect(detectDefaultGraphics({ ...capable, reducedMotion: true })).toBe("classic");
	});

	it("no 2D canvas — Classic (the backdrop cannot render)", () => {
		expect(detectDefaultGraphics({ ...capable, canvas2d: false, webgl: false })).toBe("classic");
	});

	it("low cores without WebGL — Classic", () => {
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: 2, webgl: false })).toBe(
			"classic",
		);
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: 3, webgl: false })).toBe(
			"classic",
		);
	});

	it("low cores with WebGL — Enhanced (the GPU stack vouches)", () => {
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: 2, webgl: true })).toBe(
			"enhanced",
		);
	});

	it("four or more cores — Enhanced regardless of WebGL", () => {
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: 4 })).toBe("enhanced");
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: 16, webgl: false })).toBe(
			"enhanced",
		);
	});

	it("unknown core count — Enhanced (canvas + no evidence against)", () => {
		expect(detectDefaultGraphics({ ...capable, hardwareConcurrency: undefined })).toBe("enhanced");
	});
});

describe("graphics persistence — x-space/graphics/v1", () => {
	it("round-trips both modes under the dedicated key", () => {
		const storage = fakeStorage();
		writeGraphics(storage, "enhanced");
		writeGraphics(storage, "classic");
		expect(loadGraphics(storage)).toBe("classic");
		expect(storage.dump()[GRAPHICS_KEY]).toBe("classic");
		expect(storage.dump()[SAVE_KEY]).toBeUndefined(); // never touches the save
	});

	it("rejects corrupt, stale, and missing values as null", () => {
		const storage = fakeStorage();
		expect(loadGraphics(storage)).toBeNull();
		storage.setItem(GRAPHICS_KEY, "ultra");
		expect(loadGraphics(storage)).toBeNull();
		storage.setItem(GRAPHICS_KEY, "");
		expect(loadGraphics(storage)).toBeNull();
		expect(parseGraphicsMode(null)).toBeNull();
		expect(parseGraphicsMode("Classic")).toBeNull(); // case-sensitive contract
		expect(parseGraphicsMode("enhanced")).toBe("enhanced");
	});

	it("survives a null storage and a throwing storage", () => {
		expect(loadGraphics(null)).toBeNull();
		writeGraphics(null, "enhanced"); // no-op, never throws
		const hostile: StorageLike = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {},
		};
		expect(loadGraphics(hostile)).toBeNull();
		writeGraphics(hostile, "classic"); // swallowed
	});
});

describe("graphics store — mode, toggle, and reduced motion", () => {
	it("falls back to capability detection when no preference is stored", () => {
		const { host } = fakeHost({ mode: null, env: { hardwareConcurrency: 2, webgl: false } });
		expect(createGraphicsStore(host).mode).toBe("classic");
		const capable = fakeHost({ mode: null });
		expect(createGraphicsStore(capable.host).mode).toBe("enhanced");
	});

	it("a stored preference outranks capability detection", () => {
		const { host } = fakeHost({ mode: "classic", env: { hardwareConcurrency: 16 } });
		expect(createGraphicsStore(host).mode).toBe("classic");
	});

	it("toggle flips the mode and persists every flip", () => {
		const { host, writes } = fakeHost({ mode: "classic" });
		const store = createGraphicsStore(host);
		store.toggle();
		expect(store.mode).toBe("enhanced");
		expect(store.effective).toBe("enhanced");
		store.toggle();
		expect(store.mode).toBe("classic");
		expect(writes).toEqual(["enhanced", "classic"]);
	});

	it("prefers-reduced-motion collapses Enhanced to Classic — live", () => {
		const { host, fireReducedMotion } = fakeHost({ mode: "enhanced" });
		const store = createGraphicsStore(host);
		expect(store.effective).toBe("enhanced");
		fireReducedMotion(true);
		expect(store.reducedMotion).toBe(true);
		expect(store.effective).toBe("classic"); // user choice intact underneath
		fireReducedMotion(false);
		expect(store.effective).toBe("enhanced");
	});

	it("reduced motion at init defaults the store to Classic", () => {
		const { host } = fakeHost({ mode: null, env: { reducedMotion: true } });
		const store = createGraphicsStore(host);
		expect(store.mode).toBe("classic");
		expect(store.effective).toBe("classic");
	});

	it("toggling graphics never touches the match (no state loss)", () => {
		game.start(2);
		const stateBefore = game.state;
		const logBefore = game.log;
		const { host } = fakeHost({ mode: "classic" });
		const store = createGraphicsStore(host);
		store.toggle();
		store.toggle();
		expect(game.state).toBe(stateBefore); // same reference — untouched
		expect(game.log).toBe(logBefore);
		expect(game.animations).toBe(0);
	});
});
