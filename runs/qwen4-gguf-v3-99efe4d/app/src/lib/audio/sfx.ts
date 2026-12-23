/**
 * Zero-asset Web Audio SFX (M4) — every sound is synthesized on the fly.
 *
 * No audio files, no libraries: oscillators, one cached white-noise buffer,
 * and biquad filters shaped by exponential envelopes. The AudioContext is
 * created lazily on the first playSfx call (which always originates from a
 * user gesture — the browser autoplay policy is respected), every node is
 * stopped and disconnected when it finishes (no leaks), and the whole layer
 * is a safe no-op when muted, when Web Audio is unavailable, or outside the
 * browser (unit tests).
 */
import { muteStore } from "./mute.svelte";

/** Every synthesized sound the game can play. */
export type SfxKind =
	| "dice"
	| "step"
	| "warp"
	| "blackhole"
	| "credits"
	| "outpost"
	| "click"
	| "bid"
	| "gavel"
	| "trade"
	| "decline";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

/** The lazy audio graph, or null when Web Audio is unavailable. */
function audio(): { ctx: AudioContext; master: GainNode } | null {
	if (typeof window === "undefined") return null;
	if (ctx === null) {
		try {
			ctx = new window.AudioContext();
			master = ctx.createGain();
			master.gain.value = 0.4;
			master.connect(ctx.destination);
		} catch {
			ctx = null;
			master = null;
			return null;
		}
	}
	if (ctx.state === "suspended") void ctx.resume();
	return master === null ? null : { ctx, master };
}

interface VoiceOptions {
	readonly type: OscillatorType;
	/** Start frequency in Hz. */
	readonly from: number;
	/** Optional exponential glide target in Hz. */
	readonly to?: number;
	/** Start offset from "now", in seconds. */
	readonly at: number;
	readonly duration: number;
	readonly gain: number;
}

/** One oscillator voice with an exponential attack/decay envelope. */
function voice(audioCtx: AudioContext, out: GainNode, opts: VoiceOptions): void {
	const osc = audioCtx.createOscillator();
	const envelope = audioCtx.createGain();
	const t0 = audioCtx.currentTime + opts.at;
	osc.type = opts.type;
	osc.frequency.setValueAtTime(opts.from, t0);
	if (opts.to !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t0 + opts.duration);
	}
	envelope.gain.setValueAtTime(0.0001, t0);
	envelope.gain.exponentialRampToValueAtTime(opts.gain, t0 + Math.min(0.02, opts.duration * 0.25));
	envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);
	osc.connect(envelope);
	envelope.connect(out);
	osc.start(t0);
	osc.stop(t0 + opts.duration + 0.05);
	osc.onended = () => {
		osc.disconnect();
		envelope.disconnect();
	};
}

interface NoiseOptions {
	readonly at: number;
	readonly duration: number;
	readonly gain: number;
	readonly filter: BiquadFilterType;
	readonly from: number;
	readonly to?: number;
	readonly q?: number;
}

/** One filtered white-noise voice (the shared buffer is built on first use). */
function noise(audioCtx: AudioContext, out: GainNode, opts: NoiseOptions): void {
	if (noiseBuffer === null) {
		noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
	}
	const src = audioCtx.createBufferSource();
	src.buffer = noiseBuffer;
	src.loop = true;
	const filter = audioCtx.createBiquadFilter();
	filter.type = opts.filter;
	const t0 = audioCtx.currentTime + opts.at;
	filter.frequency.setValueAtTime(opts.from, t0);
	if (opts.to !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t0 + opts.duration);
	}
	if (opts.q !== undefined) filter.Q.value = opts.q;
	const envelope = audioCtx.createGain();
	envelope.gain.setValueAtTime(0.0001, t0);
	envelope.gain.exponentialRampToValueAtTime(opts.gain, t0 + Math.min(0.015, opts.duration * 0.3));
	envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);
	src.connect(filter);
	filter.connect(envelope);
	envelope.connect(out);
	src.start(t0);
	src.stop(t0 + opts.duration + 0.05);
	src.onended = () => {
		src.disconnect();
		filter.disconnect();
		envelope.disconnect();
	};
}

/** The synth recipes — one closure per sound, all timing relative to "now". */
const RECIPES: Readonly<Record<SfxKind, (audioCtx: AudioContext, out: GainNode) => void>> = {
	click: (audioCtx, out) => {
		voice(audioCtx, out, { type: "square", from: 720, to: 520, at: 0, duration: 0.05, gain: 0.08 });
	},
	dice: (audioCtx, out) => {
		// Rattle: three bandpass ticks, then the landing thud.
		noise(audioCtx, out, {
			at: 0,
			duration: 0.045,
			gain: 0.22,
			filter: "bandpass",
			from: 2600,
			q: 1.2,
		});
		noise(audioCtx, out, {
			at: 0.07,
			duration: 0.04,
			gain: 0.18,
			filter: "bandpass",
			from: 2100,
			q: 1.2,
		});
		noise(audioCtx, out, {
			at: 0.13,
			duration: 0.05,
			gain: 0.2,
			filter: "bandpass",
			from: 1600,
			q: 1,
		});
		voice(audioCtx, out, { type: "sine", from: 190, to: 90, at: 0.19, duration: 0.09, gain: 0.25 });
	},
	step: (audioCtx, out) => {
		voice(audioCtx, out, { type: "sine", from: 540, to: 330, at: 0, duration: 0.07, gain: 0.09 });
	},
	warp: (audioCtx, out) => {
		// Slipspace whoosh: a rising noise sweep over a saw climb, with a ping.
		noise(audioCtx, out, {
			at: 0,
			duration: 0.4,
			gain: 0.2,
			filter: "bandpass",
			from: 240,
			to: 2800,
			q: 2,
		});
		voice(audioCtx, out, {
			type: "sawtooth",
			from: 160,
			to: 640,
			at: 0.02,
			duration: 0.36,
			gain: 0.07,
		});
		voice(audioCtx, out, {
			type: "sine",
			from: 880,
			to: 1760,
			at: 0.3,
			duration: 0.12,
			gain: 0.06,
		});
	},
	blackhole: (audioCtx, out) => {
		// Event Horizon rumble: a sub swell dragged through a lowpass.
		voice(audioCtx, out, { type: "sine", from: 58, to: 34, at: 0, duration: 0.8, gain: 0.4 });
		voice(audioCtx, out, {
			type: "triangle",
			from: 116,
			to: 68,
			at: 0.05,
			duration: 0.6,
			gain: 0.12,
		});
		noise(audioCtx, out, {
			at: 0,
			duration: 0.75,
			gain: 0.16,
			filter: "lowpass",
			from: 320,
			to: 90,
		});
	},
	credits: (audioCtx, out) => {
		// Two-note chime with a sparkle on top.
		voice(audioCtx, out, { type: "triangle", from: 660, at: 0, duration: 0.14, gain: 0.12 });
		voice(audioCtx, out, { type: "triangle", from: 990, at: 0.09, duration: 0.16, gain: 0.12 });
		voice(audioCtx, out, { type: "sine", from: 1320, at: 0.18, duration: 0.22, gain: 0.07 });
	},
	outpost: (audioCtx, out) => {
		// Ascending build confirmation.
		voice(audioCtx, out, { type: "square", from: 330, at: 0, duration: 0.08, gain: 0.07 });
		voice(audioCtx, out, { type: "square", from: 440, at: 0.09, duration: 0.08, gain: 0.07 });
		voice(audioCtx, out, { type: "square", from: 587, at: 0.18, duration: 0.14, gain: 0.08 });
	},
	bid: (audioCtx, out) => {
		// M7: a bid placed — a short rising ack blip with a tick on top.
		voice(audioCtx, out, { type: "square", from: 480, to: 660, at: 0, duration: 0.06, gain: 0.07 });
		noise(audioCtx, out, {
			at: 0,
			duration: 0.025,
			gain: 0.1,
			filter: "bandpass",
			from: 3200,
			q: 1.4,
		});
	},
	gavel: (audioCtx, out) => {
		// M7: the gavel — a decisive knock (sharp transient over a low body).
		noise(audioCtx, out, {
			at: 0,
			duration: 0.05,
			gain: 0.24,
			filter: "lowpass",
			from: 900,
			to: 220,
		});
		voice(audioCtx, out, { type: "sine", from: 170, to: 70, at: 0, duration: 0.13, gain: 0.3 });
		voice(audioCtx, out, {
			type: "triangle",
			from: 340,
			to: 140,
			at: 0.01,
			duration: 0.08,
			gain: 0.1,
		});
	},
	trade: (audioCtx, out) => {
		// M7: a deal struck — a warm two-note exchange (call and response).
		voice(audioCtx, out, { type: "triangle", from: 523, at: 0, duration: 0.12, gain: 0.11 });
		voice(audioCtx, out, { type: "triangle", from: 784, at: 0.1, duration: 0.16, gain: 0.11 });
		voice(audioCtx, out, { type: "sine", from: 1046, at: 0.2, duration: 0.2, gain: 0.06 });
	},
	decline: (audioCtx, out) => {
		// M7: turned down — a low, brief descending buzz.
		voice(audioCtx, out, {
			type: "sawtooth",
			from: 280,
			to: 140,
			at: 0,
			duration: 0.16,
			gain: 0.07,
		});
		voice(audioCtx, out, { type: "sine", from: 140, to: 90, at: 0.02, duration: 0.12, gain: 0.08 });
	},
};

/**
 * Plays one synthesized sound. No-ops while muted, outside the browser, or
 * when the audio stack is unavailable — gameplay never depends on audio.
 */
export function playSfx(kind: SfxKind): void {
	if (muteStore.muted) return;
	const graph = audio();
	if (graph === null) return;
	try {
		RECIPES[kind](graph.ctx, graph.master);
	} catch {
		// A synth failure must never break the game — audio is best-effort.
	}
}
