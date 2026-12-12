/**
 * Zero-asset Web Audio synthesis for Space Monopoly.
 *
 * Every effect is generated at runtime with the browser's native Web Audio
 * API — no audio files, no downloads. Everything here is fail-silent: when
 * the Web Audio API is unavailable (SSR, tests, old browsers) the functions
 * are harmless no-ops, and playback respects the persisted Mute toggle.
 *
 * The AudioContext is created lazily on the first sound, then reused. It is
 * suspended/resumed on demand so browsers that require a user gesture to
 * unlock audio are handled gracefully.
 */

export const MUTE_KEY = "space-monopoly-muted";

/** Central volume for every synthesized effect. */
const MASTER_VOLUME = 0.5;

type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/* ------------------------------------------------------------------ */
/* Mute persistence                                                     */
/* ------------------------------------------------------------------ */

export function isMuted(): boolean {
	if (typeof localStorage === "undefined") return false;
	try {
		return localStorage.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

export function setMuted(muted: boolean): void {
	if (typeof localStorage === "undefined") return;
	try {
		if (muted) localStorage.setItem(MUTE_KEY, "1");
		else localStorage.removeItem(MUTE_KEY);
	} catch {
		// Storage unavailable — mute preference simply is not persisted.
	}
}

/** Toggle the mute preference; returns the new value. */
export function toggleMute(): boolean {
	const next = !isMuted();
	setMuted(next);
	return next;
}

/* ------------------------------------------------------------------ */
/* Context & helpers                                                    */
/* ------------------------------------------------------------------ */

function currentAudio(): { ctx: AudioContext; master: GainNode } | null {
	if (typeof window === "undefined") return null;
	if (isMuted()) return null;
	try {
		const Ctor: AudioContextCtor | undefined =
			window.AudioContext ??
			(window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
		if (!Ctor) return null;
		if (!ctx || !master) {
			ctx = new Ctor();
			master = ctx.createGain();
			master.gain.value = MASTER_VOLUME;
			master.connect(ctx.destination);
		}
		// AudioContext may start suspended until a user gesture; resume lazily.
		if (ctx.state === "suspended") void ctx.resume();
		return { ctx, master };
	} catch {
		return null;
	}
}

interface EnvelopeOpts {
	/** Attack time in seconds. */
	attack?: number;
	/** Total duration in seconds. */
	dur: number;
	/** Peak gain (linear, 0..1). */
	peak: number;
}

function tone(
	context: AudioContext,
	destination: GainNode,
	fromFreq: number,
	toFreq: number | null,
	type: OscillatorType,
	t0: number,
	opts: EnvelopeOpts,
): void {
	const osc = context.createOscillator();
	const gain = context.createGain();
	const { dur, peak } = opts;
	const attack = opts.attack ?? 0.008;
	osc.type = type;
	osc.frequency.setValueAtTime(Math.max(1, fromFreq), t0);
	if (toFreq !== null) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(1, toFreq), t0 + dur);
	}
	gain.gain.setValueAtTime(0, t0);
	gain.gain.linearRampToValueAtTime(peak, t0 + attack);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
	osc.connect(gain);
	gain.connect(destination);
	osc.start(t0);
	osc.stop(t0 + dur + 0.05);
}

let cachedNoise: AudioBuffer | null = null;

/** One reusable noise buffer — never regenerated per call or per sample. */
function getNoiseBuffer(context: AudioContext): AudioBuffer {
	if (!cachedNoise) {
		const frames = Math.floor(context.sampleRate * 0.25);
		const buffer = context.createBuffer(1, frames, context.sampleRate);
		const data = buffer.getChannelData(0);
		// Pseudo-random but deterministic noise (splitmix seeded constant) so
		// synthesis never draws from the game RNG.
		let seed = 0x9e3779b9;
		for (let i = 0; i < data.length; i++) {
			seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d);
			seed = Math.imul(seed ^ (seed >>> 15), 0x27d4eb2f);
			seed = seed ^ (seed >>> 15);
			data[i] = (seed / 0x80000000 - 1) * 0.9;
		}
		cachedNoise = buffer;
	}
	return cachedNoise;
}

function noiseBurst(
	context: AudioContext,
	destination: GainNode,
	filterFreq: number,
	filterType: BiquadFilterType,
	t0: number,
	opts: EnvelopeOpts & { q?: number; endFilterFreq?: number },
): void {
	const { dur, peak } = opts;
	const src = context.createBufferSource();
	src.buffer = getNoiseBuffer(context);
	src.loop = true;
	const filter = context.createBiquadFilter();
	filter.type = filterType;
	filter.frequency.setValueAtTime(filterFreq, t0);
	if (opts.endFilterFreq !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFilterFreq), t0 + dur);
	}
	filter.Q.value = opts.q ?? 1;
	const gain = context.createGain();
	const attack = opts.attack ?? 0.012;
	gain.gain.setValueAtTime(0, t0);
	gain.gain.linearRampToValueAtTime(peak, t0 + attack);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
	src.connect(filter);
	filter.connect(gain);
	gain.connect(destination);
	src.start(t0);
	src.stop(t0 + dur + 0.02);
}

/* ------------------------------------------------------------------ */
/* Effects                                                              */
/* ------------------------------------------------------------------ */

/** Dice rattle — a run of short noise clicks with a low thud. */
export function playDice(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	// Deterministic ticks — synthesis must never draw from the game RNG.
	const freqs = [1500, 2100, 1800, 2400, 1600];
	for (let i = 0; i < freqs.length; i++) {
		noiseBurst(context, out, freqs[i], "bandpass", t + i * 0.075, {
			dur: 0.05,
			peak: 0.22 - i * 0.028,
			q: 2.5,
		});
	}
	tone(context, out, 120, 60, "sine", t + 0.02, { dur: 0.14, peak: 0.3 });
}

/** Ship step blips — one short tone per space traveled (capped). */
export function playShipSteps(count: number): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	const steps = Math.max(1, Math.min(count, 8));
	for (let i = 0; i < steps; i++) {
		const at = t + i * 0.085;
		tone(context, out, 430 + i * 26, 640 + i * 26, "triangle", at, {
			dur: 0.075,
			peak: 0.13,
			attack: 0.005,
		});
	}
}

/** Wormhole warp — a descending sweep with a swelling noise whoosh. */
export function playWarp(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	tone(context, out, 760, 96, "sawtooth", t, {
		dur: 0.55,
		peak: 0.16,
		attack: 0.03,
	});
	noiseBurst(context, out, 320, "bandpass", t, {
		dur: 0.5,
		peak: 0.18,
		q: 1.6,
		endFilterFreq: 2400,
		attack: 0.05,
	});
	tone(context, out, 220, 880, "sine", t + 0.08, { dur: 0.4, peak: 0.08 });
}

/** Black Hole rumble — deep sub-bass growl with lowpassed noise. */
export function playBlackHole(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	tone(context, out, 46, 32, "sine", t, { dur: 1.0, peak: 0.55, attack: 0.06 });
	tone(context, out, 92, 42, "triangle", t, {
		dur: 0.8,
		peak: 0.18,
		attack: 0.05,
	});
	noiseBurst(context, out, 90, "lowpass", t, {
		dur: 0.9,
		peak: 0.28,
		attack: 0.08,
	});
}

/** Credits chime — a bright two-note bell. */
export function playCredits(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	tone(context, out, 784, 784, "triangle", t, {
		dur: 0.16,
		peak: 0.22,
		attack: 0.004,
	});
	tone(context, out, 1175, 1175, "triangle", t + 0.09, {
		dur: 0.22,
		peak: 0.2,
		attack: 0.004,
	});
}

/** Outpost / Starbase build confirmation — a rising two-step chord. */
export function playBuild(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	for (const [offset, base] of [
		[0, 392],
		[0.11, 523],
	] as const) {
		tone(context, out, base, base, "triangle", t + offset, {
			dur: 0.14,
			peak: 0.2,
			attack: 0.004,
		});
		tone(context, out, base * 1.5, base * 1.5, "sine", t + offset, {
			dur: 0.14,
			peak: 0.12,
		});
	}
	tone(context, out, 1046, 1046, "triangle", t + 0.22, {
		dur: 0.26,
		peak: 0.18,
		attack: 0.004,
	});
}

/** Small UI click — neutral, for buttons and controls. */
export function playClick(): void {
	const audio = currentAudio();
	if (!audio) return;
	const { ctx: context, master: out } = audio;
	const t = context.currentTime;
	tone(context, out, 2100, 1500, "square", t, {
		dur: 0.035,
		peak: 0.06,
		attack: 0.002,
	});
}
