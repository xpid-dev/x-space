/**
 * Zero-asset sound effects, synthesised with the Web Audio API.
 *
 * Every sound below is built from oscillators and shaped white noise — there is
 * no audio file, no fetch and no CDN in this folder. The module is a browser
 * module (not a Svelte module): `GameSession` calls it through an injected
 * `AudioHub`, so the engine, the store and the tests all keep working with no
 * AudioContext, no browser and no speakers (a hub created without an
 * AudioContext is silent, never an exception).
 *
 * Two rules keep the mix honest at the shared hotseat screen:
 *
 * 1. every sound is quiet (peak gain ≤ 0.2) and short (≤ 0.75 s), because a
 *    sound that outranks the voice of the game is noise, not feedback;
 * 2. the mute switch wins — a muted hub never touches the AudioContext, and
 *    the preference persists in `localStorage` across reloads.
 */

import { BLACK_HOLE_INDEX } from "$lib/engine/board";
import type { Movement } from "$lib/engine/types";

/** Every sound this file can synthesise. */
export type SfxId = "dice" | "step" | "warp" | "hole" | "credit" | "build";

/** A minimal `Storage` shape, so tests (and private browsing) can substitute. */
export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** A place that can synthesise sounds. The UI and the session share one hub. */
export interface AudioHub {
	/** True while sound is switched off (persisted, checked before each play). */
	muted(): boolean;
	/** Switch sound on or off, and remember the choice. */
	setMuted(muted: boolean): void;
	/** Play one sound (does nothing while muted or with no AudioContext). */
	play(id: SfxId): void;
	/** Play a short cascade, one sound `gapMs` after the previous. */
	sequence(ids: readonly SfxId[], gapMs?: number): void;
}

/** `localStorage` key holding the mute preference (`"1"` = muted). */
export const MUTE_KEY = "space-monopoly:muted";

/** How many step blips one long flight pays (a warp cascade stays short). */
const STEP_CAP = 6;

/** A private `Storage` for tests and harnesses: capped, never throws. */
export class MemoryStorage implements StorageLike {
	#items = new Map<string, string>();

	constructor(entries: readonly (readonly [string, string])[] = []) {
		for (const [key, value] of entries) this.#items.set(key, value);
	}

	getItem(key: string): string | null {
		return this.#items.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.#items.set(key, value);
	}

	removeItem(key: string): void {
		this.#items.delete(key);
	}
}

/** The browser's `localStorage`, when there is one that actually answers. */
export function liveStorage(): StorageLike | undefined {
	try {
		const storage = (globalThis as { localStorage?: StorageLike }).localStorage;
		return storage !== undefined && typeof storage.getItem === "function" ? storage : undefined;
	} catch {
		return undefined;
	}
}

/** Read the persisted mute preference (default: sound on). */
export function isMuted(storage: StorageLike | undefined = liveStorage()): boolean {
	try {
		return storage?.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

/** Persist the mute preference; private browsing simply keeps the in-memory flag. */
export function writeMuted(muted: boolean, storage: StorageLike | undefined = liveStorage()): void {
	try {
		if (muted) storage?.setItem(MUTE_KEY, "1");
		else storage?.removeItem(MUTE_KEY);
	} catch {
		// A storage layer that throws is still not allowed to break the game.
	}
}

/** Where an AudioContext comes from, when this platform has any. */
export function liveAudioContext(): (() => AudioContext) | undefined {
	const Ctor =
		typeof globalThis.AudioContext === "function"
			? globalThis.AudioContext
			: (
					globalThis as unknown as {
						webkitAudioContext?: new (options?: AudioContextOptions) => AudioContext;
					}
				).webkitAudioContext;
	return Ctor === undefined ? undefined : () => new Ctor();
}

/* -------------------------------------------------------------------------- */
/* Synthesis                                                                  */
/* -------------------------------------------------------------------------- */

/** One scheduled moment of sound: an oscillator blip or a filtered noise burst. */
interface ToneBlip {
	kind: "tone";
	/** Seconds after the start of its sound, not of the whole cascade. */
	at: number;
	dur: number;
	gain: number;
	type: OscillatorType;
	/** Frequency at `at`, and where it glides to (the same value ends the glide early). */
	from: number;
	to: number;
}

interface NoiseBlip {
	kind: "noise";
	at: number;
	dur: number;
	gain: number;
	filter: BiquadFilterType;
	from: number;
	to: number;
	q: number;
}

type Voice = ToneBlip | NoiseBlip;

/**
 * One entry per sound, as pure data: each voice names its gain and its length
 * (peak 0.2, 0.75 s max). Everything glides, nothing clicks.
 */
const SOUND: Readonly<Record<SfxId, readonly Voice[]>> = {
	// The dice rattle: four filtered noise pellets and one high tick on the end.
	dice: [
		{
			kind: "noise",
			at: 0,
			dur: 0.032,
			gain: 0.18,
			filter: "highpass",
			from: 2400,
			to: 1800,
			q: 1,
		},
		{
			kind: "noise",
			at: 0.055,
			dur: 0.028,
			gain: 0.15,
			filter: "highpass",
			from: 2600,
			to: 2000,
			q: 1,
		},
		{
			kind: "noise",
			at: 0.105,
			dur: 0.03,
			gain: 0.13,
			filter: "highpass",
			from: 2200,
			to: 1600,
			q: 1,
		},
		{
			kind: "noise",
			at: 0.15,
			dur: 0.05,
			gain: 0.12,
			filter: "highpass",
			from: 3200,
			to: 2400,
			q: 0.8,
		},
		{ kind: "tone", at: 0.15, dur: 0.09, gain: 0.07, type: "square", from: 1180, to: 920 },
	],
	// A ship stepping into a new space: the shortest sound on the board.
	step: [{ kind: "tone", at: 0, dur: 0.1, gain: 0.05, type: "square", from: 680, to: 960 }],
	// Warp: the board tilts. Noise sweeps up through a narrowing band while a
	// sine doppler rides on top of it.
	warp: [
		{
			kind: "noise",
			at: 0,
			dur: 0.55,
			gain: 0.16,
			filter: "bandpass",
			from: 420,
			to: 3200,
			q: 1.4,
		},
		{ kind: "tone", at: 0.05, dur: 0.5, gain: 0.05, type: "sine", from: 240, to: 1240 },
	],
	// The Event Horizon: everything low, slow and slightly wrong.
	hole: [
		{ kind: "tone", at: 0, dur: 0.7, gain: 0.2, type: "sine", from: 58, to: 44 },
		{ kind: "tone", at: 0, dur: 0.7, gain: 0.14, type: "sine", from: 41, to: 31 },
		{
			kind: "noise",
			at: 0,
			dur: 0.65,
			gain: 0.07,
			filter: "lowpass",
			from: 240,
			to: 90,
			q: 0.7,
		},
	],
	// Credits landing in the hold: the two-note cash-register chime.
	credit: [
		{ kind: "tone", at: 0, dur: 0.13, gain: 0.09, type: "triangle", from: 1318.5, to: 1318.5 },
		{
			kind: "tone",
			at: 0.09,
			dur: 0.22,
			gain: 0.09,
			type: "triangle",
			from: 1975.5,
			to: 1975.5,
		},
	],
	// An Outpost parks: one structural thunk, then the confirmation chime.
	build: [
		{
			kind: "noise",
			at: 0,
			dur: 0.05,
			gain: 0.12,
			filter: "lowpass",
			from: 900,
			to: 500,
			q: 0.6,
		},
		{ kind: "tone", at: 0.05, dur: 0.18, gain: 0.06, type: "square", from: 523, to: 784 },
	],
};

/** One second of white noise, cut once per hub and handed to every noise blip. */
function hissBuffer(ctx: AudioContext): AudioBuffer {
	const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	let state = 0x2f6e2b1;
	for (let i = 0; i < data.length; i++) {
		// A tiny xorshift keeps the hiss identical per hub instead of leaning
		// on `Math.random`; no listener has ever heard the difference, and
		// determinism here is about cost, not fidelity.
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		data[i] = ((state >>> 0) % 2048) / 1024 - 1;
	}
	return buffer;
}

/** Paint one voice into `bus` at the absolute context time `at` + its offset. */
function paintVoice(
	ctx: AudioContext,
	bus: GainNode,
	hiss: AudioBuffer,
	voice: Voice,
	at: number,
): void {
	const start = at + voice.at;
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(Math.max(voice.gain, 0.0001), start);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + voice.dur);
	gain.connect(bus);

	let source: AudioScheduledSourceNode;

	if (voice.kind === "tone") {
		const osc = ctx.createOscillator();
		osc.type = voice.type;
		osc.frequency.setValueAtTime(voice.from, start);
		if (voice.to !== voice.from) {
			osc.frequency.exponentialRampToValueAtTime(voice.to, start + voice.dur * 0.9);
		}
		osc.connect(gain);
		source = osc;
	} else {
		const sourceNode = ctx.createBufferSource();
		sourceNode.buffer = hiss;
		sourceNode.loop = true;
		const filter = ctx.createBiquadFilter();
		filter.type = voice.filter;
		filter.Q.value = voice.q;
		filter.frequency.setValueAtTime(voice.from, start);
		if (voice.to !== voice.from) {
			filter.frequency.exponentialRampToValueAtTime(voice.to, start + voice.dur * 0.9);
		}
		sourceNode.connect(filter);
		filter.connect(gain);
		source = sourceNode;
	}

	source.start(start);
	source.stop(start + voice.dur + 0.02);
}

/** The hub a session calls: what a hub owes the game, nothing more. */
export function createAudioHub(
	options: {
		storage?: StorageLike | undefined;
		context?: (() => AudioContext | null) | undefined;
	} = {},
): AudioHub {
	const storage = options.storage !== undefined ? options.storage : liveStorage();
	const contextFactory = options.context !== undefined ? options.context : liveAudioContext();

	let muted = isMuted(storage);
	let context: AudioContext | null | undefined;
	let bus: GainNode | null = null;
	let hiss: AudioBuffer | undefined;

	/** The one AudioContext this hub owns, or `null` when the platform has none. */
	function ctx(): AudioContext | null {
		if (context === undefined) {
			try {
				const made = contextFactory?.() ?? null;
				if (made === null) {
					context = null;
				} else {
					context = made;
					const busNode = made.createGain();
					busNode.gain.value = 0.9;
					busNode.connect(made.destination);
					bus = busNode;
					hiss = hissBuffer(made);
				}
			} catch {
				context = null;
				bus = null;
			}
		}
		if (context === null || bus === null || hiss === undefined) return null;

		try {
			// Chrome parks a fresh context until a gesture releases it; every
			// play happens inside a click handler, so this is where it wakes up.
			if (context.state === "suspended") void context.resume().catch(() => undefined);
			return context.state === "running" ? context : null;
		} catch {
			return null;
		}
	}

	return {
		muted: () => muted,
		setMuted: (value: boolean) => {
			muted = value;
			writeMuted(value, storage);
		},
		play: (id: SfxId) => {
			if (muted) return;
			const now = ctx();
			if (now === null || bus === null || hiss === undefined) return;
			try {
				for (const voice of SOUND[id] ?? []) {
					paintVoice(now, bus, hiss, voice, now.currentTime + 0.015);
				}
			} catch {
				// A sound that cannot be synthesised is skipped, never fatal.
			}
		},
		sequence: (ids: readonly SfxId[], gapMs = 70) => {
			if (muted || ids.length === 0) return;
			const now = ctx();
			if (now === null || bus === null || hiss === undefined) return;
			try {
				const t0 = now.currentTime + 0.015;
				for (let i = 0; i < ids.length; i++) {
					const sounds = SOUND[ids[i]];
					if (sounds === undefined) continue;
					for (const voice of sounds) {
						paintVoice(now, bus, hiss, voice, t0 + (i * gapMs) / 1000);
					}
				}
			} catch {
				// Same deal as `play`: silence beats a broken turn.
			}
		},
	};
}

/** The one hub a browser page shares (lazily created on first sound). */
let defaultHub: AudioHub | undefined;

/** The hub the session and the command deck both talk to. */
export function defaultAudioHub(): AudioHub {
	defaultHub ??= createAudioHub();
	return defaultHub;
}

/* -------------------------------------------------------------------------- */
/* What the session hears                                                     */
/* -------------------------------------------------------------------------- */

/**
 * The cascade one roll earns, in play order: the dice rattle, one step blip per
 * space flown (capped, so even a 14-space warp cascade stays short), the warp
 * whoosh, the Event Horizon rumble, and a chime whenever credits changed hands
 * on the way. A ship that stayed trapped hears only the rumble.
 */
export function flightSounds(flight: Movement | null, trapped = false): SfxId[] {
	if (flight === null) return trapped ? ["hole"] : [];

	const steps = Math.min(flight.hop.length, STEP_CAP);
	const sounds: SfxId[] = ["dice", ...new Array<SfxId>(steps).fill("step")];
	if (flight.warpFrom !== null) sounds.push("warp");
	if (flight.position === BLACK_HOLE_INDEX) sounds.push("hole");
	if (flight.grant > 0) sounds.push("credit");

	return sounds;
}

/** The one sound an answered offer earns (the desk and takeovers beep too). */
export function dealSounds(kind: "purchase" | "takeover" | "build" | "liquidation"): SfxId[] {
	return kind === "build" ? ["build"] : ["credit"];
}
