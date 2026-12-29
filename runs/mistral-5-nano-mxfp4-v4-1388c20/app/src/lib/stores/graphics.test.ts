import { describe, expect, it } from "vitest";
import { defaultGraphicsMode, effectiveGraphicsMode, GraphicsController } from "./graphics.svelte";
import type { SettingsStorage } from "./settings";

const capable = { hardwareConcurrency: 8, canvas2d: true, webgl: true };

describe("graphics capability defaults", () => {
	it("defaults capable devices to Enhanced and unknown devices to Classic", () => {
		expect(defaultGraphicsMode(capable, false)).toBe("enhanced-visuals");
		expect(defaultGraphicsMode({ canvas2d: true, webgl: false }, false)).toBe("classic-hud");
		expect(defaultGraphicsMode({ canvas2d: true, webgl: true }, false)).toBe("classic-hud");
		expect(defaultGraphicsMode(capable, true)).toBe("classic-hud");
	});

	it("applies a graphics choice when preference persistence is unavailable", () => {
		const storage: SettingsStorage = {
			getItem: () => null,
			setItem: () => {
				throw new Error("storage blocked");
			},
			removeItem: () => {},
		};
		const controller = new GraphicsController(storage);
		controller.capabilities = capable;
		controller.setMode("enhanced-visuals");
		expect(controller.selectedMode).toBe("enhanced-visuals");
		expect(controller.enhanced).toBe(true);
	});

	it("uses Classic as a hard fallback for reduced motion or missing Canvas", () => {
		expect(effectiveGraphicsMode("enhanced-visuals", capable, true)).toBe("classic-hud");
		expect(effectiveGraphicsMode("enhanced-visuals", { ...capable, canvas2d: false }, false)).toBe(
			"classic-hud",
		);
		expect(effectiveGraphicsMode("classic-hud", capable, false)).toBe("classic-hud");
	});
});
