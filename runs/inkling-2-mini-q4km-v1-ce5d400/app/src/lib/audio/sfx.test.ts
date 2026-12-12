import { afterEach, describe, expect, it, vi } from "vitest";
import {
	isMuted,
	playBlackHole,
	playBuild,
	playClick,
	playCredits,
	playDice,
	playShipSteps,
	playWarp,
	setMuted,
	toggleMute,
} from "./sfx";

/**
 * The audio module must be safe without a DOM (node test env): all playback
 * functions silently no-op, and the mute persistence round-trips through a
 * stubbed localStorage.
 */
describe("sfx audio synthesis", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("is not muted by default", () => {
		expect(isMuted()).toBe(false);
	});

	it("round-trips the mute preference through localStorage", () => {
		const store = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v),
			removeItem: (k: string) => void store.delete(k),
		});

		expect(isMuted()).toBe(false);
		expect(toggleMute()).toBe(true);
		expect(isMuted()).toBe(true);
		expect(toggleMute()).toBe(false);
		expect(isMuted()).toBe(false);

		setMuted(true);
		expect(isMuted()).toBe(true);
		setMuted(false);
		expect(isMuted()).toBe(false);
	});

	it("never throws, even without a browser environment", () => {
		expect(() => {
			playDice();
			playShipSteps(4);
			playWarp();
			playBlackHole();
			playCredits();
			playBuild();
			playClick();
		}).not.toThrow();
	});

	it("is a no-op while muted", () => {
		const store = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v),
			removeItem: (k: string) => void store.delete(k),
		});
		setMuted(true);
		expect(isMuted()).toBe(true);
		expect(() => playDice()).not.toThrow();
	});
});
