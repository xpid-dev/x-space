/**
 * AI Speed — persisted pacing preference for AI Pilot seats.
 */

import { describe, expect, test } from "vitest";
import { AI_SPEED_DELAYS, AI_SPEED_KEY, readAiSpeed, writeAiSpeed } from "./ai-speed";

function memStorage() {
	const map = new Map<string, string>();
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
	};
}

describe("readAiSpeed", () => {
	test("absent key returns null (caller falls back to default)", () => {
		expect(readAiSpeed(memStorage())).toBeNull();
	});

	test("valid values round-trip", () => {
		const storage = memStorage();
		writeAiSpeed("fast", storage);
		expect(readAiSpeed(storage)).toBe("fast");
		writeAiSpeed("normal", storage);
		expect(readAiSpeed(storage)).toBe("normal");
	});

	test("corrupt values are discarded and never partially honored", () => {
		const storage = memStorage();
		storage.setItem(AI_SPEED_KEY, "turbo");
		expect(readAiSpeed(storage)).toBeNull();
		expect(storage.map.has(AI_SPEED_KEY)).toBe(false);
	});
});

describe("AI speed delays", () => {
	test("both speeds have positive delays (pacing only, no game input)", () => {
		expect(AI_SPEED_DELAYS.normal).toBeGreaterThan(0);
		expect(AI_SPEED_DELAYS.fast).toBeGreaterThan(0);
		expect(AI_SPEED_DELAYS.fast).toBeLessThan(AI_SPEED_DELAYS.normal);
	});
});
