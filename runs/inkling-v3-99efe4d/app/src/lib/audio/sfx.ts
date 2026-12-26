/**
 * Zero-asset synthesized SFX.
 *
 * Everything is generated with oscillators + filtered noise — no assets, no
 * dependencies. The AudioContext is created lazily inside the first call
 * (which always comes from a user gesture — a button click or key press) and
 * is suspended/resumed as appropriate. Failures anywhere are silent: audio
 * can never break the game.
 *
 * The Mute toggle is persistent — the same key survives reloads, so a
 * player who silences the game stays silenced.
 */

export const MUTE_KEY = "space-monopoly:mute";

/* ── Persistent mute flag — pure storage helpers ── */

export function readMuted(): boolean {
	try {
		const value = globalThis.localStorage?.getItem(MUTE_KEY);
		return value === "1" || value === "true";
	} catch {
		return false;
	}
}

export function writeMuted(muted: boolean): void {
	try {
		const storage = globalThis.localStorage;
		if (!storage) return;
		if (muted) storage.setItem(MUTE_KEY, "1");
		else storage.removeItem(MUTE_KEY);
	} catch {
		// Best-effort — never crash the game.
	}
}

export function isMuted(): boolean {
	return readMuted();
}

export function setMuted(muted: boolean): void {
	writeMuted(muted);
	if (muted && audioContext) {
		// Silence immediately rather than letting the tail ring out.
		try {
			void audioContext.suspend();
		} catch {
			// Ignore.
		}
	}
}

export function toggleMuted(): boolean {
	const next = !isMuted();
	setMuted(next);
	return next;
}

/* ── Context lifecycle ── */

let audioContext: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

export function isAudioAvailable(): boolean {
	if (typeof window === "undefined") return false;
	return (
		typeof window.AudioContext === "function" ||
		typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext === "function"
	);
}

function ensureContext(): AudioContext | null {
	if (isMuted()) return null;
	if (typeof window === "undefined") return null;
	try {
		if (!audioContext && isAudioAvailable()) {
			const Ctor =
				window.AudioContext ??
				(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			audioContext = new Ctor();
		}
		if (!audioContext) return null;
		if (audioContext.state === "suspended") {
			// No-op the resume rejection — the caller proceeds regardless.
			void audioContext.resume().catch(() => undefined);
		}
		return audioContext;
	} catch {
		return null;
	}
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
	if (noiseBuffer) return noiseBuffer;
	const length = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
	noiseBuffer = buffer;
	return buffer;
}

/* ── Sound primitives (all wrapped so failures are silent) ── */

function playOsc(
	ctx: AudioContext,
	type: OscillatorType,
	from: number,
	to: number,
	start: number,
	duration: number,
	gainValue: number,
): void {
	try {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(Math.max(1, from), start);
		if (to !== from) {
			osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration * 0.9);
		}
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.012);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		osc.connect(gain).connect(ctx.destination);
		osc.start(start);
		osc.stop(start + duration + 0.03);
	} catch {
		// Ignore — audio is best-effort.
	}
}

function playNoise(
	ctx: AudioContext,
	start: number,
	duration: number,
	gainValue: number,
	{
		type = "lowpass",
		frequency = 800,
		q = 0.8,
	}: { type?: BiquadFilterType; frequency?: number; q?: number } = {},
): void {
	try {
		const source = ctx.createBufferSource();
		source.buffer = getNoiseBuffer(ctx);
		source.loop = true;
		const filter = ctx.createBiquadFilter();
		filter.type = type;
		filter.frequency.setValueAtTime(frequency, start);
		filter.Q.setValueAtTime(q, start);
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		source.connect(filter).connect(gain).connect(ctx.destination);
		source.start(start, Math.random() * 0.5);
		source.stop(start + duration + 0.05);
	} catch {
		// Ignore.
	}
}

/* ── Public synth API ── */

export function sfxDice(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		// Two crisp percussive "clacks" — a low square blip under a noise tick.
		playNoise(ctx, now, 0.06, 0.5, { type: "bandpass", frequency: 2600, q: 2.2 });
		playOsc(ctx, "square", 210, 170, now, 0.055, 0.16);
		playNoise(ctx, now + 0.095, 0.06, 0.46, { type: "bandpass", frequency: 2300, q: 2.2 });
		playOsc(ctx, "square", 190, 150, now + 0.095, 0.055, 0.15);
	} catch {
		// Ignore.
	}
}

export function sfxStep(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		playOsc(ctx, "sine", 96, 52, now, 0.085, 0.28);
		playNoise(ctx, now, 0.05, 0.12, { type: "lowpass", frequency: 420 });
	} catch {
		// Ignore.
	}
}

export function sfxWarp(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		// Descending whine + shimmering noise — like a short wormhole pass.
		playOsc(ctx, "sawtooth", 640, 160, now, 0.34, 0.13);
		playOsc(ctx, "sine", 1220, 320, now, 0.3, 0.05);
		playNoise(ctx, now, 0.32, 0.16, { type: "bandpass", frequency: 1750, q: 1.4 });
	} catch {
		// Ignore.
	}
}

export function sfxBlackHoleRumble(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		// Sub-bass rumble + deep filtered air — the arena drops out of phase.
		playOsc(ctx, "sine", 64, 30, now, 0.72, 0.5);
		playNoise(ctx, now, 0.7, 0.22, { type: "lowpass", frequency: 130, q: 0.6 });
	} catch {
		// Ignore.
	}
}

export function sfxCredits(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		// Two ascending triangles — a small reward chime.
		playOsc(ctx, "triangle", 840, 980, now, 0.12, 0.2);
		playOsc(ctx, "triangle", 1240, 1420, now + 0.11, 0.15, 0.2);
	} catch {
		// Ignore.
	}
}

export function sfxOutpostBuild(): void {
	try {
		const ctx = ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		// Ascending bubble — "outpost built".
		playOsc(ctx, "triangle", 185, 545, now, 0.22, 0.24);
		playNoise(ctx, now + 0.02, 0.09, 0.1, { type: "bandpass", frequency: 980, q: 1.2 });
	} catch {
		// Ignore.
	}
}
