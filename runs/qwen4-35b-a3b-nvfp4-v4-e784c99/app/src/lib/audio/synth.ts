/**
 * Shared Web Audio synthesis primitives for the flight-deck palette
 * (sfx.ts). Owns the single lazy AudioContext, the shared noise buffer, the
 * master gain, and the envelope-shaped `tone`/`noise` voice builders that
 * every cue composes from.
 *
 * Contracts:
 *  - The context is created lazily on the FIRST voice, which only ever fires
 *    from a user-gesture-driven choreography beat (no autoplay warnings).
 *  - Any Web Audio failure (private mode, unsupported) degrades silently
 *    forever — the `broken` latch never retries.
 *  - Voices always terminate through the shared master gain; raw-oscillator
 *    cues (multi-stage glides, drone pulses) reach it via `masterOut()`.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let broken = false;

/** Lazily creates (and resumes) the shared context; null when unusable. */
export function ensureAudioContext(): AudioContext | null {
	if (broken || typeof window === "undefined") return null;
	if (!ctx) {
		try {
			ctx = new AudioContext();
			master = ctx.createGain();
			master.gain.value = 0.5;
			master.connect(ctx.destination);
		} catch {
			broken = true; // Unsupported/private mode: degrade silently forever.
			return null;
		}
	}
	if (ctx.state === "suspended") {
		void ctx.resume().catch(() => undefined);
	}
	return master ? ctx : null;
}

/** The shared master gain — raw-oscillator cues route through this. */
export function masterOut(): GainNode | null {
	return master;
}

function getNoise(ac: AudioContext): AudioBuffer {
	if (!noiseBuffer) {
		noiseBuffer = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
	}
	return noiseBuffer;
}

export interface FilterSpec {
	readonly type: BiquadFilterType;
	readonly freq: number;
	readonly q?: number;
	readonly sweepTo?: number;
}

function makeFilter(ac: AudioContext, t0: number, dur: number, spec: FilterSpec): BiquadFilterNode {
	const filter = ac.createBiquadFilter();
	filter.type = spec.type;
	filter.frequency.setValueAtTime(spec.freq, t0);
	if (spec.sweepTo !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(20, spec.sweepTo), t0 + dur);
	}
	if (spec.q !== undefined) filter.Q.value = spec.q;
	return filter;
}

/** Envelope-shaped oscillator voice with optional filter and pitch glide. */
export function tone(
	ac: AudioContext,
	opts: {
		readonly type?: OscillatorType;
		readonly from: number;
		readonly to?: number;
		readonly glideAt?: number;
		readonly dur: number;
		readonly gain?: number;
		readonly attack?: number;
		readonly delay?: number;
		readonly filter?: FilterSpec;
	},
): void {
	const t0 = ac.currentTime + (opts.delay ?? 0);
	const osc = ac.createOscillator();
	osc.type = opts.type ?? "sine";
	osc.frequency.setValueAtTime(Math.max(20, opts.from), t0);
	if (opts.to !== undefined) {
		const at = t0 + (opts.glideAt ?? opts.dur);
		osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), at);
	}
	const gain = ac.createGain();
	const peak = opts.gain ?? 0.1;
	const attack = opts.attack ?? 0.008;
	gain.gain.setValueAtTime(0.0001, t0);
	gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
	let node: AudioNode = osc;
	if (opts.filter) node = makeFilter(ac, t0, opts.dur, opts.filter);
	osc.connect(node);
	node.connect(gain);
	if (master) gain.connect(master);
	osc.start(t0);
	osc.stop(t0 + opts.dur + 0.06);
}

/** Filtered noise burst — mechanical clicks, swishes, and warp shimmer. */
export function noise(
	ac: AudioContext,
	opts: {
		readonly dur: number;
		readonly gain?: number;
		readonly delay?: number;
		readonly filter: FilterSpec;
	},
): void {
	const t0 = ac.currentTime + (opts.delay ?? 0);
	const src = ac.createBufferSource();
	src.buffer = getNoise(ac);
	src.loop = true;
	const gain = ac.createGain();
	const peak = opts.gain ?? 0.08;
	gain.gain.setValueAtTime(0.0001, t0);
	gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
	gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
	const filter = makeFilter(ac, t0, opts.dur, opts.filter);
	src.connect(filter);
	filter.connect(gain);
	if (master) gain.connect(master);
	src.start(t0);
	src.stop(t0 + opts.dur + 0.06);
}
