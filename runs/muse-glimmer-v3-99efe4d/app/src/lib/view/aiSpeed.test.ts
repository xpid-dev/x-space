import { describe, expect, it } from "vitest";
import type { StorageLike } from "$lib/stores/persistence";
import { type AiSpeed, delayForSpeed, loadAiSpeed, saveAiSpeed } from "./aiSpeed";

class FakeStorage implements StorageLike {
	data = new Map<string, string>();
	getItem(key: string): string | null {
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.data.set(key, value);
	}
	removeItem(key: string): void {
		this.data.delete(key);
	}
}

describe("delayForSpeed", () => {
	it("paces Normal at 700ms and Fast at 250ms", () => {
		expect(delayForSpeed("normal", false)).toBe(700);
		expect(delayForSpeed("fast", false)).toBe(250);
	});

	it("steps instantly under reduced motion regardless of speed", () => {
		expect(delayForSpeed("normal", true)).toBe(0);
		expect(delayForSpeed("fast", true)).toBe(0);
	});
});

describe("ai speed persistence", () => {
	it("round-trips the stored speed and defaults to normal", () => {
		const storage = new FakeStorage();
		expect(loadAiSpeed(storage)).toBe("normal");
		saveAiSpeed(storage, "fast");
		expect(loadAiSpeed(storage)).toBe("fast");
	});

	it("falls back to normal on corrupt values", () => {
		const storage = new FakeStorage();
		storage.setItem("x-space:ai-speed:v1", "ludicrous");
		expect(loadAiSpeed(storage)).toBe("normal");
	});

	it("never throws on a broken storage backend", () => {
		const broken: StorageLike = {
			getItem: () => {
				throw new Error("boom");
			},
			setItem: () => {
				throw new Error("boom");
			},
			removeItem: () => {},
		};
		expect(loadAiSpeed(broken)).toBe("normal");
		expect(() => saveAiSpeed(broken, "fast" as AiSpeed)).not.toThrow();
	});
});
