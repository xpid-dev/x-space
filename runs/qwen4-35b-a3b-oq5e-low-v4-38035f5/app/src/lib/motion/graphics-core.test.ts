/**
 * M5 graphics-capability tests — the pure detection matrix (reduced motion,
 * hardware concurrency, WebGL), SSR/degradation guards, and the persisted
 * graphics preference contract (round-trip + drop-on-corrupt, parity with the
 * match-save semantics). Node environment: storage/MQ are installed as shims.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GRAPHICS_KEY, loadGraphics, saveGraphics } from "$lib/stores/persistence";
import {
	detectDefault,
	type GraphicsEnvironment,
	probeWebGL,
	readGraphicsEnvironment,
	resolveInitialMode,
} from "./graphics-core";

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length(): number {
		return this.map.size;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	clear(): void {
		this.map.clear();
	}
}

function installStorage(): MemoryStorage {
	const storage = new MemoryStorage();
	(globalThis as unknown as { window: { localStorage: Storage } }).window = {
		localStorage: storage,
	};
	return storage;
}

beforeEach(() => {
	installStorage();
});

afterEach(() => {
	delete (globalThis as unknown as { window?: unknown }).window;
});

function env(overrides: Partial<GraphicsEnvironment> = {}): GraphicsEnvironment {
	return {
		reducedMotion: false,
		hardwareConcurrency: 8,
		webgl: true,
		...overrides,
	};
}

describe("detectDefault", () => {
	it("forces Classic under prefers-reduced-motion regardless of hardware", () => {
		expect(detectDefault(env({ reducedMotion: true }))).toBe("classic");
	});

	it("selects Enhanced when cores and WebGL are both capable", () => {
		expect(detectDefault(env())).toBe("enhanced");
	});

	it("treats unknown hardware concurrency as capable", () => {
		expect(detectDefault(env({ hardwareConcurrency: undefined }))).toBe("enhanced");
	});

	it("drops to Classic on weak CPUs or missing WebGL", () => {
		expect(detectDefault(env({ hardwareConcurrency: 2 }))).toBe("classic");
		expect(detectDefault(env({ hardwareConcurrency: 3 }))).toBe("classic");
		expect(detectDefault(env({ hardwareConcurrency: 4 }))).toBe("enhanced");
		expect(detectDefault(env({ webgl: false }))).toBe("classic");
		expect(detectDefault(env({ webgl: false, hardwareConcurrency: 2 }))).toBe("classic");
	});
});

describe("environment guards (node/SSR)", () => {
	it("probeWebGL degrades to false without a document", () => {
		expect(probeWebGL()).toBe(false);
	});

	it("readGraphicsEnvironment degrades to a safe classic-leaning snapshot", () => {
		// SSR branch: no window at all (the beforeEach shim is removed for this).
		delete (globalThis as unknown as { window?: unknown }).window;
		const snapshot = readGraphicsEnvironment();
		expect(snapshot.reducedMotion).toBe(false);
		expect(snapshot.webgl).toBe(false);
	});

	it("resolveInitialMode falls back to Classic with no stored preference and no DOM", () => {
		delete (globalThis as unknown as { window?: unknown }).window;
		expect(resolveInitialMode()).toBe("classic");
	});
});

describe("graphics preference persistence", () => {
	it("round-trips both modes", () => {
		expect(loadGraphics()).toBeNull();
		saveGraphics("enhanced");
		expect(loadGraphics()).toBe("enhanced");
		saveGraphics("classic");
		expect(loadGraphics()).toBe("classic");
	});

	it("drops corrupt or unknown values (key removed) and returns null", () => {
		const storage = installStorage();
		storage.setItem(GRAPHICS_KEY, "ultra");
		expect(loadGraphics()).toBeNull();
		expect(storage.getItem(GRAPHICS_KEY)).toBeNull();

		storage.setItem(GRAPHICS_KEY, "");
		expect(loadGraphics()).toBeNull();
		expect(storage.getItem(GRAPHICS_KEY)).toBeNull();
	});

	it("resolveInitialMode prefers the stored preference over detection", () => {
		saveGraphics("classic");
		expect(resolveInitialMode()).toBe("classic");
	});
});
