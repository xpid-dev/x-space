import { describe, expect, it } from "vitest";
import {
	loadSettings,
	SETTINGS_KEY,
	type SettingsStorage,
	saveSettings,
	updateSettings,
} from "./settings";

class MemoryStorage implements SettingsStorage {
	readonly values = new Map<string, string>();
	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}
	removeItem(key: string): void {
		this.values.delete(key);
	}
}

describe("independent settings preferences", () => {
	it("preserves graphics when audio changes and vice versa", () => {
		const storage = new MemoryStorage();
		expect(
			saveSettings({ schemaVersion: 1, muted: true, graphicsMode: "enhanced-visuals" }, storage),
		).toBe(true);
		expect(updateSettings({ muted: false }, storage)).toBe(true);
		expect(loadSettings(storage)).toEqual({
			schemaVersion: 1,
			muted: false,
			aiSpeed: "normal",
			graphicsMode: "enhanced-visuals",
		});
		expect(updateSettings({ graphicsMode: "classic-hud" }, storage)).toBe(true);
		expect(loadSettings(storage).muted).toBe(false);
		expect(loadSettings(storage).graphicsMode).toBe("classic-hud");
	});

	it("falls back per field without discarding a valid sibling", () => {
		const storage = new MemoryStorage();
		storage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ schemaVersion: 1, muted: "bad", graphicsMode: "enhanced-visuals" }),
		);
		expect(loadSettings(storage)).toEqual({
			schemaVersion: 1,
			muted: false,
			aiSpeed: "normal",
			graphicsMode: "enhanced-visuals",
		});
		storage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ schemaVersion: 1, muted: true, graphicsMode: "bad" }),
		);
		expect(loadSettings(storage)).toEqual({ schemaVersion: 1, muted: true, aiSpeed: "normal" });
	});

	it("persists AI Speed without losing sibling preferences", () => {
		const storage = new MemoryStorage();
		expect(saveSettings({ schemaVersion: 1, muted: true, aiSpeed: "fast" }, storage)).toBe(true);
		expect(updateSettings({ graphicsMode: "enhanced-visuals" }, storage)).toBe(true);
		expect(loadSettings(storage)).toEqual({
			schemaVersion: 1,
			muted: true,
			graphicsMode: "enhanced-visuals",
			aiSpeed: "fast",
		});
	});

	it("fails closed on read errors and incompatible schemas", () => {
		const storage = new MemoryStorage();
		storage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ schemaVersion: 999, muted: true, aiSpeed: "fast" }),
		);
		expect(loadSettings(storage).muted).toBe(false);
		expect(updateSettings({ aiSpeed: "fast" }, storage)).toBe(false);
		storage.getItem = () => {
			throw new Error("read blocked");
		};
		expect(updateSettings({ muted: true }, storage)).toBe(false);
	});

	it("detects silently dropped settings writes", () => {
		const storage = new MemoryStorage();
		expect(saveSettings({ schemaVersion: 1, muted: true }, storage)).toBe(true);
		storage.setItem = () => {};
		expect(updateSettings({ muted: false }, storage)).toBe(false);
		expect(loadSettings(storage).muted).toBe(true);
	});

	it("keeps legacy settings valid and tolerates failed writes", () => {
		const storage = new MemoryStorage();
		storage.setItem(SETTINGS_KEY, JSON.stringify({ schemaVersion: 1, muted: true }));
		expect(loadSettings(storage)).toEqual({ schemaVersion: 1, muted: true, aiSpeed: "normal" });
		storage.setItem = () => {
			throw new Error("blocked");
		};
		expect(updateSettings({ graphicsMode: "enhanced-visuals" }, storage)).toBe(false);
	});
});
