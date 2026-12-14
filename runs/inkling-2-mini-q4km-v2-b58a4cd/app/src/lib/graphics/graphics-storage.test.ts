/**
 * Persisted Graphics Mode — parsing and storage edge cases.
 */
import { describe, expect, it } from "vitest";
import {
	GRAPHICS_KEY,
	type ModeStorage,
	parseGraphicsMode,
	readStoredGraphicsMode,
	writeStoredGraphicsMode,
} from "./graphics-storage";

/** In-memory Storage stand-in — no DOM required. */
function fakeStorage(
	initial: Record<string, string> = {},
): ModeStorage & { data: Map<string, string> } {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem(key) {
			return data.has(key) ? (data.get(key) as string) : null;
		},
		setItem(key, value) {
			data.set(key, value);
		},
	};
}

describe("parseGraphicsMode", () => {
	it("accepts only the two known modes", () => {
		expect(parseGraphicsMode("classic")).toBe("classic");
		expect(parseGraphicsMode("enhanced")).toBe("enhanced");
	});

	it("rejects anything else (corrupt or hand-edited payloads)", () => {
		expect(parseGraphicsMode(null)).toBeNull();
		expect(parseGraphicsMode("")).toBeNull();
		expect(parseGraphicsMode("High")).toBeNull();
		expect(parseGraphicsMode("enhanced; alert(1)")).toBeNull();
		expect(parseGraphicsMode("classic ")).toBeNull();
	});
});

describe("graphics mode storage", () => {
	it("round-trips a stored mode", () => {
		const store = fakeStorage();
		writeStoredGraphicsMode("enhanced", store);
		expect(readStoredGraphicsMode(store)).toBe("enhanced");

		writeStoredGraphicsMode("classic", store);
		expect(readStoredGraphicsMode(store)).toBe("classic");
	});

	it("returns null when nothing is stored", () => {
		expect(readStoredGraphicsMode(fakeStorage())).toBeNull();
	});

	it("treats a corrupt stored value as absent", () => {
		const store = fakeStorage({ [GRAPHICS_KEY]: "turbo-extreme" });
		expect(readStoredGraphicsMode(store)).toBeNull();
	});

	it("survives storage that throws", () => {
		const hostile: ModeStorage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		expect(readStoredGraphicsMode(hostile)).toBeNull();
		expect(() => writeStoredGraphicsMode("enhanced", hostile)).not.toThrow();
	});

	it("is a no-op when storage is missing", () => {
		expect(readStoredGraphicsMode(null)).toBeNull();
		expect(() => writeStoredGraphicsMode("enhanced", null)).not.toThrow();
	});
});
