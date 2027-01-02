/**
 * Zero-asset Web Audio synthesis palette — the Orbital Flight Deck instrument
 * panel (docs/DESIGN-BRIEF.md §7). Every cue is oscillator/noise shaped
 * through filters and ADSR-style envelopes: mechanical filtered dice clicks,
 * ascending telemetry hop blips, resonant warp sweeps, sub-bass Black Hole
 * drones, credit chimes, and construction lock-in chords. Never raw
 * unfiltered square-wave beeps.
 *
 * Contracts:
 *  - The AudioContext is created lazily on the FIRST cue, which only ever
 *    fires from a user-gesture-driven choreography beat (headless/console
 *    discipline — no context before interaction, no autoplay warnings).
 *  - Any Web Audio failure (private mode, unsupported) degrades silently,
 *    exactly like localStorage quota errors.
 *  - The mute preference is persisted (persistence.ts) and this module owns
 *    the single source of truth; the store mirrors it reactively.
 *  - Collapsed reduced-motion timers fire every beat in one tick; a per-cue
 *    minimum interval keeps the panel from bursting.
 *  - The shared context/master/noise-buffer state and the envelope voice
 *    builders live in synth.ts; cues here compose them into the palette.
 */
import { loadMutePref, storeMutePref } from "$lib/stores/persistence";
import { ensureAudioContext, masterOut, noise, tone } from "./synth";

export type SfxName =
	| "diceRoll"
	| "diceLock"
	| "hop"
	| "warp"
	| "blackHole"
	| "credits"
	| "build"
	| "cardFlip"
	| "victory"
	| "bidTick"
	| "gavel"
	| "tradeConfirm"
	| "tradeDecline"
	| "ui";

/** Minimum retrigger interval per cue (ms) — burst guard for 0ms pacing. */
const MIN_INTERVAL_MS: Readonly<Partial<Record<SfxName, number>>> = {
	diceRoll: 250,
	diceLock: 120,
	hop: 40,
	warp: 300,
	blackHole: 400,
	credits: 140,
	build: 140,
	cardFlip: 140,
	victory: 300,
	bidTick: 70,
	gavel: 220,
	tradeConfirm: 140,
	tradeDecline: 140,
	ui: 60,
};

let muted = loadMutePref();
const lastFired = new Map<SfxName, number>();

export function isMuted(): boolean {
	return muted;
}

/** Single source of truth for the mute toggle; persists the preference. */
export function setMuted(next: boolean): void {
	muted = next;
	storeMutePref(next);
}

const DICE_CLICKS: readonly (readonly [number, number])[] = [
	[0, 2600],
	[0.07, 1900],
	[0.13, 3100],
	[0.2, 2200],
	[0.26, 2800],
	[0.33, 1800],
	[0.41, 3300],
	[0.5, 2400],
];

function playDiceRoll(ac: AudioContext): void {
	for (const [delay, freq] of DICE_CLICKS) {
		noise(ac, {
			dur: 0.03,
			gain: 0.09,
			delay,
			filter: { type: "bandpass", freq, q: 1.4 },
		});
	}
}

function playDiceLock(ac: AudioContext): void {
	tone(ac, {
		type: "triangle",
		from: 660,
		dur: 0.09,
		gain: 0.1,
		filter: { type: "lowpass", freq: 2400 },
	});
	tone(ac, { type: "sine", from: 990, dur: 0.14, gain: 0.08, delay: 0.055 });
}

/** Ascending telemetry blip — pitch climbs subtly with each stepped tile. */
function playHop(ac: AudioContext, step: number): void {
	const semis = Math.min(Math.max(step, 0), 12);
	const freq = 392 * 2 ** (semis / 24);
	tone(ac, {
		type: "triangle",
		from: freq,
		to: freq * 1.06,
		dur: 0.085,
		gain: 0.07,
		filter: { type: "lowpass", freq: 2600 },
	});
}

/** Resonant wormhole sweep: band-pass shimmer + 220 → 880 → 330 Hz glide. */
function playWarp(ac: AudioContext): void {
	noise(ac, {
		dur: 0.75,
		gain: 0.055,
		filter: { type: "bandpass", freq: 500, sweepTo: 2600, q: 6 },
	});
	const t0 = ac.currentTime;
	const osc = ac.createOscillator();
	osc.type = "sine";
	osc.frequency.setValueAtTime(220, t0);
	osc.frequency.exponentialRampToValueAtTime(880, t0 + 0.38);
	osc.frequency.exponentialRampToValueAtTime(330, t0 + 0.75);
	const gain = ac.createGain();
	gain.gain.setValueAtTime(0.0001, t0);
	gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.06);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.78);
	osc.connect(gain);
	const master = masterOut();
	if (master) gain.connect(master);
	osc.start(t0);
	osc.stop(t0 + 0.84);
}

/** Deep filtered sub-bass drone (90 → 42 Hz) with a slow amplitude pulse. */
function playBlackHole(ac: AudioContext): void {
	const t0 = ac.currentTime;
	const osc = ac.createOscillator();
	osc.type = "sine";
	osc.frequency.setValueAtTime(90, t0);
	osc.frequency.exponentialRampToValueAtTime(42, t0 + 1.1);
	const lowpass = ac.createBiquadFilter();
	lowpass.type = "lowpass";
	lowpass.frequency.value = 160;
	const gain = ac.createGain();
	gain.gain.setValueAtTime(0.0001, t0);
	gain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.14);
	// Slow pulse: swell–dip–swell as the horizon grips the ship.
	gain.gain.linearRampToValueAtTime(0.1, t0 + 0.42);
	gain.gain.linearRampToValueAtTime(0.24, t0 + 0.62);
	gain.gain.linearRampToValueAtTime(0.09, t0 + 0.88);
	gain.gain.linearRampToValueAtTime(0.2, t0 + 1.06);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.26);
	osc.connect(lowpass);
	lowpass.connect(gain);
	const master = masterOut();
	if (master) gain.connect(master);
	osc.start(t0);
	osc.stop(t0 + 1.32);
}

/** Ascending major-triad credit chime (Earth grant, purchases, takeovers). */
function playCredits(ac: AudioContext): void {
	const notes = [523.25, 659.25, 783.99];
	notes.forEach((freq, i) => {
		tone(ac, {
			type: "triangle",
			from: freq,
			dur: 0.38,
			gain: 0.075,
			delay: i * 0.07,
			filter: { type: "lowpass", freq: 3200 },
		});
	});
	tone(ac, { type: "sine", from: 1046.5, dur: 0.5, gain: 0.035, delay: 0.21 });
}

/** Mechanical relay click + warm harmonic lock-in chord (construction). */
function playBuild(ac: AudioContext): void {
	noise(ac, {
		dur: 0.035,
		gain: 0.12,
		filter: { type: "bandpass", freq: 1400, q: 1.1 },
	});
	const chord = [220, 277.18, 329.63];
	chord.forEach((freq) => {
		tone(ac, {
			type: "sine",
			from: freq,
			dur: 0.55,
			gain: 0.065,
			delay: 0.09,
			attack: 0.03,
			filter: { type: "lowpass", freq: 1800 },
		});
	});
}

/** Card flip: short banded noise swish under the 3D reveal. */
function playCardFlip(ac: AudioContext): void {
	noise(ac, {
		dur: 0.16,
		gain: 0.07,
		filter: { type: "bandpass", freq: 700, sweepTo: 3000, q: 2 },
	});
}

/** Victory arpeggio — rising triad into a sustained final chord. */
function playVictory(ac: AudioContext): void {
	const notes = [392, 523.25, 659.25, 783.99];
	notes.forEach((freq, i) => {
		tone(ac, {
			type: "triangle",
			from: freq,
			dur: i === notes.length - 1 ? 0.8 : 0.4,
			gain: 0.075,
			delay: i * 0.11,
			attack: 0.02,
			filter: { type: "lowpass", freq: 3000 },
		});
	});
}

/** Tiny confirmation tick (mute/unmute feedback). */
function playUi(ac: AudioContext): void {
	tone(ac, { type: "sine", from: 880, dur: 0.05, gain: 0.05 });
}

/**
 * Direct dispatch for the 1:1 cues (only `hop` needs its step argument).
 */
const CUES: Readonly<Record<Exclude<SfxName, "hop">, (ac: AudioContext) => void>> = {
	diceRoll: playDiceRoll,
	diceLock: playDiceLock,
	warp: playWarp,
	blackHole: playBlackHole,
	credits: playCredits,
	build: playBuild,
	cardFlip: playCardFlip,
	victory: playVictory,
	bidTick: playBidTick,
	gavel: playGavel,
	tradeConfirm: playTradeConfirm,
	tradeDecline: playTradeDecline,
	ui: playUi,
};

/** M7 auction bid: dry mechanical tick with a rising pitch edge. */
function playBidTick(ac: AudioContext): void {
	tone(ac, {
		type: "square",
		from: 1240,
		to: 1660,
		dur: 0.05,
		gain: 0.045,
		filter: { type: "bandpass", freq: 1800, q: 2 },
	});
}

/** M7 gavel strike: filtered noise thud under a low confirmation tone. */
function playGavel(ac: AudioContext): void {
	noise(ac, { dur: 0.07, gain: 0.13, filter: { type: "lowpass", freq: 900, q: 0.8 } });
	tone(ac, {
		type: "sine",
		from: 196,
		to: 147,
		dur: 0.3,
		gain: 0.09,
		delay: 0.03,
		filter: { type: "lowpass", freq: 700 },
	});
}

/** M7 trade confirm: warm two-note lock (fifth into octave). */
function playTradeConfirm(ac: AudioContext): void {
	tone(ac, {
		type: "triangle",
		from: 587.33,
		dur: 0.16,
		gain: 0.07,
		filter: { type: "lowpass", freq: 2800 },
	});
	tone(ac, {
		type: "triangle",
		from: 880,
		dur: 0.3,
		gain: 0.07,
		delay: 0.09,
		filter: { type: "lowpass", freq: 2800 },
	});
}

/** M7 trade decline: polite descending two-note. */
function playTradeDecline(ac: AudioContext): void {
	tone(ac, {
		type: "triangle",
		from: 494,
		dur: 0.14,
		gain: 0.06,
		filter: { type: "lowpass", freq: 2200 },
	});
	tone(ac, {
		type: "triangle",
		from: 370,
		dur: 0.24,
		gain: 0.06,
		delay: 0.1,
		filter: { type: "lowpass", freq: 2200 },
	});
}

/**
 * Plays one synthesized cue. No-ops while muted, while the context cannot
 * be created, or when the cue re-triggers inside its minimum interval.
 */
export function playSfx(name: SfxName, opts: { readonly step?: number } = {}): void {
	if (muted) return;
	const now = typeof performance === "undefined" ? Date.now() : performance.now();
	const min = MIN_INTERVAL_MS[name] ?? 0;
	if (now - (lastFired.get(name) ?? -Infinity) < min) return;
	lastFired.set(name, now);
	const ac = ensureAudioContext();
	if (!ac) return;
	try {
		if (name === "hop") playHop(ac, opts.step ?? 0);
		else CUES[name](ac);
	} catch (error) {
		// A synthesis failure must never break play.
		void error;
	}
}
