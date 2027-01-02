import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { readSavedGame, SAVE_KEY, type SaveStorage, writeSavedGame } from "$lib/stores/persistence";
import {
	canAnimateGraphics,
	detectGraphicsCapabilities,
	GRAPHICS_KEY,
	isGraphicsMode,
	readGraphicsPreference,
	resolveGraphicsMode,
	writeGraphicsPreference,
} from "./graphics";

class MemoryStorage implements SaveStorage {
	values = new Map<string, string>();
	failGet = false;
	failSet = false;
	getItem(key: string): string | null {
		if (this.failGet) throw new Error("storage unavailable");
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		if (this.failSet) throw new Error("quota exceeded");
		this.values.set(key, value);
	}
	removeItem(key: string): void {
		this.values.delete(key);
	}
}

const capable = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	canvas: true,
	webgl: true,
};

describe("graphics capability resolver", () => {
	it("chooses Enhanced only for a capable normal-motion device by default", () => {
		expect(resolveGraphicsMode(null, capable)).toBe("enhanced");
		expect(resolveGraphicsMode(null, { ...capable, hardwareConcurrency: 4 })).toBe("classic");
		expect(resolveGraphicsMode(null, { ...capable, webgl: false })).toBe("classic");
		expect(resolveGraphicsMode(null, { ...capable, canvas: false })).toBe("classic");
	});

	it("honors an explicit choice without overriding hard capability limits", () => {
		expect(resolveGraphicsMode("classic", capable)).toBe("classic");
		expect(resolveGraphicsMode("enhanced", { ...capable, hardwareConcurrency: 2 })).toBe(
			"enhanced",
		);
		expect(resolveGraphicsMode("enhanced", { ...capable, webgl: false })).toBe("enhanced");
		expect(resolveGraphicsMode("enhanced", { ...capable, reducedMotion: true })).toBe("classic");
		expect(resolveGraphicsMode("enhanced", { ...capable, canvas: false })).toBe("classic");
		expect(canAnimateGraphics(capable)).toBe(true);
		expect(canAnimateGraphics({ ...capable, canvas: false })).toBe(false);
		expect(canAnimateGraphics({ ...capable, reducedMotion: true })).toBe(false);
	});
});

describe("graphics preference storage", () => {
	it("round-trips only the strict enum values", () => {
		const storage = new MemoryStorage();
		expect(writeGraphicsPreference(storage, "enhanced")).toBe(true);
		expect(storage.values.get(GRAPHICS_KEY)).toBe('"enhanced"');
		expect(readGraphicsPreference(storage)).toBe("enhanced");
		expect(writeGraphicsPreference(storage, "classic")).toBe(true);
		expect(readGraphicsPreference(storage)).toBe("classic");
		for (const value of ["enhanced", "classic", "other", "", "true", "1"]) {
			expect(isGraphicsMode(value)).toBe(value === "enhanced" || value === "classic");
		}
		storage.values.set(GRAPHICS_KEY, '"unsupported"');
		expect(readGraphicsPreference(storage)).toBeNull();
		storage.values.set(GRAPHICS_KEY, "not json");
		expect(readGraphicsPreference(storage)).toBeNull();
	});

	it("contains storage failures and remains independent from the game save", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		expect(writeSavedGame(storage, state)).toBe(true);
		const save = storage.values.get(SAVE_KEY);
		expect(writeGraphicsPreference(storage, "enhanced")).toBe(true);
		expect(storage.values.get(SAVE_KEY)).toBe(save);
		expect(readSavedGame(storage)).toEqual({ status: "loaded", state });
		storage.failGet = true;
		expect(readGraphicsPreference(storage)).toBeNull();
		storage.failGet = false;
		storage.failSet = true;
		expect(writeGraphicsPreference(storage, "classic")).toBe(false);
	});
});

describe("browser capability probing", () => {
	it("returns a safe non-browser capability snapshot", () => {
		expect(detectGraphicsCapabilities()).toMatchObject({ canvas: false, webgl: false });
	});
});
