import { describe, expect, it } from "vitest";
import type { StorageLike } from "$lib/stores/persistence";
import {
	type CapabilityReport,
	decideDefaultMode,
	GRAPHICS_KEY,
	loadGraphicsMode,
	probeCapabilities,
	saveGraphicsMode,
} from "./graphics";

function fakeStorage(
	initial: Record<string, string> = {},
): StorageLike & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		},
		removeItem: (key) => {
			delete data[key];
		},
	};
}

const capable: CapabilityReport = {
	reducedMotion: false,
	hardwareConcurrency: 8,
	canvas2d: true,
	webgl: true,
};

describe("decideDefaultMode", () => {
	it("defaults to enhanced on a capable device", () => {
		expect(decideDefaultMode(capable)).toBe("enhanced");
		expect(decideDefaultMode({ ...capable, hardwareConcurrency: 2 })).toBe("enhanced");
	});

	it("reduced motion always wins, even when capable", () => {
		expect(decideDefaultMode({ ...capable, reducedMotion: true })).toBe("classic");
	});

	it("no 2D canvas context falls back to classic", () => {
		expect(decideDefaultMode({ ...capable, canvas2d: false })).toBe("classic");
	});

	it("fewer than 2 cores (or unknown) falls back to classic", () => {
		expect(decideDefaultMode({ ...capable, hardwareConcurrency: 1 })).toBe("classic");
		expect(decideDefaultMode({ ...capable, hardwareConcurrency: 0 })).toBe("classic");
		expect(decideDefaultMode({ ...capable, hardwareConcurrency: undefined })).toBe("classic");
	});

	it("WebGL absence alone does not disable enhanced (2D renderer)", () => {
		expect(decideDefaultMode({ ...capable, webgl: false })).toBe("enhanced");
	});
});

describe("loadGraphicsMode / saveGraphicsMode", () => {
	it("stored preference wins over the detected default", () => {
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "classic" }), "enhanced", false)).toBe(
			"classic",
		);
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "enhanced" }), "classic", false)).toBe(
			"enhanced",
		);
	});

	it("reduced motion overrides a stored enhanced preference", () => {
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "enhanced" }), "enhanced", true)).toBe(
			"classic",
		);
	});

	it("absent or corrupt values fall back to the detected default", () => {
		expect(loadGraphicsMode(fakeStorage(), "enhanced", false)).toBe("enhanced");
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "ultra" }), "classic", false)).toBe(
			"classic",
		);
		expect(loadGraphicsMode(fakeStorage({ [GRAPHICS_KEY]: "" }), "enhanced", false)).toBe(
			"enhanced",
		);
	});

	it("round-trips through storage", () => {
		const storage = fakeStorage();
		saveGraphicsMode(storage, "enhanced");
		expect(storage.data[GRAPHICS_KEY]).toBe("enhanced");
		expect(loadGraphicsMode(storage, "classic", false)).toBe("enhanced");
	});

	it("throwing storage never crashes load or save", () => {
		const broken: StorageLike = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {},
		};
		expect(loadGraphicsMode(broken, "enhanced", false)).toBe("enhanced");
		expect(() => saveGraphicsMode(broken, "classic")).not.toThrow();
	});
});

describe("probeCapabilities", () => {
	it("reports 2D and WebGL context availability", () => {
		const report = probeCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 4,
			createCanvas: () => ({ getContext: (kind) => (kind === "2d" ? {} : null) }),
		});
		expect(report).toEqual({
			reducedMotion: false,
			hardwareConcurrency: 4,
			canvas2d: true,
			webgl: false,
		});
	});

	// HTML spec: a canvas is bound to the first context mode successfully
	// requested from it; a later request for a different mode returns null.
	// A factory mock must model that binding, or it masks the shared-canvas
	// probe bug (probing 2d first made webgl always report false).
	function singleModeCanvasFactory(supported: Record<string, boolean>) {
		let calls = 0;
		const createCanvas = () => {
			calls += 1;
			let bound: string | null = null;
			return {
				getContext: (kind: string) => {
					if (bound !== null && bound !== kind) return null;
					if (!supported[kind]) return null;
					bound = kind;
					return {};
				},
			};
		};
		return { createCanvas, calls: () => calls };
	}

	it("probes each context mode on a fresh canvas (single-mode binding)", () => {
		const { createCanvas, calls } = singleModeCanvasFactory({
			"2d": true,
			webgl2: true,
			webgl: true,
		});
		const report = probeCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 4,
			createCanvas,
		});
		expect(report.canvas2d).toBe(true);
		expect(report.webgl).toBe(true);
		// 2d + webgl2, each on its own canvas (webgl short-circuited).
		expect(calls()).toBe(2);
	});

	it("falls back from webgl2 to webgl, each on a fresh canvas", () => {
		const { createCanvas, calls } = singleModeCanvasFactory({
			"2d": true,
			webgl2: false,
			webgl: true,
		});
		const report = probeCapabilities({
			reducedMotion: false,
			hardwareConcurrency: 4,
			createCanvas,
		});
		expect(report.webgl).toBe(true);
		expect(calls()).toBe(3);
	});

	it("a null context or throwing factory counts as unsupported", () => {
		expect(
			probeCapabilities({
				reducedMotion: true,
				hardwareConcurrency: undefined,
				createCanvas: () => ({ getContext: () => null }),
			}).canvas2d,
		).toBe(false);
		expect(
			probeCapabilities({
				reducedMotion: false,
				hardwareConcurrency: 8,
				createCanvas: () => {
					throw new Error("no canvas");
				},
			}).webgl,
		).toBe(false);
		expect(
			probeCapabilities({
				reducedMotion: false,
				hardwareConcurrency: 8,
				createCanvas: () => null,
			}).canvas2d,
		).toBe(false);
	});
});
