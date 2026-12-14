/**
 * Space Monopoly — zero-asset synthesized Web Audio SFX.
 *
 * Every sound is generated in-browser from oscillators + filtered noise —
 * no audio files are shipped. The AudioContext is created lazily and resumed
 * on user gesture (never before), which is the natural lifecycle for SFX
 * fired by clicks. All entry points are guarded and silent no-ops when the
 * browser refuses audio or the player muted the room.
 *
 * Mute state is persisted to localStorage so the toggle survives reloads.
 */
import type { GameEvent } from "$lib/engine/types";

const MUTE_KEY = "space-monopoly:muted";

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function readStoredMuted(): boolean {
	try {
		if (typeof window !== "undefined" && window.localStorage) {
			return window.localStorage.getItem(MUTE_KEY) === "1";
		}
	} catch {
		// Private mode / storage disabled — default unmuted.
	}
	return false;
}

function writeStoredMuted(muted: boolean): void {
	try {
		if (typeof window !== "undefined" && window.localStorage) {
			window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
		}
	} catch {
		// Ignore storage failures.
	}
}

/** Reactive mute flag — the HUD toggle binds to this. */
export let muted = readStoredMuted();

export function isMuted(): boolean {
	return muted;
}

export function setMuted(next: boolean): void {
	if (muted === next) return;
	muted = next;
	writeStoredMuted(muted);
}

export function toggleMuted(): boolean {
	setMuted(!muted);
	return muted;
}

/** Lazily create / resume the shared AudioContext (user-gesture driven). */
function ensureCtx(): AudioContext | null {
	if (typeof window === "undefined") return null;
	try {
		if (!ctx) {
			const AC =
				window.AudioContext ??
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
			if (!AC) return null;
			ctx = new AC();
		}
		if (ctx.state === "suspended") {
			void ctx.resume().catch(() => {});
		}
		return ctx;
	} catch {
		return null;
	}
}

function getNoiseBuffer(context: AudioContext): AudioBuffer {
	if (noiseBuffer) return noiseBuffer;
	const length = context.sampleRate;
	const buffer = context.createBuffer(1, length, context.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
	noiseBuffer = buffer;
	return buffer;
}

// ── Primitives ───────────────────────────────────────────────────────────────

/** Shape a note: frequency envelope + decay. */
function tone(
	context: AudioContext,
	opts: {
		freq: number;
		freqEnd?: number;
		type?: OscillatorType;
		gain?: number;
		attack?: number;
		decay?: number;
		when?: number;
	},
): void {
	const {
		freq,
		freqEnd,
		type = "sine",
		gain = 0.12,
		attack = 0.008,
		decay = 0.22,
		when = 0,
	} = opts;
	const t0 = context.currentTime + when;
	const osc = context.createOscillator();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, t0);
	if (freqEnd !== undefined)
		osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t0 + attack + decay);
	const amp = context.createGain();
	amp.gain.setValueAtTime(0.0001, t0);
	amp.gain.exponentialRampToValueAtTime(gain, t0 + attack);
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
	osc.connect(amp).connect(context.destination);
	osc.start(t0);
	osc.stop(t0 + attack + decay + 0.05);
}

/** Filtered noise burst — the rattle / whoosh / thud family. */
function noise(
	context: AudioContext,
	opts: {
		gain?: number;
		duration?: number;
		filterFreq?: number;
		filterEnd?: number;
		type?: BiquadFilterType;
		when?: number;
		q?: number;
	},
): void {
	const {
		gain = 0.1,
		duration = 0.18,
		filterFreq = 1200,
		filterEnd,
		type = "bandpass",
		when = 0,
		q = 1.2,
	} = opts;
	const t0 = context.currentTime + when;
	const source = context.createBufferSource();
	source.buffer = getNoiseBuffer(context);
	const filter = context.createBiquadFilter();
	filter.type = type;
	filter.frequency.setValueAtTime(filterFreq, t0);
	if (filterEnd !== undefined)
		filter.frequency.exponentialRampToValueAtTime(Math.max(filterEnd, 20), t0 + duration);
	filter.Q.setValueAtTime(q, t0);
	const amp = context.createGain();
	amp.gain.setValueAtTime(0.0001, t0);
	amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
	source.connect(filter).connect(amp).connect(context.destination);
	source.start(t0);
	source.stop(t0 + duration + 0.05);
}

/** Skip everything when the room is muted (or hardware audio is unavailable). */
function shouldSkip(): boolean {
	return muted;
}

/** Safely schedule a sound; failures never crash the game. */
function safe(fn: (context: AudioContext) => void): void {
	if (shouldSkip()) return;
	const context = ensureCtx();
	if (!context) return;
	try {
		fn(context);
	} catch {
		// Audio is a nicety — never let it break gameplay.
	}
}

// ── SFX ──────────────────────────────────────────────────────────────────────

/** Dice rattle — quick band-passed click bursts. */
export function diceRattle(): void {
	safe((context) => {
		for (const [i, when] of [0, 0.05, 0.11].entries()) {
			noise(context, {
				gain: i === 2 ? 0.13 : 0.09,
				duration: 0.06,
				filterFreq: 1900 + i * 500,
				when,
			});
		}
		tone(context, { freq: 760, type: "square", gain: 0.035, decay: 0.05, when: 0.14 });
	});
}

/** Warp whoosh — filtered noise sweep + rising shimmer, for wormhole jumps. */
export function warpWhoosh(): void {
	safe((context) => {
		noise(context, {
			gain: 0.16,
			duration: 0.42,
			filterFreq: 4800,
			filterEnd: 320,
			type: "bandpass",
			q: 1.6,
		});
		tone(context, { freq: 240, freqEnd: 940, type: "sine", gain: 0.1, attack: 0.05, decay: 0.4 });
		tone(context, {
			freq: 1240,
			freqEnd: 2290,
			type: "triangle",
			gain: 0.028,
			attack: 0.08,
			decay: 0.34,
			when: 0.05,
		});
	});
}

/** Black Hole rumble — low layered oscillators with a tremolo tail. */
export function blackHoleRumble(): void {
	safe((context) => {
		for (const [i, freq] of [46, 56, 34].entries()) {
			tone(context, {
				freq,
				type: "sine",
				gain: i === 2 ? 0.22 : 0.14,
				attack: 0.06,
				decay: 0.55,
				when: i * 0.02,
			});
		}
		noise(context, { gain: 0.05, duration: 0.6, filterFreq: 90, filterEnd: 45, type: "lowpass" });
	});
}

/** Credit chime — bright two-note arrival. */
export function creditsChime(): void {
	safe((context) => {
		tone(context, { freq: 1318, type: "sine", gain: 0.09, decay: 0.16 });
		tone(context, { freq: 1976, type: "sine", gain: 0.075, attack: 0.01, decay: 0.26, when: 0.07 });
	});
}

/** Rent clink — a tighter, slightly darker cousin of the credits chime. */
export function rentChime(): void {
	safe((context) => {
		tone(context, { freq: 1567, type: "triangle", gain: 0.08, decay: 0.12 });
		tone(context, {
			freq: 1174,
			type: "triangle",
			gain: 0.06,
			attack: 0.012,
			decay: 0.2,
			when: 0.05,
		});
	});
}

/** Outpost build — triadic confirmation arpeggio. */
export function buildConfirm(): void {
	safe((context) => {
		tone(context, { freq: 523, type: "triangle", gain: 0.1, attack: 0.006, decay: 0.14 });
		tone(context, {
			freq: 659,
			type: "triangle",
			gain: 0.1,
			attack: 0.006,
			decay: 0.16,
			when: 0.09,
		});
		tone(context, {
			freq: 784,
			type: "triangle",
			gain: 0.12,
			attack: 0.006,
			decay: 0.3,
			when: 0.18,
		});
	});
}

/** Card flip — soft noise sweep + pluck. */
export function cardFlip(): void {
	safe((context) => {
		noise(context, {
			gain: 0.07,
			duration: 0.16,
			filterFreq: 2600,
			filterEnd: 700,
			type: "bandpass",
			q: 0.8,
		});
		tone(context, { freq: 880, type: "triangle", gain: 0.06, decay: 0.1, when: 0.05 });
	});
}

/** Black Hole escape — a rising power-up sweep. */
export function escapeWhoosh(): void {
	safe((context) => {
		noise(context, {
			gain: 0.12,
			duration: 0.34,
			filterFreq: 700,
			filterEnd: 4200,
			type: "bandpass",
			q: 1.4,
		});
		tone(context, { freq: 300, freqEnd: 1180, type: "sine", gain: 0.09, attack: 0.03, decay: 0.3 });
	});
}

/** Bankruptcy — downward minor descent + a low thud. */
export function bankruptTone(): void {
	safe((context) => {
		tone(context, { freq: 392, type: "sawtooth", gain: 0.05, attack: 0.02, decay: 0.22 });
		tone(context, {
			freq: 311,
			type: "sawtooth",
			gain: 0.05,
			attack: 0.02,
			decay: 0.24,
			when: 0.18,
		});
		tone(context, {
			freq: 233,
			type: "triangle",
			gain: 0.09,
			attack: 0.03,
			decay: 0.5,
			when: 0.38,
		});
		noise(context, { gain: 0.06, duration: 0.4, filterFreq: 180, type: "lowpass", when: 0.3 });
	});
}

/** Victory fanfare — rising major arpeggio + pad shimmer. */
export function victoryFanfare(): void {
	safe((context) => {
		const notes = [523, 659, 784, 1046];
		for (const [i, freq] of notes.entries()) {
			tone(context, {
				freq,
				type: "triangle",
				gain: 0.1,
				attack: 0.01,
				decay: 0.3,
				when: i * 0.11,
			});
		}
		tone(context, {
			freq: 1318,
			type: "triangle",
			gain: 0.07,
			attack: 0.04,
			decay: 0.7,
			when: 0.45,
		});
		noise(context, { gain: 0.03, duration: 0.8, filterFreq: 6000, type: "highpass", when: 0.3 });
	});
}

// ── Sequence helper ──────────────────────────────────────────────────────────

export interface MovementSequenceOpts {
	/** Total animation duration in ms (steps are spaced across it). */
	totalMs?: number;
	/** Waypoint index where the wormhole warp fires (optional). */
	warpAt?: number;
	/** Waypoint index where the Earth grant lands (optional). */
	grantAt?: number;
}

/**
 * Schedule the step blips, warp whoosh and Earth-grant chime for one roll,
 * spaced to match the ship-token animation. All sounds fire together with the
 * animation; if the tab is muted or the animation is skipped, callers pass
 * `totalMs <= 0` to suppress the sequence.
 */
export function movementSequence(pathLength: number, opts: MovementSequenceOpts = {}): void {
	if (muted || pathLength <= 0) return;
	const context = ensureCtx();
	if (!context) return;
	const totalMs = Math.max(0, opts.totalMs ?? 900);
	if (totalMs <= 0) return;
	const stepMs = totalMs / pathLength;
	try {
		for (let i = 0; i < pathLength; i++) {
			const progress = (i + 1) / pathLength;
			const when = (i / pathLength) * (totalMs / 1000);
			const freq = 300 + progress * 380;
			const t0 = context.currentTime + when;
			const osc = context.createOscillator();
			osc.type = "triangle";
			osc.frequency.setValueAtTime(freq, t0);
			const amp = context.createGain();
			amp.gain.setValueAtTime(0.0001, t0);
			amp.gain.exponentialRampToValueAtTime(0.065, t0 + 0.01);
			amp.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.09, stepMs / 1000));
			osc.connect(amp).connect(context.destination);
			osc.start(t0);
			osc.stop(t0 + 0.1);
		}
		if (opts.warpAt !== undefined && opts.warpAt >= 0 && opts.warpAt < pathLength) {
			const warpDelay = (opts.warpAt / pathLength) * (totalMs / 1000);
			try {
				warpWhooshWithDelay(context, warpDelay);
			} catch {
				// ignore scheduling failures
			}
		}
		if (opts.grantAt !== undefined && opts.grantAt >= 0 && opts.grantAt < pathLength) {
			const grantDelay = ((opts.grantAt + 1) / pathLength) * (totalMs / 1000);
			try {
				creditsChimeWithDelay(context, grantDelay);
			} catch {
				// ignore scheduling failures
			}
		}
	} catch {
		// Audio is non-essential.
	}
}

/** Warp whoosh with a time offset (used by the movement sequence). */
function warpWhooshWithDelay(context: AudioContext, when: number): void {
	const t0 = context.currentTime + when;
	const source = context.createBufferSource();
	source.buffer = getNoiseBuffer(context);
	const filter = context.createBiquadFilter();
	filter.type = "bandpass";
	filter.frequency.setValueAtTime(4800, t0);
	filter.frequency.exponentialRampToValueAtTime(320, t0 + 0.42);
	filter.Q.setValueAtTime(1.6, t0);
	const amp = context.createGain();
	amp.gain.setValueAtTime(0.0001, t0);
	amp.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
	source.connect(filter).connect(amp).connect(context.destination);
	source.start(t0);
	source.stop(t0 + 0.5);
	const osc = context.createOscillator();
	osc.type = "sine";
	osc.frequency.setValueAtTime(240, t0);
	osc.frequency.exponentialRampToValueAtTime(940, t0 + 0.35);
	const amp2 = context.createGain();
	amp2.gain.setValueAtTime(0.0001, t0);
	amp2.gain.exponentialRampToValueAtTime(0.1, t0 + 0.06);
	amp2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
	osc.connect(amp2).connect(context.destination);
	osc.start(t0);
	osc.stop(t0 + 0.5);
}

/** Credits chime with a time offset (used by the movement sequence). */
function creditsChimeWithDelay(context: AudioContext, when: number): void {
	const t0 = context.currentTime + when;
	const tones = [1318, 1976];
	const gains = [0.09, 0.075];
	for (const [i, freq] of tones.entries()) {
		const osc = context.createOscillator();
		osc.type = "sine";
		osc.frequency.setValueAtTime(freq, t0 + i * 0.07);
		const amp = context.createGain();
		amp.gain.setValueAtTime(0.0001, t0 + i * 0.07);
		amp.gain.exponentialRampToValueAtTime(gains[i], t0 + i * 0.07 + 0.01);
		amp.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.07 + 0.2);
		osc.connect(amp).connect(context.destination);
		osc.start(t0 + i * 0.07);
		osc.stop(t0 + i * 0.07 + 0.3);
	}
}

/**
 * Play the post-animation event sounds for a roll. Called after the token
 * animation settles (or immediately in reduced-motion).
 */
export function playRollEvents(events: GameEvent[]): void {
	if (muted) return;
	for (const event of events) {
		switch (event.type) {
			case "card":
				// The card dialog plays its own flip sound (see ActionDialogs).
				break;
			case "upgrade":
				buildConfirm();
				break;
			case "purchase":
				creditsChime();
				break;
			case "rent":
				rentChime();
				break;
			case "escape":
				escapeWhoosh();
				break;
			case "trapped":
				blackHoleRumble();
				break;
			case "bankrupt":
				bankruptTone();
				break;
			case "victory":
				// The victory dialog plays its own fanfare (see ActionDialogs).
				break;
			case "sell-upgrade":
			case "mortgage":
			case "takeover":
				creditsChime();
				break;
			case "earth-grant":
				// Handled inside the movement sequence (timed to the grant moment).
				break;
			default:
				break;
		}
	}
}
