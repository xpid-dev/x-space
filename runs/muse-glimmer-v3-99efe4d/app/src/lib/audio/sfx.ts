/**
 * Zero-asset synthesized SFX via the Web Audio API.
 *
 * - The AudioContext is created lazily and only on an explicit user
 *   gesture (`unlockAudio`, called from Roll / Launch / mute toggles),
 *   because contexts created from timers stay suspended in Chrome.
 * - Every `play*` call is a no-op when muted, before unlock, or in
 *   environments without Web Audio, and is fully wrapped so audio can
 *   never break a turn.
 * - Mute is persisted under its own key, independent of the game save,
 *   so starting a new match never unmutes the player.
 */

export const MUTE_KEY = "x-space:muted";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

let muted = false;
let mutedLoaded = false;
let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let injectedStorage: StorageLike | null = null;

/** Test seam: point persistence at a fake storage (or null to restore). */
export function __setSfxStorage(storage: StorageLike | null): void {
	injectedStorage = storage;
	mutedLoaded = false;
}

function storage(): StorageLike | null {
	if (injectedStorage) return injectedStorage;
	try {
		return typeof localStorage !== "undefined" ? localStorage : null;
	} catch {
		return null;
	}
}

export function isMuted(): boolean {
	if (!mutedLoaded) {
		mutedLoaded = true;
		try {
			muted = storage()?.getItem(MUTE_KEY) === "1";
		} catch {
			muted = false;
		}
	}
	return muted;
}

export function setMuted(next: boolean): void {
	muted = next;
	mutedLoaded = true;
	try {
		if (muted) storage()?.setItem(MUTE_KEY, "1");
		else storage()?.removeItem(MUTE_KEY);
	} catch {
		// Persistence is best-effort; the in-memory flag still applies.
	}
}

export function toggleMuted(): boolean {
	setMuted(!isMuted());
	return muted;
}

/** Create/resume the context. Must be called from a user gesture. */
export function unlockAudio(): void {
	try {
		if (typeof window === "undefined" || typeof AudioContext === "undefined") return;
		if (!audioContext) {
			audioContext = new AudioContext();
			masterGain = audioContext.createGain();
			masterGain.gain.value = 0.5;
			masterGain.connect(audioContext.destination);
		}
		if (audioContext.state === "suspended") void audioContext.resume();
	} catch {
		// No audio device / blocked policy — gameplay continues silently.
	}
}

function ensureContext(): AudioContext | null {
	if (muted || !audioContext || !masterGain) return null;
	if (audioContext.state === "suspended") void audioContext.resume();
	return audioContext;
}

function tone(
	ctx: AudioContext,
	frequency: number,
	start: number,
	duration: number,
	type: OscillatorType,
	volume: number,
	frequencyEnd?: number,
): void {
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(frequency, ctx.currentTime + start);
	if (frequencyEnd !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(
			Math.max(1, frequencyEnd),
			ctx.currentTime + start + duration,
		);
	}
	gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
	gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + start + 0.012);
	gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
	osc.connect(gain).connect(masterGain as GainNode);
	osc.start(ctx.currentTime + start);
	osc.stop(ctx.currentTime + start + duration + 0.05);
}

function noise(
	ctx: AudioContext,
	start: number,
	duration: number,
	volume: number,
	filterFrequency: number,
	filterEnd?: number,
): void {
	const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.setValueAtTime(filterFrequency, ctx.currentTime + start);
	if (filterEnd !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(
			Math.max(20, filterEnd),
			ctx.currentTime + start + duration,
		);
	}
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
	gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + start + 0.01);
	gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
	source
		.connect(filter)
		.connect(gain)
		.connect(masterGain as GainNode);
	source.start(ctx.currentTime + start);
}

function play(fn: (ctx: AudioContext) => void): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		fn(ctx);
	} catch {
		// Audio must never break a turn.
	}
}

/** Three clipped clicks, like a rattling die. */
export function playDice(): void {
	play((ctx) => {
		for (const at of [0, 0.07, 0.14]) {
			noise(ctx, at, 0.05, 0.35, 3200, 700);
			tone(ctx, 1400 + Math.random() * 600, at, 0.03, "square", 0.08);
		}
	});
}

/** Short ship-step blip; pitch rises slightly with each step. */
export function playStep(stepIndex: number): void {
	play((ctx) => {
		tone(ctx, 520 + stepIndex * 45, 0, 0.09, "sine", 0.22, 760 + stepIndex * 45);
	});
}

/** Wormhole warp: filtered noise sweep up with a rising sweep tone. */
export function playWarp(): void {
	play((ctx) => {
		noise(ctx, 0, 0.55, 0.4, 180, 5200);
		tone(ctx, 110, 0, 0.55, "sawtooth", 0.14, 880);
		tone(ctx, 220, 0.05, 0.5, "sine", 0.12, 1320);
	});
}

/** Black Hole rumble: low sine drone + deep noise, longest of the set. */
export function playBlackHole(): void {
	play((ctx) => {
		tone(ctx, 52, 0, 0.9, "sine", 0.5, 34);
		tone(ctx, 78, 0.05, 0.85, "triangle", 0.25, 45);
		noise(ctx, 0, 0.9, 0.3, 140, 55);
	});
}

/** Credit chime: two bright harmonics. */
export function playCredits(): void {
	play((ctx) => {
		tone(ctx, 988, 0, 0.14, "sine", 0.28);
		tone(ctx, 1319, 0.09, 0.2, "sine", 0.28);
		tone(ctx, 1976, 0.09, 0.12, "triangle", 0.12);
	});
}

/** Outpost build confirmation: rising arpeggio. */
export function playBuild(): void {
	play((ctx) => {
		for (const [i, freq] of [392, 523, 659].entries())
			tone(ctx, freq, i * 0.07, 0.13, "triangle", 0.26);
	});
}

/** Auction bid: short rising blip, distinct from a dice step. */
export function playAuctionBid(): void {
	play((ctx) => {
		tone(ctx, 660, 0, 0.1, "square", 0.18, 990);
	});
}

/** Auction win: bright three-note fanfare. */
export function playAuctionWin(): void {
	play((ctx) => {
		for (const [i, freq] of [523, 659, 784].entries())
			tone(ctx, freq, i * 0.08, 0.16, "triangle", 0.26);
	});
}

/** Trade accepted: warm two-note confirmation. */
export function playTradeAccept(): void {
	play((ctx) => {
		tone(ctx, 523, 0, 0.12, "sine", 0.26);
		tone(ctx, 784, 0.1, 0.18, "sine", 0.26);
	});
}

/** Trade declined: low falling tone. */
export function playTradeDecline(): void {
	play((ctx) => {
		tone(ctx, 330, 0, 0.18, "triangle", 0.22, 196);
	});
}

/** Test seam: drop the cached context so tests can re-exercise unlock. */
export function __resetAudioForTests(): void {
	// The production singleton is intentionally never closed on unmount
	// (no component owns it, and closing would break mute persistence
	// and the next screen); tests close it here to avoid leaking a
	// live context between cases.
	if (audioContext) void audioContext.close().catch(() => undefined);
	audioContext = null;
	masterGain = null;
	muted = false;
	mutedLoaded = false;
}
