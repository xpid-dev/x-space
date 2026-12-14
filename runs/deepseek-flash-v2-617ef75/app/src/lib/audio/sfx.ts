/**
 * Zero-asset Web Audio SFX for Space Monopoly.
 * All sounds are synthesized on demand from oscillators and a small noise buffer.
 * The AudioContext is created lazily on the first user gesture; every call is
 * guarded so unsupported browsers or blocked audio never throw into the UI.
 */

const MUTE_STORAGE_KEY = "space-monopoly:mute:v1";
const MASTER_GAIN = 0.78;
const NOISE_SECONDS = 2;

type AudioContextCtor = new () => AudioContext;

interface ExtendedWindow {
	AudioContext?: AudioContextCtor;
	webkitAudioContext?: AudioContextCtor;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = readMutedPreference();

function readMutedPreference(): boolean {
	if (typeof window === "undefined") return false;
	try {
		return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
	} catch {
		return false;
	}
}

function persistMutedPreference(next: boolean): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
	} catch {
		// Private mode or blocked storage — keep the in-memory preference.
	}
}

export function isAudioMuted(): boolean {
	return muted;
}

export function setAudioMuted(next: boolean): void {
	muted = next;
	persistMutedPreference(next);
	if (context && master) {
		try {
			master.gain.setTargetAtTime(next ? 0 : MASTER_GAIN, context.currentTime, 0.015);
		} catch {
			// Context closing.
		}
	}
	if (!next) unlockAudio();
}

function getAudioContextCtor(): AudioContextCtor | null {
	if (typeof window === "undefined") return null;
	const extended = window as Window & ExtendedWindow;
	return extended.AudioContext ?? extended.webkitAudioContext ?? null;
}

function buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
	const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	// Deterministic LCG keeps the noise texture stable across sessions/tests.
	let state = 0x1a2b3c4d;
	for (let index = 0; index < length; index++) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		data[index] = (state / 0xffffffff) * 2 - 1;
	}
	return buffer;
}

function ensureGraph(): AudioContext | null {
	if (context) return context;
	const Ctor = getAudioContextCtor();
	if (!Ctor) return null;
	try {
		const ctx = new Ctor();
		const gain = ctx.createGain();
		gain.gain.value = muted ? 0 : MASTER_GAIN;
		const compressor = ctx.createDynamicsCompressor();
		compressor.threshold.value = -18;
		compressor.knee.value = 22;
		compressor.ratio.value = 8;
		compressor.attack.value = 0.004;
		compressor.release.value = 0.18;
		gain.connect(compressor);
		compressor.connect(ctx.destination);
		context = ctx;
		master = gain;
		noiseBuffer = buildNoiseBuffer(ctx);
		return ctx;
	} catch {
		context = null;
		master = null;
		return null;
	}
}

/** Creates or resumes the audio graph. Safe to call from any user gesture. */
export function unlockAudio(): void {
	const ctx = ensureGraph();
	if (!ctx) return;
	try {
		if (ctx.state === "suspended") {
			void ctx.resume().catch(() => {});
		}
	} catch {
		// Audio unavailable.
	}
}

/** Installs capture-phase unlock listeners; returns a cleanup for onMount. */
export function installAudioUnlock(): () => void {
	if (typeof window === "undefined") return () => {};
	const unlock = () => unlockAudio();
	window.addEventListener("pointerdown", unlock, { capture: true });
	window.addEventListener("keydown", unlock, { capture: true });
	return () => {
		window.removeEventListener("pointerdown", unlock, { capture: true });
		window.removeEventListener("keydown", unlock, { capture: true });
	};
}

function readyContext(): AudioContext | null {
	if (muted) return null;
	const ctx = ensureGraph();
	if (!ctx) return null;
	try {
		if (ctx.state === "suspended") void ctx.resume().catch(() => {});
	} catch {
		return null;
	}
	return ctx;
}

function withSfx(run: (ctx: AudioContext, now: number) => void): void {
	const ctx = readyContext();
	if (!ctx) return;
	try {
		run(ctx, ctx.currentTime + 0.01);
	} catch {
		// Never let a synthesis hiccup interrupt gameplay.
	}
}

interface ToneOptions {
	readonly freq: number;
	readonly endFreq?: number;
	readonly type?: OscillatorType;
	readonly start: number;
	readonly duration: number;
	readonly gain: number;
	readonly attack?: number;
}

function tone(ctx: AudioContext, options: ToneOptions): void {
	if (!master) return;
	const { freq, endFreq, type = "sine", start, duration, gain, attack = 0.012 } = options;
	const osc = ctx.createOscillator();
	const envelope = ctx.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(Math.max(20, freq), start);
	if (endFreq !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
	}
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	osc.connect(envelope);
	envelope.connect(master);
	osc.start(start);
	osc.stop(start + duration + 0.03);
}

interface NoiseOptions {
	readonly start: number;
	readonly duration: number;
	readonly gain: number;
	readonly type?: BiquadFilterType;
	readonly freqStart: number;
	readonly freqEnd?: number;
	readonly q?: number;
	readonly attack?: number;
}

function noise(ctx: AudioContext, options: NoiseOptions): void {
	if (!master || !noiseBuffer) return;
	const {
		start,
		duration,
		gain,
		type = "bandpass",
		freqStart,
		freqEnd,
		q = 1.1,
		attack = 0.012,
	} = options;
	const source = ctx.createBufferSource();
	source.buffer = noiseBuffer;
	const filter = ctx.createBiquadFilter();
	filter.type = type;
	filter.frequency.setValueAtTime(Math.max(30, freqStart), start);
	if (freqEnd !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + duration);
	}
	filter.Q.value = q;
	const envelope = ctx.createGain();
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	source.connect(filter);
	filter.connect(envelope);
	envelope.connect(master);
	const offset = (start * 1.37) % Math.max(0.1, NOISE_SECONDS - duration);
	source.start(start, offset, duration + 0.02);
	source.stop(start + duration + 0.04);
}

/** Dice rattle: a handful of brittle clicks with a low tumble at the start. */
export function playDiceRattle(): void {
	withSfx((ctx, now) => {
		tone(ctx, { freq: 150, endFreq: 78, type: "triangle", start: now, duration: 0.09, gain: 0.14 });
		const clicks = [0, 0.055, 0.105, 0.16, 0.225, 0.29] as const;
		for (const [index, offset] of clicks.entries()) {
			noise(ctx, {
				start: now + offset,
				duration: 0.036,
				gain: 0.15 - index * 0.015,
				type: "bandpass",
				freqStart: 1350 + index * 240,
				freqEnd: 900 + index * 120,
				q: 2.2,
				attack: 0.003,
			});
		}
		tone(ctx, {
			freq: 720,
			endFreq: 520,
			type: "square",
			start: now + 0.315,
			duration: 0.045,
			gain: 0.045,
		});
	});
}

/** Short, soft navigation blip for each space stepped through. */
export function playShipStep(stepIndex = 0): void {
	withSfx((ctx, now) => {
		const lift = Math.min(stepIndex, 10) * 22;
		tone(ctx, {
			freq: 540 + lift,
			endFreq: 690 + lift,
			type: "triangle",
			start: now,
			duration: 0.055,
			gain: 0.06,
			attack: 0.006,
		});
	});
}

/** Wormhole hyperspace whoosh: rising filtered noise plus a sweeping carrier. */
export function playWormholeWarp(): void {
	withSfx((ctx, now) => {
		noise(ctx, {
			start: now,
			duration: 0.55,
			gain: 0.2,
			type: "bandpass",
			freqStart: 240,
			freqEnd: 3400,
			q: 1.8,
			attack: 0.08,
		});
		noise(ctx, {
			start: now + 0.42,
			duration: 0.46,
			gain: 0.15,
			type: "bandpass",
			freqStart: 2800,
			freqEnd: 320,
			q: 1.4,
			attack: 0.03,
		});
		tone(ctx, {
			freq: 165,
			endFreq: 1320,
			type: "sine",
			start: now,
			duration: 0.5,
			gain: 0.13,
			attack: 0.06,
		});
		tone(ctx, {
			freq: 1320,
			endFreq: 220,
			type: "triangle",
			start: now + 0.44,
			duration: 0.42,
			gain: 0.1,
			attack: 0.02,
		});
	});
}

/** Black Hole Event Horizon: low, ominous sub rumble. */
export function playBlackHoleRumble(): void {
	withSfx((ctx, now) => {
		tone(ctx, {
			freq: 52,
			endFreq: 29,
			type: "sine",
			start: now,
			duration: 1.15,
			gain: 0.3,
			attack: 0.08,
		});
		tone(ctx, {
			freq: 68,
			endFreq: 37,
			type: "sawtooth",
			start: now + 0.04,
			duration: 0.95,
			gain: 0.09,
			attack: 0.1,
		});
		noise(ctx, {
			start: now,
			duration: 1.05,
			gain: 0.18,
			type: "lowpass",
			freqStart: 150,
			freqEnd: 70,
			q: 0.8,
			attack: 0.14,
		});
	});
}

/** Credit chime: bright three-note confirmation. */
export function playCreditChime(): void {
	withSfx((ctx, now) => {
		tone(ctx, { freq: 880, type: "triangle", start: now, duration: 0.24, gain: 0.1 });
		tone(ctx, {
			freq: 1174.66,
			type: "triangle",
			start: now + 0.065,
			duration: 0.28,
			gain: 0.085,
		});
		tone(ctx, {
			freq: 1567.98,
			type: "sine",
			start: now + 0.13,
			duration: 0.36,
			gain: 0.075,
		});
	});
}

/** Outpost construction: mechanical thump, latch click, and power-up chord. */
export function playOutpostBuild(): void {
	withSfx((ctx, now) => {
		tone(ctx, {
			freq: 142,
			endFreq: 62,
			type: "sine",
			start: now,
			duration: 0.18,
			gain: 0.22,
			attack: 0.008,
		});
		noise(ctx, {
			start: now + 0.035,
			duration: 0.06,
			gain: 0.11,
			type: "highpass",
			freqStart: 1200,
			q: 1,
			attack: 0.003,
		});
		tone(ctx, {
			freq: 620,
			endFreq: 880,
			type: "triangle",
			start: now + 0.08,
			duration: 0.18,
			gain: 0.11,
		});
		tone(ctx, { freq: 523.25, type: "sine", start: now + 0.17, duration: 0.35, gain: 0.075 });
		tone(ctx, { freq: 783.99, type: "sine", start: now + 0.17, duration: 0.35, gain: 0.065 });
	});
}
