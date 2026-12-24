import { describe, expect, it } from "vitest";
import {
	createSfx,
	renderSfx,
	SFX_RECIPES,
	type SfxContextLike,
	type SfxGainLike,
	type SfxNodeLike,
	type SfxOscillatorLike,
	type SfxParamLike,
} from "./sfx";

/**
 * Unit tests for the synthesized SFX. A recording fake context stands in for
 * Web Audio: every node, connection, and scheduled envelope is captured so we
 * can assert wiring without a browser (and without ever creating a real
 * AudioContext in vitest).
 */

interface FakeParam extends SfxParamLike {
	calls: Array<[method: string, value: number, time: number]>;
}

function fakeParam(): FakeParam {
	const calls: Array<[string, number, number]> = [];
	return {
		value: 0,
		calls,
		setValueAtTime: (value, time) => void calls.push(["setValueAtTime", value, time]),
		linearRampToValueAtTime: (value, time) =>
			void calls.push(["linearRampToValueAtTime", value, time]),
		exponentialRampToValueAtTime: (value, time) =>
			void calls.push(["exponentialRampToValueAtTime", value, time]),
	};
}

interface FakeNode extends SfxNodeLike {
	connections: SfxNodeLike[];
}

function fakeNode(): FakeNode {
	const connections: SfxNodeLike[] = [];
	return {
		connections,
		connect: (destination) => {
			connections.push(destination);
			return destination;
		},
		disconnect: () => void connections.splice(0),
	};
}

interface FakeOsc extends FakeNode, SfxOscillatorLike {
	type: string;
	frequency: FakeParam;
	started: number[];
	stopped: number[];
}

function fakeOsc(): FakeOsc {
	const node = fakeNode();
	const started: number[] = [];
	const stopped: number[] = [];
	return {
		...node,
		type: "sine",
		frequency: fakeParam(),
		started,
		stopped,
		start: (when) => void started.push(when ?? 0),
		stop: (when) => void stopped.push(when ?? 0),
	};
}

interface FakeGain extends FakeNode, SfxGainLike {
	gain: FakeParam;
}

interface FakeSource extends FakeNode {
	buffer: { length: number; getChannelData(channel: number): Float32Array } | null;
	playbackRate: FakeParam;
	started: number[];
	stopped: number[];
	start(when?: number): void;
	stop(when?: number): void;
}

function fakeGain(): FakeGain {
	const node = fakeNode();
	return { ...node, gain: fakeParam() };
}

function fakeContext(state: string = "running"): {
	ctx: SfxContextLike;
	oscillators: FakeOsc[];
	gains: FakeGain[];
	sources: FakeSource[];
	resumes: number;
	destination: FakeNode;
} {
	const oscillators: FakeOsc[] = [];
	const gains: FakeGain[] = [];
	const sources: FakeSource[] = [];
	let resumes = 0;
	const destination = fakeNode();
	const ctx: SfxContextLike = {
		currentTime: 100,
		sampleRate: 44100,
		state,
		resume: () => {
			resumes += 1;
		},
		destination,
		createOscillator: () => {
			const osc = fakeOsc();
			oscillators.push(osc);
			return osc;
		},
		createGain: () => {
			const gain = fakeGain();
			gains.push(gain);
			return gain;
		},
		createBufferSource: () => {
			const started: number[] = [];
			const stopped: number[] = [];
			const source: FakeSource = {
				...fakeNode(),
				buffer: null,
				playbackRate: fakeParam(),
				started,
				stopped,
				start: (when) => void started.push(when ?? 0),
				stop: (when) => void stopped.push(when ?? 0),
			};
			sources.push(source);
			return source;
		},
		createBuffer: (_channels, length, _sampleRate) => {
			const data = new Float32Array(length);
			return { length, getChannelData: () => data };
		},
	};
	return {
		ctx,
		oscillators,
		gains,
		sources,
		get resumes() {
			return resumes;
		},
		destination,
	};
}

describe("SFX recipes — pure parameter tables", () => {
	it("defines all six effects with sane synthesis parameters", () => {
		const names = ["dice", "step", "warp", "blackhole", "credits", "outpost"] as const;
		for (const name of names) {
			const recipe = SFX_RECIPES[name];
			expect(recipe).toBeDefined();
			expect(recipe.tones.length + (recipe.noise === null ? 0 : 1)).toBeGreaterThan(0);
			for (const tone of recipe.tones) {
				expect(tone.from).toBeGreaterThan(0);
				expect(tone.to).toBeGreaterThanOrEqual(1); // exponential ramps cannot reach 0
				expect(tone.dur).toBeGreaterThan(0);
				expect(tone.peak).toBeGreaterThan(0);
				expect(tone.peak).toBeLessThanOrEqual(0.3); // no clipping when layered
			}
			if (recipe.noise !== null) {
				expect(recipe.noise.dur).toBeGreaterThan(0);
				expect(recipe.noise.rate).toBeGreaterThan(0);
			}
		}
	});
});

describe("renderSfx — synthesis wiring", () => {
	it("schedules oscillators and gains connected to the destination", () => {
		const fake = fakeContext();
		renderSfx(fake.ctx, "credits", 5);
		expect(fake.oscillators.length).toBe(2);
		expect(fake.gains.length).toBe(2);
		for (const osc of fake.oscillators) {
			expect(osc.connections).toHaveLength(1);
			expect(fake.gains.some((gain) => gain === osc.connections[0])).toBe(true);
			expect(osc.started.every((t) => t >= 5)).toBe(true);
			expect(osc.stopped.every((t) => t >= 5)).toBe(true);
		}
		for (const gain of fake.gains) {
			expect(gain.connections).toHaveLength(1);
			expect(gain.connections[0]).toBe(fake.destination);
			// Percussive envelope: attack above zero, decay back toward silence.
			const methods = gain.gain.calls.map(([method]) => method);
			expect(methods).toContain("exponentialRampToValueAtTime");
			expect(gain.gain.calls.every(([, value]) => value > 0)).toBe(true);
		}
	});

	it("fills noise layers with a white-noise buffer and schedules the source", () => {
		const fake = fakeContext();
		renderSfx(fake.ctx, "dice", 0);
		expect(fake.sources).toHaveLength(1);
		const source = fake.sources[0];
		expect(source.buffer).not.toBeNull();
		expect(source.buffer?.length).toBeGreaterThan(0);
		expect(source.started).toHaveLength(1);
		// The tone layer renders first, so the noise source drives the last gain.
		expect(source.connections[0]).toBe(fake.gains[fake.gains.length - 1]);
	});

	it("every recipe renders without throwing", () => {
		const fake = fakeContext();
		for (const name of Object.keys(SFX_RECIPES) as Array<keyof typeof SFX_RECIPES>) {
			expect(() => renderSfx(fake.ctx, name, 0)).not.toThrow();
		}
	});
});

describe("createSfx — play, mute, and autoplay policy", () => {
	it("creates the context lazily on first play and reuses it after", () => {
		let created = 0;
		const fake = fakeContext();
		const sfx = createSfx({
			createContext: () => {
				created += 1;
				return fake.ctx;
			},
			readMute: () => false,
			writeMute: () => {},
		});
		expect(created).toBe(0); // nothing before a gesture
		sfx.play("step");
		sfx.play("dice");
		expect(created).toBe(1);
		expect(fake.oscillators.length).toBeGreaterThan(0);
	});

	it("resumes a suspended context (first user gesture)", () => {
		const fake = fakeContext("suspended");
		const sfx = createSfx({
			createContext: () => fake.ctx,
			readMute: () => false,
			writeMute: () => {},
		});
		sfx.play("warp");
		expect(fake.resumes).toBe(1);
	});

	it("muted playback is a no-op and never creates a context", () => {
		let created = 0;
		const sfx = createSfx({
			createContext: () => {
				created += 1;
				return fakeContext().ctx;
			},
			readMute: () => true,
			writeMute: () => {},
		});
		expect(sfx.muted).toBe(true);
		sfx.play("dice");
		sfx.play("blackhole");
		expect(created).toBe(0);
	});

	it("setMuted persists through the host and unblocks playback", () => {
		const written: boolean[] = [];
		const fake = fakeContext();
		const sfx = createSfx({
			createContext: () => fake.ctx,
			readMute: () => true,
			writeMute: (muted) => void written.push(muted),
		});
		sfx.play("step");
		expect(fake.oscillators.length).toBe(0);
		sfx.setMuted(false);
		expect(written).toEqual([false]);
		expect(sfx.muted).toBe(false);
		sfx.play("step");
		expect(fake.oscillators.length).toBeGreaterThan(0);
	});

	it("a context factory failure (no Web Audio) degrades to silence", () => {
		const sfx = createSfx({
			createContext: () => null,
			readMute: () => false,
			writeMute: () => {},
		});
		expect(() => sfx.play("credits")).not.toThrow();
	});

	it("a broken render never escapes play()", () => {
		const broken = fakeContext();
		broken.ctx.createOscillator = () => {
			throw new Error("hardware failure");
		};
		const sfx = createSfx({
			createContext: () => broken.ctx,
			readMute: () => false,
			writeMute: () => {},
		});
		expect(() => sfx.play("outpost")).not.toThrow();
	});
});
