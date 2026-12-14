import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

function stubBrowser(options: {
	reducedMotion: boolean;
	hardwareConcurrency: number;
	canvas2d?: boolean;
	webgl?: boolean;
}) {
	const stored = new Map<string, string>();
	let mediaListener: (() => void) | null = null;
	let matches = options.reducedMotion;
	const mediaQuery = {
		get matches() {
			return matches;
		},
		addEventListener: (_event: string, listener: () => void) => {
			mediaListener = listener;
		},
		removeEventListener: () => {
			mediaListener = null;
		},
	};
	const localStorage = {
		getItem: (key: string) => stored.get(key) ?? null,
		setItem: (key: string, value: string) => {
			stored.set(key, value);
		},
		removeItem: (key: string) => {
			stored.delete(key);
		},
	};
	vi.stubGlobal("window", {
		localStorage,
		matchMedia: () => mediaQuery,
		devicePixelRatio: 1,
	});
	vi.stubGlobal("navigator", { hardwareConcurrency: options.hardwareConcurrency });
	vi.stubGlobal("document", {
		createElement: () => ({
			getContext: (type: string) => {
				if (type === "2d") return options.canvas2d === false ? null : {};
				if (type === "webgl2") return options.webgl === false ? null : null;
				if (type === "webgl") {
					return options.webgl === false
						? null
						: { getExtension: () => ({ loseContext: () => {} }) };
				}
				return null;
			},
		}),
	});
	return {
		stored,
		localStorage,
		setReducedMotion(next: boolean) {
			matches = next;
			mediaListener?.();
		},
	};
}

describe("graphics store", () => {
	it("defaults to Enhanced Visuals on capable hardware and persists explicit toggles", async () => {
		const env = stubBrowser({ reducedMotion: false, hardwareConcurrency: 8 });
		const { graphicsStore } = await import("./graphicsStore.svelte");
		expect(graphicsStore.recommended).toBe("enhanced");
		expect(graphicsStore.effectiveMode).toBe("enhanced");
		expect(graphicsStore.isEnhanced).toBe(true);

		expect(graphicsStore.setMode("classic")).toBe(true);
		expect(graphicsStore.effectiveMode).toBe("classic");
		expect(env.stored.get("space-monopoly:graphics:v1")).toBe("classic");
		graphicsStore.toggle();
		expect(graphicsStore.effectiveMode).toBe("enhanced");
		expect(env.stored.get("space-monopoly:graphics:v1")).toBe("enhanced");
	});

	it("forces Classic HUD under reduced motion even when Enhanced was saved", async () => {
		const env = stubBrowser({ reducedMotion: true, hardwareConcurrency: 8 });
		env.stored.set("space-monopoly:graphics:v1", "enhanced");
		const { graphicsStore } = await import("./graphicsStore.svelte");
		expect(graphicsStore.reducedMotion).toBe(true);
		expect(graphicsStore.effectiveMode).toBe("classic");
		expect(graphicsStore.isEnhanced).toBe(false);
		expect(graphicsStore.setMode("enhanced")).toBe(false);
		expect(graphicsStore.effectiveMode).toBe("classic");
	});

	it("reacts to live prefers-reduced-motion changes and cleans up the listener", async () => {
		const env = stubBrowser({ reducedMotion: false, hardwareConcurrency: 8 });
		const { graphicsStore } = await import("./graphicsStore.svelte");
		graphicsStore.setMode("enhanced");
		const cleanup = graphicsStore.init();
		expect(graphicsStore.effectiveMode).toBe("enhanced");

		env.setReducedMotion(true);
		expect(graphicsStore.effectiveMode).toBe("classic");

		env.setReducedMotion(false);
		expect(graphicsStore.effectiveMode).toBe("enhanced");

		expect(() => cleanup()).not.toThrow();
		env.setReducedMotion(true);
		expect(graphicsStore.effectiveMode).toBe("enhanced");
	});

	it("recommends Classic HUD on low-core or non-WebGL devices", async () => {
		stubBrowser({ reducedMotion: false, hardwareConcurrency: 2, webgl: true });
		let module = await import("./graphicsStore.svelte");
		expect(module.graphicsStore.effectiveMode).toBe("classic");

		vi.resetModules();
		stubBrowser({ reducedMotion: false, hardwareConcurrency: 8, webgl: false });
		module = await import("./graphicsStore.svelte");
		expect(module.graphicsStore.effectiveMode).toBe("classic");
	});
});
