/**
 * Zero-asset synthesized SFX (Milestone 4) — the whole soundscape is built
 * from oscillators and filtered noise at runtime; no audio files ship.
 *
 * Design notes:
 *  - The AudioContext is created lazily on the first sound (which always
 *    follows a user gesture — a button press) and resumed if the browser
 *    suspended it, satisfying autoplay policies.
 *  - Every voice is a short envelope on top of the master gain, so effects
 *    layer without clipping; a single master gain also makes muting instant.
 *  - Mute state persists in localStorage and is read synchronously at boot.
 *  - `play(name, delayMs)` schedules ahead on the audio clock, which lets the
 *    bridge stagger simultaneous events (roll + grant + warp) cleanly.
 */

export type SfxName =
	/** Dice rattle: filtered noise ticks landing on the table. */
	| "dice"
	/** Ship step: a short rising blip per tile. */
	| "step"
	/** Wormhole warp: doppler sweep through a band-passed noise wash. */
	| "warp"
	/** Black Hole: low-frequency rumble with a detuned sub. */
	| "blackhole"
	/** Credit chime: bright two-note confirmation (grants, collections). */
	| "credits"
	/** Outpost build: rising construction arpeggio. */
	| "build"
	/** Fuel burn: thruster hiss with a descending pitch. */
	| "fuel"
	/** Victory fanfare: a five-note rise. */
	| "victory";

const MUTE_KEY = "xspace:muted";
const MASTER_LEVEL = 0.2;

type AudioContextCtor = new () => AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();

function readMuted(): boolean {
	try {
		return typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

function persistMuted(): void {
	try {
		localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
	} catch {
		// Private mode — the toggle still works for this session.
	}
}

/** Lazily create (and resume) the shared AudioContext. Null when unsupported. */
function ensureContext(): AudioContext | null {
	if (typeof window === "undefined") return null;
	if (!ctx) {
		const Ctor: AudioContextCtor | undefined =
			window.AudioContext ??
			(window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
		if (!Ctor) return null;
		try {
			ctx = new Ctor();
		} catch {
			return null;
		}
		master = ctx.createGain();
		master.gain.value = MASTER_LEVEL;
		master.connect(ctx.destination);
	}
	if (ctx.state === "suspended") {
		void ctx.resume().catch(() => undefined);
	}
	return ctx;
}

/** One-shot oscillator voice with an exponential decay envelope. */
function tone(
	context: AudioContext,
	at: number,
	options: {
		readonly type: OscillatorType;
		readonly from: number;
		readonly to?: number;
		readonly duration: number;
		readonly gain?: number;
		readonly glide?: "exp" | "lin";
	},
): void {
	const osc = context.createOscillator();
	const env = context.createGain();
	osc.type = options.type;
	osc.frequency.setValueAtTime(options.from, at);
	if (options.to !== undefined) {
		if (options.glide === "lin")
			osc.frequency.linearRampToValueAtTime(options.to, at + options.duration);
		else osc.frequency.exponentialRampToValueAtTime(Math.max(options.to, 1), at + options.duration);
	}
	const peak = options.gain ?? 0.5;
	env.gain.setValueAtTime(0.0001, at);
	env.gain.exponentialRampToValueAtTime(peak, at + 0.012);
	env.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);
	osc.connect(env);
	env.connect(master!);
	osc.start(at);
	osc.stop(at + options.duration + 0.05);
}

/** Cached white-noise buffer (2s, reused by every noise voice). */
let noiseBuffer: AudioBuffer | null = null;

function noise(
	context: AudioContext,
	at: number,
	duration: number,
	gain: number,
	filterHz: number,
): void {
	if (!noiseBuffer) {
		noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
	}
	const source = context.createBufferSource();
	source.buffer = noiseBuffer;
	const filter = context.createBiquadFilter();
	filter.type = "bandpass";
	filter.frequency.value = filterHz;
	filter.Q.value = 0.9;
	const env = context.createGain();
	env.gain.setValueAtTime(0.0001, at);
	env.gain.exponentialRampToValueAtTime(gain, at + 0.008);
	env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
	source.connect(filter);
	filter.connect(env);
	env.connect(master!);
	source.start(at, Math.random() * 1.5, duration + 0.1);
}

/** Dice rattle: four scattered ticks, the last one accented. */
function playDice(context: AudioContext, at: number): void {
	const ticks = [0, 0.07, 0.13, 0.22];
	ticks.forEach((offset, index) => {
		noise(context, at + offset, 0.05, index === ticks.length - 1 ? 0.7 : 0.35, 2400 + index * 300);
	});
	tone(context, at + 0.22, { type: "triangle", from: 320, to: 180, duration: 0.09, gain: 0.25 });
}

/** Ship step: a quick rising blip. */
function playStep(context: AudioContext, at: number): void {
	tone(context, at, { type: "sine", from: 540, to: 820, duration: 0.07, gain: 0.3 });
}

/** Wormhole warp: an upward doppler sweep wrapped in a noise wash. */
function playWarp(context: AudioContext, at: number): void {
	tone(context, at, { type: "sine", from: 160, to: 1500, duration: 0.42, gain: 0.4 });
	tone(context, at + 0.05, { type: "sawtooth", from: 90, to: 700, duration: 0.36, gain: 0.12 });
	noise(context, at, 0.45, 0.3, 900);
	tone(context, at + 0.4, { type: "sine", from: 1500, to: 400, duration: 0.18, gain: 0.2 });
}

/** Black Hole: a swelling low rumble with a detuned sub oscillator. */
function playBlackHole(context: AudioContext, at: number): void {
	tone(context, at, { type: "sine", from: 62, to: 34, duration: 0.9, gain: 0.7 });
	tone(context, at, { type: "sine", from: 58, to: 31, duration: 0.9, gain: 0.5 });
	tone(context, at + 0.1, { type: "triangle", from: 120, to: 60, duration: 0.6, gain: 0.15 });
	noise(context, at + 0.05, 0.7, 0.12, 140);
}

/** Credit chime: bright two-note confirmation. */
function playCredits(context: AudioContext, at: number): void {
	tone(context, at, { type: "triangle", from: 659.25, duration: 0.16, gain: 0.4 });
	tone(context, at + 0.09, { type: "triangle", from: 987.77, duration: 0.22, gain: 0.35 });
	tone(context, at + 0.09, { type: "sine", from: 1975.5, duration: 0.18, gain: 0.08 });
}

/** Outpost build: a rising construction arpeggio. */
function playBuild(context: AudioContext, at: number): void {
	const notes = [523.25, 659.25, 783.99];
	notes.forEach((frequency, index) => {
		tone(context, at + index * 0.07, {
			type: "square",
			from: frequency,
			duration: 0.1,
			gain: 0.14,
		});
	});
	tone(context, at + 0.21, { type: "triangle", from: 1046.5, duration: 0.24, gain: 0.3 });
}

/** Fuel burn: thruster hiss under a descending pitch. */
function playFuel(context: AudioContext, at: number): void {
	noise(context, at, 0.35, 0.4, 600);
	tone(context, at, { type: "sawtooth", from: 420, to: 110, duration: 0.32, gain: 0.2 });
}

/** Victory fanfare: a five-note rise with a shimmering top. */
function playVictory(context: AudioContext, at: number): void {
	const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
	notes.forEach((frequency, index) => {
		tone(context, at + index * 0.12, {
			type: "triangle",
			from: frequency,
			duration: 0.3,
			gain: 0.3,
		});
	});
	tone(context, at + 0.6, { type: "sine", from: 2093, duration: 0.5, gain: 0.1 });
}

const VOICES: Record<SfxName, (context: AudioContext, at: number) => void> = {
	dice: playDice,
	step: playStep,
	warp: playWarp,
	blackhole: playBlackHole,
	credits: playCredits,
	build: playBuild,
	fuel: playFuel,
	victory: playVictory,
};

export const sfx = {
	get muted(): boolean {
		return muted;
	},

	setMuted(value: boolean): void {
		muted = value;
		persistMuted();
	},

	toggle(): boolean {
		muted = !muted;
		persistMuted();
		return muted;
	},

	/**
	 * Play a synthesized effect. `delayMs` schedules ahead on the audio clock
	 * so layered events (roll + grant + warp) stagger instead of clipping.
	 * Silent while muted or when Web Audio is unavailable.
	 */
	play(name: SfxName, delayMs = 0): void {
		if (muted) return;
		const context = ensureContext();
		if (!context || !master) return;
		try {
			VOICES[name](context, context.currentTime + Math.max(delayMs, 0) / 1000 + 0.02);
		} catch {
			// A synth failure must never break gameplay.
		}
	},

	/** Call from the first user gesture so the context starts unsuspended. */
	unlock(): void {
		ensureContext();
	},
};
