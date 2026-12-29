/**
 * Zero-asset SFX synthesis (docs/5-milestone-polish.md §3): every cue is
 * generated live with the native Web Audio API — oscillators and filtered
 * noise only, no samples, no network. The AudioContext is created lazily on
 * the first play (plays originate from user gestures) and resumed if the
 * browser suspended it; every failure is swallowed so audio can never break
 * gameplay.
 */

export type SfxName =
	| "dice"
	| "step"
	| "warp"
	| "rumble"
	| "credits"
	| "build"
	| "seize"
	| "alarm"
	| "fanfare"
	| "auction-bid"
	| "auction-win"
	| "trade-accept"
	| "trade-decline";

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function audio(): AudioContext | null {
	if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
	if (!ctx) ctx = new AudioContext();
	if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
	return ctx;
}

interface ToneOptions {
	readonly type: OscillatorType;
	readonly freq: number;
	/** Optional exponential pitch target (Hz). */
	readonly to?: number;
	/** Start offset in seconds from "now". */
	readonly at: number;
	readonly dur: number;
	readonly gain: number;
}

/** One enveloped oscillator (exponential attack/release, optional pitch sweep). */
function tone(ac: AudioContext, o: ToneOptions): void {
	const t = ac.currentTime + o.at;
	const osc = ac.createOscillator();
	osc.type = o.type;
	osc.frequency.setValueAtTime(o.freq, t);
	if (o.to !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + o.dur);
	}
	const env = ac.createGain();
	env.gain.setValueAtTime(0.0001, t);
	env.gain.exponentialRampToValueAtTime(o.gain, t + Math.min(0.02, o.dur * 0.3));
	env.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
	osc.connect(env);
	env.connect(ac.destination);
	osc.start(t);
	osc.stop(t + o.dur + 0.05);
}

interface NoiseOptions {
	readonly at: number;
	readonly dur: number;
	readonly gain: number;
	/** Filter center frequency; `to` sweeps the cutoff over the burst. */
	readonly freq: number;
	readonly to?: number;
	readonly q?: number;
	readonly filter?: BiquadFilterType;
}

/** One enveloped filtered-noise burst (shared 0.5s white-noise buffer). */
function noise(ac: AudioContext, o: NoiseOptions): void {
	if (!noiseBuffer) {
		noiseBuffer = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
		const data = noiseBuffer.getChannelData(0);
		for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
	}
	const t = ac.currentTime + o.at;
	const src = ac.createBufferSource();
	src.buffer = noiseBuffer;
	const filter = ac.createBiquadFilter();
	filter.type = o.filter ?? "bandpass";
	filter.frequency.setValueAtTime(o.freq, t);
	if (o.to !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.dur);
	}
	filter.Q.value = o.q ?? 0.9;
	const env = ac.createGain();
	env.gain.setValueAtTime(0.0001, t);
	env.gain.exponentialRampToValueAtTime(o.gain, t + Math.min(0.012, o.dur * 0.3));
	env.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
	src.connect(filter);
	filter.connect(env);
	env.connect(ac.destination);
	src.start(t);
	src.stop(t + o.dur + 0.05);
}

/** One recipe per cue — small, punchy, and distinct at a glance/ear. */
const RECIPES: Record<SfxName, (ac: AudioContext) => void> = {
	/** Dice rattle: a scatter of bright filtered clicks. */
	dice: (ac) => {
		for (let i = 0; i < 4; i += 1) {
			noise(ac, {
				at: i * 0.05 + Math.random() * 0.012,
				dur: 0.035,
				gain: 0.14 - i * 0.02,
				freq: 2600 + i * 420,
				q: 1.6,
				filter: "highpass",
			});
		}
		tone(ac, { type: "square", freq: 190, to: 140, at: 0.02, dur: 0.05, gain: 0.05 });
	},
	/** Ship step blip: a short rising chirp per hop. */
	step: (ac) => {
		tone(ac, { type: "square", freq: 480, to: 760, at: 0, dur: 0.07, gain: 0.06 });
	},
	/** Wormhole warp: a noise sweep under a rising sine. */
	warp: (ac) => {
		noise(ac, { at: 0, dur: 0.5, gain: 0.16, freq: 240, to: 3400, q: 2.2 });
		tone(ac, { type: "sine", freq: 160, to: 920, at: 0.03, dur: 0.42, gain: 0.09 });
	},
	/** Black Hole rumble: detuned sub-bass swell. */
	rumble: (ac) => {
		tone(ac, { type: "sine", freq: 54, to: 30, at: 0, dur: 0.9, gain: 0.3 });
		tone(ac, { type: "sine", freq: 41, at: 0.05, dur: 0.8, gain: 0.18 });
		noise(ac, { at: 0, dur: 0.7, gain: 0.05, freq: 120, q: 0.7, filter: "lowpass" });
	},
	/** Credit chime: a two-note bell (grants, rent, settled debt). */
	credits: (ac) => {
		tone(ac, { type: "triangle", freq: 880, at: 0, dur: 0.16, gain: 0.09 });
		tone(ac, { type: "triangle", freq: 1318.5, at: 0.09, dur: 0.22, gain: 0.08 });
	},
	/** Outpost build: a mechanical two-step confirmation. */
	build: (ac) => {
		tone(ac, { type: "square", freq: 220, to: 330, at: 0, dur: 0.08, gain: 0.07 });
		tone(ac, { type: "square", freq: 330, to: 495, at: 0.1, dur: 0.1, gain: 0.07 });
		noise(ac, { at: 0, dur: 0.03, gain: 0.08, freq: 1800, q: 1.2, filter: "highpass" });
	},
	/** Hostile takeover: an aggressive descending saw stab. */
	seize: (ac) => {
		tone(ac, { type: "sawtooth", freq: 170, to: 55, at: 0, dur: 0.32, gain: 0.12 });
		noise(ac, { at: 0, dur: 0.18, gain: 0.1, freq: 400, q: 0.8, filter: "lowpass" });
	},
	/** Debt alarm: two descending buzzes. */
	alarm: (ac) => {
		tone(ac, { type: "square", freq: 320, to: 190, at: 0, dur: 0.16, gain: 0.08 });
		tone(ac, { type: "square", freq: 320, to: 190, at: 0.2, dur: 0.16, gain: 0.08 });
	},
	/** Victory fanfare: a rising major arpeggio with a held top note. */
	fanfare: (ac) => {
		const steps = [523.25, 659.25, 783.99, 1046.5];
		for (let i = 0; i < steps.length; i += 1) {
			tone(ac, {
				type: "triangle",
				freq: steps[i],
				at: i * 0.13,
				dur: i === steps.length - 1 ? 0.5 : 0.16,
				gain: 0.1,
			});
		}
	},
	/** Auction bid: a quick rising blip — the paddle goes up. */
	"auction-bid": (ac) => {
		tone(ac, { type: "square", freq: 340, to: 620, at: 0, dur: 0.09, gain: 0.07 });
		noise(ac, { at: 0, dur: 0.025, gain: 0.06, freq: 2400, q: 1.4, filter: "highpass" });
	},
	/** Auction won: a gavel stab under a bright confirmation chime. */
	"auction-win": (ac) => {
		tone(ac, { type: "square", freq: 150, to: 95, at: 0, dur: 0.14, gain: 0.1 });
		noise(ac, { at: 0, dur: 0.05, gain: 0.09, freq: 900, q: 0.8, filter: "lowpass" });
		tone(ac, { type: "triangle", freq: 1046.5, at: 0.1, dur: 0.24, gain: 0.09 });
	},
	/** Trade accepted: a warm two-note handshake. */
	"trade-accept": (ac) => {
		tone(ac, { type: "sine", freq: 523.25, at: 0, dur: 0.12, gain: 0.09 });
		tone(ac, { type: "sine", freq: 783.99, at: 0.1, dur: 0.2, gain: 0.09 });
	},
	/** Trade declined: a short descending buzz. */
	"trade-decline": (ac) => {
		tone(ac, { type: "square", freq: 300, to: 170, at: 0, dur: 0.18, gain: 0.07 });
	},
};

/** Play one synthesized cue. No-ops outside the browser; never throws. */
export function playSfx(name: SfxName): void {
	const ac = audio();
	if (!ac) return;
	try {
		RECIPES[name](ac);
	} catch {
		// Audio is best-effort: a synthesis failure must never break gameplay.
	}
}
