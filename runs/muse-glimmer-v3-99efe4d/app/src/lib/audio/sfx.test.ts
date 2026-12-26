import { beforeEach, describe, expect, it } from "vitest";
import {
	__resetAudioForTests,
	__setSfxStorage,
	isMuted,
	playBlackHole,
	playBuild,
	playCredits,
	playDice,
	playStep,
	playWarp,
	setMuted,
	toggleMuted,
	unlockAudio,
} from "./sfx";

class FakeStorage {
	data = new Map<string, string>();
	getItem(key: string): string | null {
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.data.set(key, value);
	}
	removeItem(key: string): void {
		this.data.delete(key);
	}
}

describe("sfx safety", () => {
	beforeEach(() => {
		__resetAudioForTests();
		__setSfxStorage(new FakeStorage());
	});

	it("is node-safe: unlock and every play* are no-ops without Web Audio", () => {
		expect(() => unlockAudio()).not.toThrow();
		expect(() => {
			playDice();
			playStep(2);
			playWarp();
			playBlackHole();
			playCredits();
			playBuild();
		}).not.toThrow();
	});

	it("persists mute through the injected storage", () => {
		expect(isMuted()).toBe(false);
		setMuted(true);
		expect(isMuted()).toBe(true);
		__resetAudioForTests();
		expect(isMuted()).toBe(true); // reloaded from storage, not memory
		setMuted(false);
		__resetAudioForTests();
		expect(isMuted()).toBe(false);
	});

	it("toggle flips and returns the new state", () => {
		expect(toggleMuted()).toBe(true);
		expect(toggleMuted()).toBe(false);
	});

	it("play* calls while muted never throw", () => {
		setMuted(true);
		expect(() => playDice()).not.toThrow();
		expect(() => playWarp()).not.toThrow();
	});
});
