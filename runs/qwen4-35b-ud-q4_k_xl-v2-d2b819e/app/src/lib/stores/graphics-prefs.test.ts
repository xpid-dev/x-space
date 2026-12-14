/**
 * Milestone 5 — Graphics Mode persistence unit tests: stored preferences win
 * over the capability verdict, corrupt values fall back gracefully, and every
 * storage access is safe without a real `localStorage`.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	GRAPHICS_KEY,
	readStoredMode,
	resolveInitialMode,
	writeStoredMode,
} from "./graphics-prefs";

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length(): number {
		return this.map.size;
	}
	clear(): void {
		this.map.clear();
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
}

let storage: MemoryStorage;

beforeEach(() => {
	storage = new MemoryStorage();
	Object.defineProperty(globalThis, "localStorage", {
		value: storage,
		configurable: true,
		writable: true,
	});
});

afterEach(() => {
	delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe("graphics preferences", () => {
	it("reads null when nothing is stored", () => {
		expect(readStoredMode()).toBeNull();
	});

	it("round-trips an explicit choice", () => {
		writeStoredMode("enhanced");
		expect(storage.getItem(GRAPHICS_KEY)).toBe("enhanced");
		expect(readStoredMode()).toBe("enhanced");

		writeStoredMode("classic");
		expect(readStoredMode()).toBe("classic");
	});

	it("treats corrupt or unknown values as absent", () => {
		storage.setItem(GRAPHICS_KEY, "ultra");
		expect(readStoredMode()).toBeNull();
		storage.setItem(GRAPHICS_KEY, "");
		expect(readStoredMode()).toBeNull();
	});

	it("lets a stored preference override the capability verdict", () => {
		// Headless probe defaults to Classic; a stored Enhanced must win.
		writeStoredMode("enhanced");
		expect(resolveInitialMode()).toBe("enhanced");
		writeStoredMode("classic");
		expect(resolveInitialMode()).toBe("classic");
	});

	it("falls back to the capability verdict when nothing is stored", () => {
		expect(resolveInitialMode()).toBe("classic"); // headless probe → Classic
	});

	it("never throws when storage access itself fails", () => {
		Object.defineProperty(globalThis, "localStorage", {
			get() {
				throw new Error("private mode");
			},
			configurable: true,
		});
		expect(readStoredMode()).toBeNull();
		expect(() => writeStoredMode("enhanced")).not.toThrow();
		expect(resolveInitialMode()).toBe("classic");
	});
});
