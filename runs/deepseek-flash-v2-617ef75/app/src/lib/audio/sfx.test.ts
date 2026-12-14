import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe("Web Audio SFX safety and mute preference", () => {
	it("no-ops safely in a headless environment without Web Audio", async () => {
		const sfx = await import("./sfx");
		expect(sfx.isAudioMuted()).toBe(false);
		expect(() => sfx.unlockAudio()).not.toThrow();
		expect(() => sfx.playDiceRattle()).not.toThrow();
		expect(() => sfx.playShipStep(3)).not.toThrow();
		expect(() => sfx.playWormholeWarp()).not.toThrow();
		expect(() => sfx.playBlackHoleRumble()).not.toThrow();
		expect(() => sfx.playCreditChime()).not.toThrow();
		expect(() => sfx.playOutpostBuild()).not.toThrow();
		const cleanup = sfx.installAudioUnlock();
		expect(typeof cleanup).toBe("function");
		expect(() => cleanup()).not.toThrow();
		expect(() => sfx.setAudioMuted(true)).not.toThrow();
		expect(sfx.isAudioMuted()).toBe(true);
	});

	it("persists mute under the explicit key and restores it on reload", async () => {
		const data = new Map<string, string>();
		const addEventListener = vi.fn();
		const removeEventListener = vi.fn();
		vi.stubGlobal("window", {
			localStorage: {
				getItem: (key: string) => data.get(key) ?? null,
				setItem: (key: string, value: string) => data.set(key, value),
				removeItem: (key: string) => data.delete(key),
			},
			addEventListener,
			removeEventListener,
		});

		let sfx = await import("./sfx");
		expect(sfx.isAudioMuted()).toBe(false);

		const cleanup = sfx.installAudioUnlock();
		expect(addEventListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), {
			capture: true,
		});
		expect(addEventListener).toHaveBeenCalledWith("keydown", expect.any(Function), {
			capture: true,
		});
		cleanup();
		expect(removeEventListener).toHaveBeenCalledTimes(2);

		sfx.setAudioMuted(true);
		expect(data.get("space-monopoly:mute:v1")).toBe("1");
		sfx.setAudioMuted(false);
		expect(data.get("space-monopoly:mute:v1")).toBe("0");

		sfx.setAudioMuted(true);
		vi.resetModules();
		sfx = await import("./sfx");
		expect(sfx.isAudioMuted()).toBe(true);
		sfx.setAudioMuted(false);
	});
});
