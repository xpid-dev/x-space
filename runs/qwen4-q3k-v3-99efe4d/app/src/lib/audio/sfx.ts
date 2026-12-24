import { browserStorage, loadMuted, writeMuted } from "$lib/stores/persistence";

/**
 * Milestone 4 sound — zero-asset synthesized SFX on the native Web Audio API.
 * No audio files: every sound is oscillators + a white-noise buffer shaped by
 * gain envelopes (see `SFX_RECIPES`). The AudioContext is created lazily on
 * the first `play()` (always inside a user gesture — Roll, tile click, the
 * mute toggle), resumed if the autoplay policy suspended it, and never
 * created at all while muted.
 *
 * `createSfx(host)` is the test seam: unit tests inject a fake context and a
 * recording host; the browser singleton below wires the real constructor and
 * the persistent mute flag.
 */

/** The synthesized effects: core turn cues plus Milestone 7 auction/trade calls. */
export type SfxName =
	| "dice"
	| "step"
	| "warp"
	| "blackhole"
	| "credits"
	| "outpost"
	| "bid"
	| "gavel"
	| "trade"
	| "deny";

/** Minimal structural contracts — real Web Audio nodes satisfy them. */
export interface SfxParamLike {
	value: number;
	setValueAtTime(value: number, time: number): void;
	linearRampToValueAtTime(value: number, time: number): void;
	exponentialRampToValueAtTime(value: number, time: number): void;
}

export interface SfxNodeLike {
	connect(destination: SfxNodeLike): unknown;
	disconnect(): void;
}

export interface SfxOscillatorLike extends SfxNodeLike {
	type: string;
	frequency: SfxParamLike;
	start(when?: number): void;
	stop(when?: number): void;
}

export interface SfxGainLike extends SfxNodeLike {
	gain: SfxParamLike;
}

export interface SfxBufferLike {
	readonly length: number;
	getChannelData(channel: number): Float32Array;
}

export interface SfxBufferSourceLike extends SfxNodeLike {
	buffer: SfxBufferLike | null;
	playbackRate: SfxParamLike;
	start(when?: number): void;
	stop(when?: number): void;
}

export interface SfxContextLike {
	currentTime: number;
	sampleRate: number;
	state: string;
	resume(): void | Promise<void>;
	destination: SfxNodeLike;
	createOscillator(): SfxOscillatorLike;
	createGain(): SfxGainLike;
	createBufferSource(): SfxBufferSourceLike;
	createBuffer(channelCount: number, length: number, sampleRate: number): SfxBufferLike;
}

/** One oscillator layer: a frequency glide under a percussive gain envelope. */
export interface ToneLayer {
	readonly type: "sine" | "square" | "sawtooth" | "triangle";
	readonly from: number;
	readonly to: number;
	readonly at: number;
	readonly dur: number;
	readonly peak: number;
}

/** One white-noise burst layer (dice rattle, warp whoosh). */
export interface NoiseLayer {
	readonly at: number;
	readonly dur: number;
	readonly peak: number;
	readonly rate: number;
}

export interface SfxRecipe {
	readonly tones: readonly ToneLayer[];
	readonly noise: NoiseLayer | null;
}

/**
 * The synthesis parameter tables — pure data, exported for tests. Peaks stay
 * under 0.3 so layered sounds never clip; every frequency ramp target is
 * >= 1 Hz because exponential ramps cannot reach zero.
 */
export const SFX_RECIPES: Readonly<Record<SfxName, SfxRecipe>> = {
	dice: {
		tones: [{ type: "square", from: 210, to: 120, at: 0.015, dur: 0.07, peak: 0.1 }],
		noise: { at: 0, dur: 0.07, peak: 0.22, rate: 1.6 },
	},
	step: {
		tones: [{ type: "sine", from: 540, to: 780, at: 0, dur: 0.09, peak: 0.16 }],
		noise: null,
	},
	warp: {
		tones: [{ type: "sawtooth", from: 150, to: 1400, at: 0, dur: 0.5, peak: 0.12 }],
		noise: { at: 0.04, dur: 0.44, peak: 0.09, rate: 0.8 },
	},
	blackhole: {
		tones: [
			{ type: "sine", from: 58, to: 36, at: 0, dur: 0.95, peak: 0.3 },
			{ type: "sine", from: 87, to: 55, at: 0.08, dur: 0.7, peak: 0.16 },
		],
		noise: null,
	},
	credits: {
		tones: [
			{ type: "triangle", from: 880, to: 880, at: 0, dur: 0.22, peak: 0.14 },
			{ type: "triangle", from: 1318, to: 1318, at: 0.07, dur: 0.3, peak: 0.11 },
		],
		noise: null,
	},
	outpost: {
		tones: [
			{ type: "triangle", from: 440, to: 440, at: 0, dur: 0.1, peak: 0.12 },
			{ type: "triangle", from: 554, to: 554, at: 0.09, dur: 0.1, peak: 0.12 },
			{ type: "triangle", from: 659, to: 659, at: 0.18, dur: 0.24, peak: 0.14 },
		],
		noise: null,
	},
	// Milestone 7 — Orbital Auctions & Direct Asset Trading.
	bid: {
		tones: [{ type: "square", from: 660, to: 990, at: 0, dur: 0.08, peak: 0.09 }],
		noise: null,
	},
	gavel: {
		tones: [
			{ type: "triangle", from: 523, to: 523, at: 0, dur: 0.12, peak: 0.13 },
			{ type: "triangle", from: 659, to: 659, at: 0.1, dur: 0.12, peak: 0.12 },
			{ type: "triangle", from: 784, to: 784, at: 0.2, dur: 0.28, peak: 0.12 },
		],
		noise: null,
	},
	trade: {
		tones: [
			{ type: "sine", from: 740, to: 988, at: 0, dur: 0.14, peak: 0.12 },
			{ type: "sine", from: 988, to: 1318, at: 0.09, dur: 0.22, peak: 0.1 },
		],
		noise: null,
	},
	deny: {
		tones: [{ type: "sawtooth", from: 300, to: 170, at: 0, dur: 0.24, peak: 0.1 }],
		noise: null,
	},
};

/** Builds and schedules one recipe against a context (pure synthesis). */
export function renderSfx(context: SfxContextLike, name: SfxName, at: number): void {
	const recipe = SFX_RECIPES[name];
	for (const tone of recipe.tones) {
		const osc = context.createOscillator();
		const gain = context.createGain();
		osc.type = tone.type;
		osc.frequency.setValueAtTime(tone.from, at + tone.at);
		osc.frequency.exponentialRampToValueAtTime(Math.max(tone.to, 1), at + tone.at + tone.dur);
		gain.gain.setValueAtTime(0.0001, at + tone.at);
		gain.gain.exponentialRampToValueAtTime(tone.peak, at + tone.at + 0.012);
		gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.at + tone.dur);
		osc.connect(gain);
		gain.connect(context.destination);
		osc.start(at + tone.at);
		osc.stop(at + tone.at + tone.dur + 0.03);
	}
	const noise = recipe.noise;
	if (noise !== null) {
		const frames = Math.max(1, Math.floor(noise.dur * context.sampleRate));
		const buffer = context.createBuffer(1, frames, context.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) {
			data[i] = Math.random() * 2 - 1;
		}
		const source = context.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.setValueAtTime(noise.rate, at + noise.at);
		const gain = context.createGain();
		gain.gain.setValueAtTime(0.0001, at + noise.at);
		gain.gain.exponentialRampToValueAtTime(noise.peak, at + noise.at + 0.015);
		gain.gain.exponentialRampToValueAtTime(0.0001, at + noise.at + noise.dur);
		source.connect(gain);
		gain.connect(context.destination);
		source.start(at + noise.at);
		source.stop(at + noise.at + noise.dur + 0.03);
	}
}

/** Injectable dependencies — the seam unit tests drive. */
export interface SfxHost {
	createContext(): SfxContextLike | null;
	readMute(): boolean;
	writeMute(muted: boolean): void;
}

export interface Sfx {
	/** Plays a sound; no-op while muted, without a context, or on failure. */
	play(name: SfxName): void;
	setMuted(muted: boolean): void;
	readonly muted: boolean;
	/** Drops the cached context (tests; also after a hard audio failure). */
	reset(): void;
}

export function createSfx(host: SfxHost): Sfx {
	let context: SfxContextLike | null = null;
	let muted = host.readMute();
	return {
		play(name: SfxName): void {
			if (muted) return;
			if (context === null) {
				context = host.createContext();
				if (context === null) return;
			}
			if (context.state === "suspended") {
				// Autoplay policy: the first gesture resumes the context.
				try {
					const resumed = context.resume();
					if (resumed instanceof Promise) void resumed.catch(() => {});
				} catch {
					/* Resume is best-effort; scheduling below still works. */
				}
			}
			try {
				renderSfx(context, name, context.currentTime);
			} catch {
				// Audio must never break gameplay — a failed render is silent.
			}
		},
		setMuted(next: boolean): void {
			muted = next;
			host.writeMute(next);
		},
		get muted(): boolean {
			return muted;
		},
		reset(): void {
			context = null;
		},
	};
}

/** The browser singleton: real AudioContext, localStorage-backed mute. */
export const sfx = createSfx({
	createContext(): SfxContextLike | null {
		const globals = globalThis as {
			AudioContext?: new () => SfxContextLike;
			webkitAudioContext?: new () => SfxContextLike;
		};
		const Ctor = globals.AudioContext ?? globals.webkitAudioContext;
		return Ctor === undefined ? null : new Ctor();
	},
	readMute: () => loadMuted(browserStorage()),
	writeMute: (muted: boolean) => writeMuted(browserStorage(), muted),
});
