import { describe, expect, test } from "vitest";
import { GRAPHICS_MODE_KEY, readGraphicsMode, writeGraphicsMode } from "./mode";

function fakeStorage(initial?: Record<string, string>) {
	const map = new Map(Object.entries(initial ?? {}));
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
		removeItem: (key: string) => {
			map.delete(key);
		},
		map,
	};
}

describe("graphics mode persistence", () => {
	test("returns null when nothing is stored", () => {
		const storage = fakeStorage();
		expect(readGraphicsMode(storage)).toBeNull();
	});

	test("round-trips classic and enhanced", () => {
		const storage = fakeStorage();
		writeGraphicsMode("classic", storage);
		expect(readGraphicsMode(storage)).toBe("classic");
		writeGraphicsMode("enhanced", storage);
		expect(readGraphicsMode(storage)).toBe("enhanced");
	});

	test("discards a corrupt value and clears the key", () => {
		const storage = fakeStorage({ [GRAPHICS_MODE_KEY]: "ultra-ultra" });
		expect(readGraphicsMode(storage)).toBeNull();
		expect(storage.map.has(GRAPHICS_MODE_KEY)).toBe(false);
	});

	test("write is total — unwritable storage never throws", () => {
		const throwing = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};
		expect(readGraphicsMode(throwing)).toBeNull();
		expect(() => writeGraphicsMode("enhanced", throwing)).not.toThrow();
	});

	test("write refuses an invalid value instead of corrupting the key", () => {
		const storage = fakeStorage();
		writeGraphicsMode("neon" as never, storage); // deliberately invalid at runtime
		expect(storage.map.has(GRAPHICS_MODE_KEY)).toBe(false);
	});
});
