/**
 * Zero-asset synthesized sound effects (Milestone 4, docs/5-milestone-polish.md §3).
 *
 * Every cue is generated at runtime with the browser's native Web Audio API —
 * no samples, no network, no assets. The module is written as a small factory
 * (`createSfx`) over an injectable `SfxEnv` (storage + AudioContext factory) so
 * the headless Vitest suite can drive it with a fake context and assert that
 * synthesis happens exactly when the match is unmuted. The browser singleton
 * `sfx` at the bottom is what the UI components call.
 *
 * Autoplay-policy note: browsers only allow an AudioContext to start AFTER a
 * user gesture, so the context is created LAZILY on the first cue and
 * `resume()`d whenever it sits suspended — every cue is fired from a pointer
 * interaction, so playback works from the first click onward.
 */

import type { StorageLike } from "$lib/stores/persistence";

/** The synthesized cues this build ships. Keep in sync with the Field Manual copy. */
export type SoundCue = "dice" | "step" | "warp" | "blackhole" | "credit" | "build" | "pay" | "ui";

/** Storage seam so tests (and headless runs) can drive the synth without a browser. */
export interface SfxEnv {
	readonly storage: StorageLike | null;
	/** Create a fresh audio context, or return null where the platform has none. */
	createContext(): SfxAudioContext | null;
}

/* --------------------------- structural Web Audio ---------------------------- */
/* Structural mirrors of the few Web Audio types the synth needs. A real
   `AudioContext` satisfies `SfxAudioContext`; the unit tests inject a fake. */

interface SfxParam {
	value: number;
	setValueAtTime(value: number, startTime: number): void;
	exponentialRampToValueAtTime(value: number, endTime: number): void;
}

interface SfxNode {
	connect(destination: SfxNode): void;
}

interface SfxGain extends SfxNode {
	gain: SfxParam;
}

interface SfxFilter extends SfxNode {
	type: string;
	frequency: SfxParam;
	Q: SfxParam;
}

interface SfxOscillator extends SfxNode {
	type: string;
	frequency: SfxParam;
	start(when: number): void;
	stop(when: number): void;
}

interface SfxBuffer {
	length: number;
	sampleRate: number;
	numberOfChannels: number;
	getChannelData(channel: number): Float32Array;
}

interface SfxSource extends SfxNode {
	buffer: SfxBuffer | null;
	start(when: number): void;
	stop(when: number): void;
}

export interface SfxAudioContext {
	currentTime: number;
	destination: SfxNode;
	state: string;
	resume(): void;
	createOscillator(): SfxOscillator;
	createGain(): SfxGain;
	createFilter(): SfxFilter;
	createBufferSource(): SfxSource;
	createBuffer(seconds: number): SfxBuffer;
}

/* --------------------------------- the API ---------------------------------- */

export interface Sfx {
	muted(): boolean;
	setMuted(muted: boolean): void;
	/** Silence everything while the tab is hidden (paused when false). */
	setTabVisible(visible: boolean): void;
	/** Fire one cue, `at` seconds in the future (0 = now). Silent when muted or hidden. */
	play(cue: SoundCue, at?: number): void;
}

const MUTE_KEY = "space-monopoly.muted";

/** Master bus level — loud enough to read over ship ambience, never startling. */
const MASTER_LEVEL = 0.24;

/** Adapt the platform's native AudioContext (prefixed-build safe). */
function nativeContext(): SfxAudioContext | null {
	type Native = {
		currentTime: number;
		destination: SfxNode;
		state: string;
		sampleRate: number;
		resume(): Promise<void> | void;
		createOscillator(): SfxOscillator;
		createGain(): SfxGain;
		createBiquadFilter(): SfxFilter;
		createBufferSource(): SfxSource;
		createBuffer(channels: number, length: number, sampleRate: number): SfxBuffer;
	};
	const host = globalThis as { AudioContext?: new (opts?: { latencyHint?: string }) => Native };
	const Ctor = host.AudioContext;
	if (typeof Ctor !== "function") return null;
	try {
		const real = new Ctor({ latencyHint: "interactive" });
		return {
			get currentTime() {
				return real.currentTime;
			},
			destination: real.destination,
			get state() {
				return real.state;
			},
			resume() {
				void real.resume();
			},
			createOscillator: () => real.createOscillator(),
			createGain: () => real.createGain(),
			createFilter: () => real.createBiquadFilter(),
			createBufferSource: () => real.createBufferSource(),
			createBuffer(seconds) {
				const length = Math.max(1, Math.floor(real.sampleRate * seconds));
				return real.createBuffer(1, length, real.sampleRate);
			},
		};
	} catch {
		return null;
	}
}

function nativeStorage(): StorageLike | null {
	try {
		const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
		if (!ls || typeof ls.getItem !== "function" || typeof ls.setItem !== "function") return null;
		return {
			getItem: (k) => ls.getItem(k),
			setItem: (k, v) => ls.setItem(k, v),
			removeItem: (k) => ls.removeItem(k),
		};
	} catch {
		return null;
	}
}

/** The environment the UI singleton runs against (may be fully headless). */
export function defaultSfxEnv(): SfxEnv {
	return { storage: nativeStorage(), createContext: nativeContext };
}

/**
 * Build a synth over an environment. `play()` is a total function: muted,
 * headless (no context) and half-dead-device states all degrade to silence,
 * never to an exception — the view fires cues from click handlers, where a
 * throw would bubble into unrelated gameplay input.
 */
export function createSfx(env: SfxEnv): Sfx {
	let context: SfxAudioContext | null = null;
	let master: SfxGain | null = null;
	let noiseBuffer: SfxBuffer | null = null;
	let tabVisible = true;

	const readMuted = (): boolean => {
		try {
			return env.storage?.getItem(MUTE_KEY) === "1";
		} catch {
			return false;
		}
	};

	const writeMuted = (muted: boolean): void => {
		try {
			env.storage?.setItem(MUTE_KEY, muted ? "1" : "0");
		} catch {
			/* storage may throw (private mode) — audio keeps working anyway */
		}
	};

	function ensureContext(): SfxAudioContext | null {
		if (context !== null) {
			if (context.state === "suspended") context.resume();
			return context;
		}
		try {
			const created = env.createContext();
			if (created === null) return null;
			const bus = created.createGain();
			bus.gain.value = MASTER_LEVEL;
			bus.connect(created.destination);
			master = bus;
			noiseBuffer = created.createBuffer(1.4);
			const data = noiseBuffer.getChannelData(0);
			for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
			context = created;
			return created;
		} catch {
			return null;
		}
	}

	/* -------- recipe builders (each cue renders a fresh graph, no reuse) ---- */

	/** One shaped oscillator tone: `f1`→`f2` Hz glide over `dur` seconds. */
	function tone(
		type: "sine" | "triangle" | "sawtooth" | "square",
		f1: number,
		f2: number,
		dur: number,
		peak: number,
		at: number,
	): void {
		const c = context;
		const bus = master;
		if (c === null || bus === null) return;
		const osc = c.createOscillator();
		const g = c.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(f1, at);
		if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(f2, at + dur);
		osc.connect(g);
		g.connect(bus);
		g.gain.setValueAtTime(0.0001, at);
		g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.012, dur / 3));
		g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
		osc.start(at);
		osc.stop(at + dur + 0.02);
	}

	/** Noise through a sweeping bandpass — the warp whoosh + dice clack body. */
	function bandNoise(at: number, dur: number, from: number, to: number, q: number, peak: number) {
		const c = context;
		const bus = master;
		if (c === null || bus === null || noiseBuffer === null) return;
		const src = c.createBufferSource();
		src.buffer = noiseBuffer;
		const filter = c.createFilter();
		filter.type = "bandpass";
		filter.frequency.setValueAtTime(from, at);
		filter.frequency.exponentialRampToValueAtTime(to, at + dur);
		filter.Q.setValueAtTime(q, at);
		const g = c.createGain();
		src.connect(filter);
		filter.connect(g);
		g.connect(bus);
		g.gain.setValueAtTime(0.0001, at);
		g.gain.exponentialRampToValueAtTime(peak, at + dur * 0.35);
		g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.03);
		src.start(at);
		src.stop(at + dur + 0.06);
	}

	const RECIPES: Record<SoundCue, (at: number) => void> = {
		/** Dice rattle: three band-swept noise clacks + a settling ping. */
		dice: (at) => {
			bandNoise(at, 0.055, 1900, 720, 1.4, 0.5);
			bandNoise(at + 0.07, 0.045, 2100, 820, 1.4, 0.42);
			bandNoise(at + 0.125, 0.065, 1700, 620, 1.2, 0.34);
			tone("triangle", 262, 262, 0.09, 0.16, at + 0.19);
		},
		/** Ship step blip: one short thruster tick under the token glide. */
		step: (at) => {
			tone("triangle", 760, 1150, 0.05, 0.14, at);
		},
		/** Wormhole warp: band-swept whoosh + a falling sine whistle. */
		warp: (at) => {
			bandNoise(at, 0.34, 420, 3200, 1.6, 0.34);
			tone("sine", 640, 150, 0.3, 0.2, at + 0.04);
		},
		/** Black Hole rumble: low sawtooth drone under a hissing tail. */
		blackhole: (at) => {
			tone("sawtooth", 41, 41, 0.95, 0.5, at);
			tone("sine", 61.5, 61.5, 0.9, 0.26, at + 0.03);
			bandNoise(at + 0.18, 0.5, 900, 160, 1.1, 0.1);
		},
		/** Credit chime: two rising bell blips (money IN). */
		credit: (at) => {
			tone("triangle", 1318, 1318, 0.1, 0.24, at);
			tone("triangle", 1975, 1975, 0.13, 0.22, at + 0.09);
		},
		/** Outpost build confirmation: major arpeggio (all-ears ack). */
		build: (at) => {
			tone("triangle", 523, 523, 0.075, 0.26, at);
			tone("triangle", 659, 659, 0.075, 0.26, at + 0.075);
			tone("triangle", 784, 784, 0.11, 0.26, at + 0.15);
		},
		/** Credit debit: two falling blips (money OUT). */
		pay: (at) => {
			tone("sawtooth", 620, 620, 0.07, 0.16, at);
			tone("sawtooth", 414, 414, 0.11, 0.16, at + 0.075);
		},
		/** UI tick: single clean square click for board/dialog clicks. */
		ui: (at) => {
			tone("square", 1240, 1240, 0.028, 0.12, at);
		},
	};

	return {
		muted: () => readMuted(),
		setMuted(muted: boolean) {
			writeMuted(muted);
		},
		setTabVisible(visible: boolean) {
			tabVisible = visible;
		},
		play(cue: SoundCue, at = 0) {
			if (readMuted() || !tabVisible) return;
			let c = context;
			if (c === null) c = ensureContext();
			if (c === null) return;
			try {
				RECIPES[cue](c.currentTime + at);
			} catch {
				/* a half-dead audio device must never break a turn */
			}
		},
	};
}

/** The UI singleton (browser: native AudioContext + localStorage). */
export const sfx: Sfx = createSfx(defaultSfxEnv());
