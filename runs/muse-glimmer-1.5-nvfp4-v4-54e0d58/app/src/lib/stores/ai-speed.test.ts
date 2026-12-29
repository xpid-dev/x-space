import { get } from "svelte/store";
import { describe, expect, it } from "vitest";
import { AI_SPEED_KEY, aiDelayMs, createAiSpeedStore } from "./ai-speed";

function fakeStorage(seed: Record<string, string> = {}) {
	const map = new Map(Object.entries(seed));
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		map,
	};
}

describe("ai-speed store", () => {
	it("defaults to normal and persists explicit choices", () => {
		const storage = fakeStorage();
		const store = createAiSpeedStore({ storage });
		expect(get(store)).toBe("normal");
		store.setSpeed("fast");
		expect(storage.map.get(AI_SPEED_KEY)).toBe("fast");
		expect(get(createAiSpeedStore({ storage }))).toBe("fast");
	});

	it("falls back on corrupt values and tolerates hostile storage", () => {
		expect(get(createAiSpeedStore({ storage: fakeStorage({ [AI_SPEED_KEY]: "ludicrous" }) }))).toBe(
			"normal",
		);
		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		const store = createAiSpeedStore({ storage: hostile });
		expect(() => store.setSpeed("fast")).not.toThrow();
		expect(get(store)).toBe("fast");
	});

	it("never writes on creation", () => {
		const storage = fakeStorage({ [AI_SPEED_KEY]: "fast" });
		createAiSpeedStore({ storage, defaultSpeed: "normal" });
		expect(storage.map.get(AI_SPEED_KEY)).toBe("fast");
	});
});

describe("aiDelayMs", () => {
	it("uses the speed delay, but reduced motion is always instant", () => {
		expect(aiDelayMs("normal", false)).toBe(700);
		expect(aiDelayMs("fast", false)).toBe(200);
		expect(aiDelayMs("normal", true)).toBe(0);
		expect(aiDelayMs("fast", true)).toBe(0);
	});
});
