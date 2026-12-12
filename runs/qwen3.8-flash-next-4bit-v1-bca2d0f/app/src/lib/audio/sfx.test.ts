import { describe, expect, it } from "vitest";
import type { Movement } from "$lib/engine/types";
import {
	createAudioHub,
	dealSounds,
	flightSounds,
	isMuted,
	MemoryStorage,
	MUTE_KEY,
	writeMuted,
} from "./sfx";

/** A flight long enough to exercise every branch of `flightSounds`. */
function flight(overrides: Partial<Movement> = {}): Movement {
	return {
		start: 0,
		position: 12,
		backwards: false,
		stride: 12,
		warpFrom: null,
		warpTo: null,
		wrapped: false,
		grant: 0,
		hop: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
		...overrides,
	};
}

/** The smallest thing that can pass for an `AudioContext` in a Node run. */
function fakeAudioContext(state = "running"): { ctx: AudioContext; calls: string[] } {
	const calls: string[] = [];
	const node = () => ({
		connect: () => undefined,
		start: () => undefined,
		stop: () => undefined,
		gain: {
			value: 0,
			setValueAtTime: () => undefined,
			exponentialRampToValueAtTime: () => undefined,
		},
		frequency: {
			value: 0,
			setValueAtTime: () => undefined,
			exponentialRampToValueAtTime: () => undefined,
		},
		Q: { value: 0 },
		type: "lowpass",
		buffer: null,
		loop: false,
	});

	const ctx = {
		sampleRate: 44_100,
		currentTime: 0,
		state: state,
		destination: node(),
		resume: () => {
			calls.push("resume");
			return Promise.resolve();
		},
		createBuffer: () => ({ getChannelData: () => new Float32Array(64) }),
		createGain: () => {
			calls.push("gain");
			return node();
		},
		createOscillator: () => {
			calls.push("osc");
			return node();
		},
		createBufferSource: () => {
			calls.push("source");
			return node();
		},
		createBiquadFilter: () => {
			calls.push("filter");
			return node();
		},
	};

	return { ctx: ctx as unknown as AudioContext, calls };
}

describe("flightSounds", () => {
	it("maps a trapped, motionless ship onto the Event Horizon rumble", () => {
		expect(flightSounds(null, true)).toEqual(["hole"]);
		expect(flightSounds(null, false)).toEqual([]);
	});

	it("starts every flown cascade with the dice and the step blips", () => {
		const short = flight({ stride: 2, position: 2, hop: [1, 2] });
		expect(flightSounds(short)).toEqual(["dice", "step", "step"]);
	});

	it("caps the step blips so a warp cascade never turns into static", () => {
		const warped = flight({
			warpFrom: 21,
			warpTo: 7,
			hop: Array.from({ length: 26 }, (_, i) => (21 + i) % 28),
		});
		const sounds = flightSounds(warped);

		expect(sounds[0]).toBe("dice");
		expect(sounds.filter((sound) => sound === "step")).toHaveLength(6);
		expect(sounds).toContain("warp");
	});

	it("quotes the places a flight actually touched", () => {
		expect(flightSounds(flight({ position: 14, hop: [1, 2] }))).toEqual([
			"dice",
			"step",
			"step",
			"hole",
		]);
		expect(flightSounds(flight({ grant: 200, hop: [1] }))).toEqual(["dice", "step", "credit"]);
	});
});

describe("dealSounds", () => {
	it("picks one chime for money and one build ping for Outposts", () => {
		expect(dealSounds("purchase")).toEqual(["credit"]);
		expect(dealSounds("takeover")).toEqual(["credit"]);
		expect(dealSounds("liquidation")).toEqual(["credit"]);
		expect(dealSounds("build")).toEqual(["build"]);
	});
});

describe("createAudioHub", () => {
	it("stays silent and never throws without an AudioContext", () => {
		const hub = createAudioHub({ storage: new MemoryStorage() });

		expect(() => {
			hub.play("dice");
			hub.sequence(["warp", "hole"]);
		}).not.toThrow();
		expect(hub.muted()).toBe(false);
	});

	it("synthesises through the injected AudioContext while unmuted", () => {
		const audio = fakeAudioContext();
		const hub = createAudioHub({ storage: new MemoryStorage(), context: () => audio.ctx });

		hub.play("step");
		expect(audio.calls).toContain("gain");
		expect(audio.calls).toContain("osc");

		// And wakes a parked (suspended) context before scheduling anything.
		const parked = fakeAudioContext("suspended");
		const parkedHub = createAudioHub({ storage: new MemoryStorage(), context: () => parked.ctx });
		parkedHub.play("dice");
		expect(parked.calls).toContain("resume");
	});

	it("refuses to schedule a single node while muted", () => {
		const audio = fakeAudioContext();
		const hub = createAudioHub({ storage: new MemoryStorage(), context: () => audio.ctx });

		hub.setMuted(true);
		hub.sequence(["dice", "step", "warp"]);

		expect(audio.calls).toEqual([]);
	});

	it("persists the mute switch through storage", () => {
		const storage = new MemoryStorage();

		expect(isMuted(storage)).toBe(false);
		writeMuted(true, storage);
		expect(storage.getItem(MUTE_KEY)).toBe("1");

		const second = createAudioHub({ storage, context: () => null });
		expect(second.muted()).toBe(true);

		second.setMuted(false);
		expect(second.muted()).toBe(false);
		expect(isMuted(storage)).toBe(false);
	});

	it("shrugs at a storage layer that throws (private browsing)", () => {
		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};

		const hub = createAudioHub({ storage: hostile, context: () => null });
		expect(hub.muted()).toBe(false);
		expect(() => hub.setMuted(true)).not.toThrow();
	});
});
