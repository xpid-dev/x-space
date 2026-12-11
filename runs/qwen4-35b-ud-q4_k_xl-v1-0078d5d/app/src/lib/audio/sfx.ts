/**
 * Zero-asset synthesized sound effects via the native Web Audio API.
 * Every effect is generated procedurally (oscillators + shaped noise), so the
 * game ships no audio files. The module is safe to import in any environment:
 * without an AudioContext (or while muted) every call is a silent no-op.
 */

/** Every synthesized effect the game can play. */
export type SfxName =
	/** Dice rattle / click on roll. */
	| "dice"
	/** Short ship-step blip (one per space travelled). */
	| "step"
	/** Wormhole warp whoosh. */
	| "warp"
	/** Black Hole low-frequency rumble. */
	| "rumble"
	/** Credit chime (income, grants, takeovers). */
	| "credits"
	/** Outpost / Starbase build confirmation. */
	| "build";

type AudioContextCtor = new () => AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

/** Overall output ceiling so layered effects never clip. */
const MASTER_VOLUME = 0.35;

function getContextClass(): AudioContextCtor | null {
	if (typeof window === "undefined") return null;
	const candidate =
		(window as unknown as Record<string, unknown>).AudioContext ??
		(window as unknown as Record<string, unknown>).webkitAudioContext;
	return typeof candidate === "function" ? (candidate as AudioContextCtor) : null;
}

/**
 * Create (or resume) the AudioContext. Must be called from a user gesture;
 * safe to call repeatedly. Returns true when audio is available.
 */
export function primeAudio(): boolean {
	if (typeof window === "undefined") return false;
	if (ctx === null) {
		const Ctor = getContextClass();
		if (Ctor === null) return false;
		try {
			ctx = new Ctor();
			master = ctx.createGain();
			master.gain.value = MASTER_VOLUME;
			master.connect(ctx.destination);
		} catch {
			ctx = null;
			master = null;
			return false;
		}
	}
	if (ctx.state === "suspended") {
		void ctx.resume().catch(() => undefined);
	}
	return true;
}

/** Enable or silence all effects (persisted by the mute store). */
export function setSfxMuted(value: boolean): void {
	muted = value;
}

/** True while effects are silenced. */
export function isSfxMuted(): boolean {
	return muted;
}

/** True once the AudioContext exists (used by tests/debug UI). */
export function isAudioReady(): boolean {
	return ctx !== null;
}

/** Schedule a simple oscillator envelope. */
function tone(
	at: number,
	duration: number,
	frequency: number,
	options: {
		type?: OscillatorType;
		gain?: number;
		endFrequency?: number;
	} = {},
): void {
	if (ctx === null || master === null) return;
	const osc = ctx.createOscillator();
	const envelope = ctx.createGain();
	osc.type = options.type ?? "sine";
	osc.frequency.setValueAtTime(frequency, at);
	if (options.endFrequency !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(1, options.endFrequency), at + duration);
	}
	const peak = options.gain ?? 0.5;
	envelope.gain.setValueAtTime(0.0001, at);
	envelope.gain.exponentialRampToValueAtTime(peak, at + 0.01);
	envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
	osc.connect(envelope);
	envelope.connect(master);
	osc.start(at);
	osc.stop(at + duration + 0.02);
}

/** Schedule a burst of filtered noise (percussive texture). */
function noise(
	at: number,
	duration: number,
	options: { gain?: number; frequency?: number; q?: number; type?: BiquadFilterType } = {},
): void {
	if (ctx === null || master === null) return;
	const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
	const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < frames; i++) {
		data[i] = Math.random() * 2 - 1;
	}
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	const filter = ctx.createBiquadFilter();
	filter.type = options.type ?? "bandpass";
	filter.frequency.value = options.frequency ?? 2000;
	filter.Q.value = options.q ?? 1;
	const envelope = ctx.createGain();
	const peak = options.gain ?? 0.4;
	envelope.gain.setValueAtTime(peak, at);
	envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
	source.connect(filter);
	filter.connect(envelope);
	envelope.connect(master);
	source.start(at);
	source.stop(at + duration + 0.02);
}

/** Dice rattle: three quick filtered noise clicks with a final clack. */
function playDice(at: number): void {
	noise(at, 0.05, { frequency: 3200, gain: 0.35, q: 2 });
	noise(at + 0.07, 0.05, { frequency: 2600, gain: 0.3, q: 2 });
	noise(at + 0.14, 0.07, { frequency: 2000, gain: 0.4, q: 2 });
	tone(at + 0.16, 0.06, 220, { type: "triangle", gain: 0.25 });
}

/** Ship step: one short rising blip. */
function playStep(at: number, pitch = 1): void {
	tone(at, 0.07, 520 * pitch, { type: "square", gain: 0.16, endFrequency: 700 * pitch });
}

/** Wormhole warp: sweeping whoosh with a doppler tail. */
function playWarp(at: number): void {
	tone(at, 0.55, 160, { type: "sawtooth", gain: 0.3, endFrequency: 1400 });
	tone(at + 0.05, 0.5, 320, { type: "sine", gain: 0.2, endFrequency: 2200 });
	noise(at + 0.1, 0.45, { frequency: 900, gain: 0.25, q: 0.7, type: "lowpass" });
}

/** Black Hole rumble: sub-bass swell with a gritty noise floor. */
function playRumble(at: number): void {
	tone(at, 0.9, 55, { type: "sine", gain: 0.55, endFrequency: 32 });
	tone(at, 0.9, 41, { type: "triangle", gain: 0.35, endFrequency: 28 });
	noise(at, 0.8, { frequency: 120, gain: 0.3, q: 0.5, type: "lowpass" });
}

/** Credit chime: bright two-note power chord. */
function playCredits(at: number): void {
	tone(at, 0.16, 880, { type: "sine", gain: 0.3 });
	tone(at + 0.09, 0.22, 1318.5, { type: "sine", gain: 0.28 });
	tone(at + 0.09, 0.22, 1760, { type: "sine", gain: 0.12 });
}

/** Build confirmation: ascending major arpeggio with a thunk. */
function playBuild(at: number): void {
	tone(at, 0.09, 392, { type: "square", gain: 0.18 });
	tone(at + 0.09, 0.09, 523.25, { type: "square", gain: 0.18 });
	tone(at + 0.18, 0.16, 659.25, { type: "square", gain: 0.2 });
	tone(at + 0.18, 0.2, 98, { type: "sine", gain: 0.35 });
}

/**
 * Play a synthesized effect now. No-ops while muted, before the first user
 * gesture primes the context, or when Web Audio is unavailable.
 */
export function playSfx(name: SfxName): void {
	if (muted || ctx === null || master === null) return;
	const at = ctx.currentTime;
	switch (name) {
		case "dice":
			playDice(at);
			break;
		case "step":
			playStep(at);
			break;
		case "warp":
			playWarp(at);
			break;
		case "rumble":
			playRumble(at);
			break;
		case "credits":
			playCredits(at);
			break;
		case "build":
			playBuild(at);
			break;
	}
}

/**
 * Play one step blip per space travelled, staggered ~70ms apart via the
 * audio clock (no timers). Clamped so long warps stay snappy.
 */
export function playStepSequence(steps: number): void {
	if (muted || ctx === null || master === null) return;
	const count = Math.min(12, Math.max(1, steps));
	const at = ctx.currentTime;
	for (let i = 0; i < count; i++) {
		playStep(at + i * 0.07, 1 + i * 0.04);
	}
}
