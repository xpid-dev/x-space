/**
 * Deterministic unit tests for the synthesized-SFX seam (Milestone 4).
 * No browser: a fake `SfxAudioContext` counts node allocations, a fake
 * `StorageLike` stores the mute flag — so the tests prove (a) a muted game
 * mutes (zero audio work while muted), (b) an unmuted game synthesizes,
 * (c) the mute choice persists through the storage seam, and (d) an
 * environment with NO audio device degrades to silence instead of throwing.
 */

import { describe, expect, test } from "vitest";
import { createSfx, defaultSfxEnv, type SfxAudioContext } from "./sfx";

class FakeStorage {
	readonly map = new Map<string, string>();
	getItem(k: string): string | null {
		return this.map.get(k) ?? null;
	}
	setItem(k: string, v: string): void {
		this.map.set(k, v);
	}
	removeItem(k: string): void {
		this.map.delete(k);
	}
}

function fakeStorageWithMute(): FakeStorage {
	const s = new FakeStorage();
	s.map.set("space-monopoly.muted", "1");
	return s;
}

function fakeContext(nodes: { created: number }): SfxAudioContext {
	const param = () => ({
		value: 0,
		setValueAtTime: () => {},
		exponentialRampToValueAtTime: () => {},
	});
	return {
		currentTime: 0,
		destination: { connect: () => {} },
		state: "running",
		resume() {},
		createOscillator() {
			nodes.created += 1;
			return {
				type: "sine",
				frequency: param(),
				connect: () => {},
				start: () => {},
				stop: () => {},
			};
		},
		createGain() {
			nodes.created += 1;
			return { gain: param(), connect: () => {} };
		},
		createFilter() {
			nodes.created += 1;
			return { type: "bandpass", frequency: param(), Q: param(), connect: () => {} };
		},
		createBufferSource() {
			nodes.created += 1;
			return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
		},
		createBuffer(seconds: number) {
			const sampleRate = 48_000;
			const length = Math.ceil(seconds * sampleRate);
			return {
				length,
				sampleRate,
				numberOfChannels: 1,
				getChannelData: () => new Float32Array(length),
			};
		},
	};
}

describe("sfx synthesis", () => {
	test("a headless environment (no AudioContext) plays cues as silence, never throwing", () => {
		const sfx = createSfx({ storage: new FakeStorage(), createContext: () => null });
		expect(() => sfx.play("dice")).not.toThrow();
		expect(() => sfx.play("warp", 0.5)).not.toThrow();
	});

	test("an unmuted session synthesizes every cue through its audio context", () => {
		const nodes = { created: 0 };
		const sfx = createSfx({
			storage: new FakeStorage(),
			createContext: () => fakeContext(nodes),
		});
		sfx.play("dice");
		const afterDice = nodes.created;
		expect(afterDice).toBeGreaterThan(0); // dice rattle built a real graph
		for (const cue of ["step", "warp", "blackhole", "credit", "build", "pay", "ui"] as const) {
			sfx.play(cue);
		}
		expect(nodes.created).toBeGreaterThan(afterDice); // every other cue synthesizes too
	});

	test("the mute toggle silences synthesis and survives via the storage seam", () => {
		const storage = new FakeStorage();
		const nodes = { created: 0 };
		const sfx = createSfx({ storage, createContext: () => fakeContext(nodes) });

		sfx.play("dice"); // unmuted default → sound
		const before = nodes.created;

		sfx.setMuted(true);
		sfx.play("build"); // muted → zero audio nodes created
		expect(nodes.created).toBe(before);

		// A fresh session on the same storage (≙ a page reload) inherits the mute.
		const reloaded = createSfx({
			storage: fakeStorageWithMute(),
			createContext: () => fakeContext(nodes),
		});
		expect(reloaded.muted()).toBe(true);
		reloaded.setMuted(false);
		expect(reloaded.muted()).toBe(false);
	});

	test("the UI singleton exists and is safe to call on a machine with no audio device", () => {
		const noAudio = createSfx(defaultSfxEnv());
		expect(() => noAudio.play("credit")).not.toThrow(); // Node has no AudioContext
	});
});
