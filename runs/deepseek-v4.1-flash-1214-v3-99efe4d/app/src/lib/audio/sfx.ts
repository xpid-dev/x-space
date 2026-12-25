export type SfxCue =
	| "dice"
	| "step"
	| "warp"
	| "black-hole"
	| "credit"
	| "build"
	| "auction-bid"
	| "auction-win"
	| "trade-accept"
	| "trade-decline";

export interface SfxPlayOptions {
	delay?: number;
}

export interface SfxParamLike {
	value: number;
	setValueAtTime(value: number, when: number): void;
	linearRampToValueAtTime(value: number, when: number): void;
	exponentialRampToValueAtTime(value: number, when: number): void;
}

export interface SfxNodeLike {
	connect(destination: SfxNodeLike | SfxParamLike): unknown;
	disconnect(): void;
}

export interface SfxGainLike extends SfxNodeLike {
	gain: SfxParamLike;
}

export interface SfxOscillatorLike extends SfxNodeLike {
	type: OscillatorType;
	frequency: SfxParamLike;
	onended: (() => void) | null;
	start(when?: number): void;
	stop(when?: number): void;
}

export interface SfxContextLike {
	currentTime: number;
	state: "running" | "suspended" | "closed";
	destination: SfxNodeLike;
	sampleRate: number;
	createGain(): SfxGainLike;
	createOscillator(): SfxOscillatorLike;
	resume(): Promise<void>;
	close(): Promise<void>;
}

export type SfxContextFactory = () => SfxContextLike | null;

export const MUTE_KEY = "x-space:muted";
const MASTER_VOLUME = 0.7;
const MAX_PENDING = 32;

interface Voice {
	source: SfxOscillatorLike;
	gain: SfxGainLike;
}

interface PendingCue {
	cue: SfxCue;
	delay: number;
}

function loadMutedPreference(): boolean {
	try {
		if (typeof localStorage === "undefined") return false;
		return localStorage.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

function persistMuted(value: boolean): void {
	try {
		if (typeof localStorage === "undefined") return;
		localStorage.setItem(MUTE_KEY, value ? "1" : "0");
	} catch {
		// Private mode / quota failures must never break gameplay.
	}
}

function createNativeContext(): SfxContextLike | null {
	if (typeof window === "undefined") return null;
	const ctor: typeof AudioContext | undefined =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!ctor) return null;
	try {
		return new ctor() as unknown as SfxContextLike;
	} catch {
		return null;
	}
}

let contextFactory: SfxContextFactory = createNativeContext;
let context: SfxContextLike | null = null;
let master: SfxGainLike | null = null;
let unlocked = false;
let muted = loadMutedPreference();
let pending: PendingCue[] = [];
const activeVoices = new Set<Voice>();

function safeDisconnect(node: SfxNodeLike): void {
	try {
		node.disconnect();
	} catch {
		// Already disconnected.
	}
}

/** Stops and disconnects every active voice and drops pending cues. */
export function stopAllVoices(): void {
	for (const voice of activeVoices) {
		voice.source.onended = null;
		try {
			voice.source.stop();
		} catch {
			// Already stopped.
		}
		safeDisconnect(voice.source);
		safeDisconnect(voice.gain);
	}
	activeVoices.clear();
	pending = [];
}

/**
 * Cancels pending/playing cues for a fresh match while keeping the reusable
 * AudioContext and the user's mute preference intact.
 */
export function resetAudioSession(): void {
	stopAllVoices();
}

/** Single idempotent teardown path for the context, master gain, and voices. */
function closeContext(): void {
	stopAllVoices();
	const closing = context;
	context = null;
	master = null;
	unlocked = false;
	if (!closing) return;
	try {
		const result = closing.close();
		if (result && typeof result.catch === "function") {
			result.catch(() => {});
		}
	} catch {
		// Ignore close errors from fakes or already-closed contexts.
	}
}

/** Fully tears down the AudioContext (app unmount/tests); safe to call twice. */
export function shutdownAudio(): void {
	closeContext();
}

function ensureContext(): SfxContextLike | null {
	if (context) return context;
	const created = contextFactory();
	if (!created) return null;
	context = created;
	try {
		master = created.createGain();
		master.gain.value = muted ? 0 : MASTER_VOLUME;
		master.connect(created.destination);
	} catch {
		master = null;
		context = null;
		return null;
	}
	return context;
}

function resumeContext(ctx: SfxContextLike): void {
	try {
		if (ctx.state === "suspended") {
			const resumed = ctx.resume();
			if (resumed && typeof resumed.then === "function") {
				resumed.then(flushPending).catch(() => {});
			}
		} else if (ctx.state === "running") {
			flushPending();
		}
	} catch {
		// Resume failures remain silent.
	}
}

function flushPending(): void {
	if (!context || !master || context.state !== "running") return;
	const queued = pending;
	pending = [];
	for (const item of queued) {
		scheduleCue(item.cue, item.delay);
	}
}

function trackVoice(source: SfxOscillatorLike, gain: SfxGainLike): void {
	const voice: Voice = { source, gain };
	activeVoices.add(voice);
	source.onended = () => {
		activeVoices.delete(voice);
		safeDisconnect(source);
		safeDisconnect(gain);
	};
}

function tone(
	type: OscillatorType,
	frequency: number,
	start: number,
	duration: number,
	peak: number,
	endFrequency?: number,
): void {
	const ctx = context;
	const output = master;
	if (!ctx || !output) return;
	try {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(Math.max(20, frequency), start);
		if (endFrequency !== undefined) {
			osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
		}
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.02, duration / 4));
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		osc.connect(gain);
		gain.connect(output);
		osc.start(start);
		osc.stop(start + duration + 0.02);
		trackVoice(osc, gain);
	} catch {
		// Synthesis errors never block gameplay.
	}
}

function scheduleCue(cue: SfxCue, delay: number): void {
	const ctx = context;
	if (!ctx || !master) return;
	const base = ctx.currentTime + Math.max(0, delay);

	switch (cue) {
		case "dice": {
			const clicks: readonly [number, number, number, number][] = [
				[0, 1150, 0.045, 0.16],
				[0.055, 860, 0.04, 0.13],
				[0.105, 1320, 0.035, 0.11],
				[0.155, 720, 0.05, 0.14],
				[0.22, 980, 0.06, 0.1],
			];
			for (const [offset, freq, duration, peak] of clicks) {
				tone("square", freq, base + offset, duration, peak, freq * 0.72);
			}
			break;
		}
		case "step":
			tone("triangle", 540, base, 0.08, 0.14, 760);
			break;
		case "warp":
			tone("sawtooth", 170, base, 0.55, 0.17, 1500);
			tone("sine", 320, base + 0.04, 0.5, 0.12, 1900);
			break;
		case "black-hole":
			tone("sawtooth", 52, base, 1.25, 0.26, 28);
			tone("sine", 78, base, 1.1, 0.14, 40);
			break;
		case "credit":
			tone("sine", 880, base, 0.13, 0.16);
			tone("sine", 1320, base + 0.085, 0.22, 0.14);
			break;
		case "build":
			tone("triangle", 440, base, 0.11, 0.15);
			tone("triangle", 554.37, base + 0.07, 0.11, 0.14);
			tone("triangle", 659.25, base + 0.14, 0.22, 0.16);
			break;
		case "auction-bid":
			tone("square", 620, base, 0.07, 0.13, 700);
			tone("triangle", 930, base + 0.06, 0.12, 0.12);
			break;
		case "auction-win":
			tone("triangle", 523.25, base, 0.12, 0.15);
			tone("triangle", 659.25, base + 0.09, 0.12, 0.15);
			tone("triangle", 783.99, base + 0.18, 0.14, 0.16);
			tone("sine", 1046.5, base + 0.28, 0.3, 0.16);
			break;
		case "trade-accept":
			tone("sine", 660, base, 0.12, 0.14);
			tone("sine", 880, base + 0.08, 0.14, 0.14);
			tone("triangle", 1320, base + 0.17, 0.24, 0.13);
			break;
		case "trade-decline":
			tone("sawtooth", 420, base, 0.14, 0.12, 300);
			tone("sawtooth", 280, base + 0.11, 0.2, 0.11, 170);
			break;
	}
}

/** Creates/resumes the AudioContext from a user gesture. Safe to call repeatedly. */
export function unlockAudio(): void {
	if (typeof window === "undefined") return;
	const ctx = ensureContext();
	if (!ctx) return;
	unlocked = true;
	resumeContext(ctx);
}

export function playCue(cue: SfxCue, options: SfxPlayOptions = {}): void {
	if (muted || typeof window === "undefined") return;
	if (!unlocked) return;
	const ctx = context ?? ensureContext();
	if (!ctx || !master) return;
	const delay = Math.max(0, options.delay ?? 0);
	if (ctx.state !== "running") {
		pending.push({ cue, delay });
		if (pending.length > MAX_PENDING) pending.shift();
		resumeContext(ctx);
		return;
	}
	scheduleCue(cue, delay);
}

export function isMuted(): boolean {
	return muted;
}

export function setMuted(value: boolean): void {
	muted = value;
	persistMuted(value);
	if (master) master.gain.value = value ? 0 : MASTER_VOLUME;
	if (value) stopAllVoices();
}

/** Test seam: inject a fake AudioContext factory (null restores the browser one). */
export function setSfxContextFactory(factory: SfxContextFactory | null): void {
	closeContext();
	contextFactory = factory ?? createNativeContext;
}

export function resetSfxForTests(): void {
	closeContext();
	contextFactory = createNativeContext;
	muted = loadMutedPreference();
}
