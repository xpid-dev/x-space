import { describe, expect, it, vi } from "vitest";
import { AudioController } from "./audio.svelte";
import type { SettingsStorage } from "./settings";

describe("audio preferences", () => {
	it("applies mute when preference persistence is unavailable", async () => {
		const storage: SettingsStorage = {
			getItem: () => null,
			setItem: () => {
				throw new Error("storage blocked");
			},
			removeItem: () => {},
		};
		const controller = new AudioController(storage);
		const setMuted = vi.spyOn(controller.player, "setMuted");
		controller.toggle();
		expect(controller.muted).toBe(true);
		expect(setMuted).toHaveBeenCalledWith(true);
		setMuted.mockRestore();
		await controller.dispose();
	});
});
