import { describe, expect, it } from "vitest";
import {
	type DeviceCapabilities,
	detectGraphicsMode,
	isLowPower,
	probeDeviceCapabilities,
} from "./capabilities";

/** A modern laptop-class device unless a test overrides specific signals. */
function device(over: Partial<DeviceCapabilities> = {}): DeviceCapabilities {
	return {
		reducedMotion: false,
		hardwareConcurrency: 8,
		deviceMemory: 8,
		canvas2d: true,
		webgl: true,
		...over,
	};
}

describe("detectGraphicsMode", () => {
	it("defaults to Enhanced Visuals on a capable device", () => {
		expect(detectGraphicsMode(device())).toBe("enhanced");
	});

	it("defaults to Classic HUD while reduced motion is preferred", () => {
		// The full-power case is irrelevant: the motion preference always wins.
		expect(detectGraphicsMode(device({ reducedMotion: true }))).toBe("classic");
	});

	it("defaults to Classic HUD without a working Canvas 2D backend", () => {
		expect(detectGraphicsMode(device({ canvas2d: false }))).toBe("classic");
	});

	it("defaults to Classic HUD on two-core (or fewer) devices", () => {
		expect(detectGraphicsMode(device({ hardwareConcurrency: 2 }))).toBe("classic");
		expect(detectGraphicsMode(device({ hardwareConcurrency: 1 }))).toBe("classic");
	});

	it("defaults to Classic HUD under 4 GiB of RAM", () => {
		expect(detectGraphicsMode(device({ deviceMemory: 2 }))).toBe("classic");
	});

	it("never demotes a device for hidden capability hints (0 = unknown)", () => {
		// Chrome hides deviceMemory and Chrome/Brave randomise hardwareConcurrency —
		// a device that refuses to report is NOT assumed weak.
		expect(detectGraphicsMode(device({ deviceMemory: 0, hardwareConcurrency: 0 }))).toBe(
			"enhanced",
		);
	});

	it("treats a fully-silent platform as low-power (nothing to probe)", () => {
		const silent = device({
			hardwareConcurrency: 0,
			deviceMemory: 0,
			canvas2d: false,
			webgl: false,
		});
		expect(detectGraphicsMode(silent)).toBe("classic");
	});
});

describe("isLowPower", () => {
	it("flags weak cores and weak memory, and never flags unknown hints", () => {
		expect(isLowPower(device({ hardwareConcurrency: 2, deviceMemory: 8 }))).toBe(true);
		expect(isLowPower(device({ hardwareConcurrency: 8, deviceMemory: 2 }))).toBe(true);
		expect(isLowPower(device({ hardwareConcurrency: 8, deviceMemory: 8 }))).toBe(false);
		expect(isLowPower(device({ hardwareConcurrency: 0, deviceMemory: 0 }))).toBe(false);
	});
});

describe("probeDeviceCapabilities", () => {
	it("degrades to an all-unknown device outside a browser", () => {
		// Vitest runs in node, so this probes the non-browser branch…
		const caps = probeDeviceCapabilities();
		if (typeof window === "undefined") {
			expect(caps).toEqual({
				reducedMotion: false,
				hardwareConcurrency: 0,
				deviceMemory: 0,
				canvas2d: false,
				webgl: false,
			});
		} else {
			// …but if a DOM environment ever runs this suite, it must return usable data.
			expect(typeof caps.canvas2d).toBe("boolean");
			expect(detectGraphicsMode(caps)).toMatch(/^(classic|enhanced)$/);
		}
	});
});
