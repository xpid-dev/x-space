import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import type { DeviceCapabilities } from "./capabilities";
import { GRAPHICS_KEY, type GraphicsEnv, GraphicsSettings } from "./graphics.svelte";
import { loadSave, SAVE_KEY, type StorageLike, writeSave } from "./persistence";

/** Deterministic in-memory StorageLike (headless environments have no localStorage). */
class FakeStorage implements StorageLike {
	#map = new Map<string, string>();

	getItem(key: string): string | null {
		return this.#map.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.#map.set(key, value);
	}

	removeItem(key: string): void {
		this.#map.delete(key);
	}

	has(key: string): boolean {
		return this.#map.has(key);
	}
}

const LAPTOP: DeviceCapabilities = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	deviceMemory: 8,
	canvas2d: true,
	webgl: true,
};

const WEAK_TABLET: DeviceCapabilities = {
	reducedMotion: false,
	hardwareConcurrency: 2,
	deviceMemory: 2,
	canvas2d: true,
	webgl: false,
};

const REDUCED_MOTION: DeviceCapabilities = { ...LAPTOP, reducedMotion: true };

function env(caps: DeviceCapabilities, storage: StorageLike | null = null): GraphicsEnv {
	return { storage, caps };
}

describe("GraphicsSettings defaults", () => {
	it("auto-detects Enhanced Visuals on a capable device", () => {
		const settings = new GraphicsSettings(env(LAPTOP, new FakeStorage()));
		expect(settings.mode).toBe("enhanced");
		expect(settings.enhanced).toBe(true);
	});

	it("auto-detects Classic HUD on low-power devices (cores + RAM budget)", () => {
		const settings = new GraphicsSettings(env(WEAK_TABLET, new FakeStorage()));
		expect(settings.mode).toBe("classic");
		expect(settings.enhanced).toBe(false);
		expect(settings.weak).toBe(true);
	});

	it("starts on Classic HUD when a reduced-motion preference is active", () => {
		const settings = new GraphicsSettings(env(REDUCED_MOTION, new FakeStorage()));
		expect(settings.mode).toBe("classic");
		expect(settings.enhanced).toBe(false);
	});

	it("keeps heavy animation off even when Enhanced is chosen on a reduced-motion device", () => {
		const storage = new FakeStorage();
		storage.setItem(GRAPHICS_KEY, JSON.stringify({ version: 1, mode: "enhanced" }));
		const settings = new GraphicsSettings(env(REDUCED_MOTION, storage));
		// The choice is remembered…
		expect(settings.mode).toBe("enhanced");
		// …but `prefers-reduced-motion` vetoes the animated layer while it is on.
		expect(settings.enhanced).toBe(false);
		settings.destroy();
	});

	it("works without any storage seam at all (locked-down browsers)", () => {
		const settings = new GraphicsSettings(env(LAPTOP, null));
		expect(settings.mode).toBe("enhanced");
		settings.setMode("classic");
		expect(settings.mode).toBe("classic"); // persists nowhere, but still applies
	});
});

describe("GraphicsSettings persistence", () => {
	it("round-trips a manual choice through the versioned slot", () => {
		const storage = new FakeStorage();
		const first = new GraphicsSettings(env(LAPTOP, storage));
		first.setMode("classic");
		expect(storage.getItem(GRAPHICS_KEY)).toBe('{"version":1,"mode":"classic"}');

		// A fresh "page load" on the same storage honours the saved choice…
		const reloaded = new GraphicsSettings(env(LAPTOP, storage));
		expect(reloaded.mode).toBe("classic");
	});

	it("restores a saved Enhanced choice on a weak device", () => {
		const storage = new FakeStorage();
		storage.setItem(GRAPHICS_KEY, JSON.stringify({ version: 1, mode: "enhanced" }));
		const settings = new GraphicsSettings(env(WEAK_TABLET, storage));
		// An explicit player choice outranks the auto-detected weak-device default.
		expect(settings.mode).toBe("enhanced");
	});

	it("rejects corrupt or foreign-version payloads instead of trusting them", () => {
		const storage = new FakeStorage();
		storage.setItem(GRAPHICS_KEY, "not json {{{");
		const corrupt = new GraphicsSettings(env(LAPTOP, storage));
		expect(corrupt.mode).toBe("enhanced"); // fell back to the detected default…
		expect(storage.has(GRAPHICS_KEY)).toBe(false); // …and deleted the junk slot

		storage.setItem(GRAPHICS_KEY, JSON.stringify({ version: 99, mode: "classic" }));
		const foreign = new GraphicsSettings(env(LAPTOP, storage));
		expect(foreign.mode).toBe("enhanced");
		expect(storage.has(GRAPHICS_KEY)).toBe(false);
	});
});

describe("GraphicsSettings independence from game state", () => {
	it("toggling the graphics mode never mutates the match or its autosave", () => {
		const storage = new FakeStorage();
		const game = createGame(2, { rng: () => 0.5 });
		writeSave(storage, game);

		const settings = new GraphicsSettings(env(LAPTOP, storage));
		settings.setMode("classic");
		settings.setMode("enhanced");

		// The engine snapshot is byte-identical and reloadable after toggling…
		const restored = loadSave(storage);
		expect(restored).not.toBeNull();
		expect(restored?.game).toEqual(game);
		// …and only display settings were ever written (game slot stays one slot away).
		expect(storage.has(SAVE_KEY)).toBe(true);
	});

	it("tracks the live rAF loops a canvas layer registers", () => {
		const settings = new GraphicsSettings(env(LAPTOP, new FakeStorage()));
		expect(settings.activeLoops()).toBe(0);
		const a = settings.nextLoopId();
		const b = settings.nextLoopId();
		settings.startLoop(a);
		settings.startLoop(b);
		expect(settings.activeLoops()).toBe(2);
		settings.stopLoop(a);
		settings.stopLoop(b);
		expect(settings.activeLoops()).toBe(0);
		settings.destroy();
	});
});
