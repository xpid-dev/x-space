/**
 * Zero-asset synthesized SFX (DESIGN-BRIEF §7). Lazy AudioContext created
 * only inside a user-gesture call; every entry point is a no-op (never
 * throws) when Web Audio is unavailable or muted.
 */

type OscType = OscillatorType;

interface ToneOptions {
	freq: number;
	freqEnd?: number;
	type?: OscType;
	duration: number;
	volume?: number;
	filterType?: BiquadFilterType;
	filterFreq?: number;
	filterEnd?: number;
	delay?: number;
}

interface Ctx {
	ctx: AudioContext;
	master: GainNode;
}

let audio: Ctx | null = null;
let muted = false;

function ensureContext(): Ctx | null {
	if (muted) return null;
	try {
		if (!audio) {
			if (typeof window === "undefined" || typeof window.AudioContext !== "function") return null;
			const ctx = new window.AudioContext();
			const master = ctx.createGain();
			master.gain.value = 0.5;
			master.connect(ctx.destination);
			audio = { ctx, master };
		}
		if (audio.ctx.state === "suspended") void audio.ctx.resume();
		return audio;
	} catch {
		return null;
	}
}

function tone(opts: ToneOptions): void {
	const ac = ensureContext();
	if (!ac) return;
	try {
		const { ctx, master } = ac;
		const start = ctx.currentTime + (opts.delay ?? 0);
		const osc = ctx.createOscillator();
		osc.type = opts.type ?? "sine";
		osc.frequency.setValueAtTime(opts.freq, start);
		if (opts.freqEnd !== undefined) {
			osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), start + opts.duration);
		}
		let node: AudioNode = osc;
		if (opts.filterType) {
			const filter = ctx.createBiquadFilter();
			filter.type = opts.filterType;
			filter.frequency.setValueAtTime(opts.filterFreq ?? 1200, start);
			if (opts.filterEnd !== undefined) {
				filter.frequency.exponentialRampToValueAtTime(
					Math.max(20, opts.filterEnd),
					start + opts.duration,
				);
			}
			filter.Q.value = 4;
			osc.connect(filter);
			node = filter;
		}
		const gain = ctx.createGain();
		const peak = opts.volume ?? 0.25;
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
		node.connect(gain);
		gain.connect(master);
		osc.start(start);
		osc.stop(start + opts.duration + 0.02);
	} catch {
		// Synthesis failure must never break gameplay.
		return;
	}
}

function noiseBurst(duration: number, filterFreq: number, volume: number, delay = 0): void {
	const ac = ensureContext();
	if (!ac) return;
	try {
		const { ctx, master } = ac;
		const start = ctx.currentTime + delay;
		const buffer = ctx.createBuffer(
			1,
			Math.max(1, Math.floor(ctx.sampleRate * duration)),
			ctx.sampleRate,
		);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const filter = ctx.createBiquadFilter();
		filter.type = "bandpass";
		filter.frequency.value = filterFreq;
		filter.Q.value = 1.2;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(volume, start);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		source.connect(filter);
		filter.connect(gain);
		gain.connect(master);
		source.start(start);
	} catch {
		// Noise synthesis failure must never break gameplay.
		return;
	}
}

/** Filtered mechanical dice clicks staggered across the tumble + dual-tone lock blip. */
export function playDice(): void {
	for (let i = 0; i < 5; i += 1) {
		noiseBurst(0.04, 1800 + i * 350, 0.18, i * 0.11);
	}
	tone({ freq: 880, duration: 0.09, type: "triangle", volume: 0.22, delay: 0.6 });
	tone({ freq: 1320, duration: 0.12, type: "triangle", volume: 0.22, delay: 0.68 });
}

/** Ascending pitched hop blip; pitch rises with consecutive step index. */
export function playStep(stepIndex: number): void {
	const freq = 320 * 2 ** (Math.min(stepIndex, 11) / 12);
	tone({
		freq,
		freqEnd: freq * 1.25,
		duration: 0.1,
		type: "sine",
		volume: 0.2,
		filterType: "lowpass",
		filterFreq: 2400,
	});
}

/** Resonant band-pass warp sweep: 220 -> 880 -> 330 Hz. */
export function playWarp(): void {
	tone({
		freq: 220,
		freqEnd: 880,
		duration: 0.38,
		type: "sine",
		volume: 0.28,
		filterType: "bandpass",
		filterFreq: 400,
		filterEnd: 1600,
	});
	tone({ freq: 880, freqEnd: 330, duration: 0.32, type: "triangle", volume: 0.2, delay: 0.36 });
	noiseBurst(0.5, 900, 0.1, 0.05);
}

/** Deep filtered sub-bass rumble, 90 -> 42 Hz with slow pulse. */
export function playBlackHole(): void {
	tone({
		freq: 90,
		freqEnd: 42,
		duration: 0.7,
		type: "sawtooth",
		volume: 0.3,
		filterType: "lowpass",
		filterFreq: 180,
	});
	tone({ freq: 55, freqEnd: 38, duration: 0.7, type: "sine", volume: 0.35 });
}

/** Ascending major-fifth/triad Earth-grant & purchase chime. */
export function playCredits(): void {
	tone({ freq: 523, duration: 0.14, type: "triangle", volume: 0.22 });
	tone({ freq: 784, duration: 0.16, type: "triangle", volume: 0.22, delay: 0.09 });
	tone({ freq: 1047, duration: 0.22, type: "triangle", volume: 0.2, delay: 0.18 });
}

/** Mechanical relay click + warm harmonic lock-in chord for Outposts/Starbases. */
export function playBuild(): void {
	noiseBurst(0.03, 2600, 0.22);
	tone({ freq: 392, duration: 0.12, type: "triangle", volume: 0.22, delay: 0.05 });
	tone({ freq: 523, duration: 0.12, type: "triangle", volume: 0.22, delay: 0.1 });
	tone({ freq: 659, duration: 0.26, type: "triangle", volume: 0.22, delay: 0.15 });
}

/** Crisp telemetry bid tick: short high blip with a click. */
export function playAuctionBid(): void {
	tone({ freq: 1560, duration: 0.06, type: "square", volume: 0.12 });
	tone({ freq: 880, duration: 0.08, type: "triangle", volume: 0.18, delay: 0.03 });
}

/** Rising gavel triad when an auction is won. */
export function playAuctionWin(): void {
	tone({ freq: 523, duration: 0.12, type: "triangle", volume: 0.22 });
	tone({ freq: 659, duration: 0.12, type: "triangle", volume: 0.22, delay: 0.09 });
	tone({ freq: 880, duration: 0.24, type: "triangle", volume: 0.24, delay: 0.18 });
}

/** Clean confirm chime for an accepted trade. */
export function playTradeAccept(): void {
	tone({ freq: 660, duration: 0.12, type: "sine", volume: 0.2 });
	tone({ freq: 990, duration: 0.2, type: "sine", volume: 0.2, delay: 0.1 });
}

/** Descending two-note decline for a rejected trade. */
export function playTradeDecline(): void {
	tone({ freq: 440, duration: 0.12, type: "sine", volume: 0.18 });
	tone({ freq: 294, duration: 0.2, type: "sine", volume: 0.18, delay: 0.11 });
}

export function setMuted(value: boolean): void {
	muted = value;
}

export function isMuted(): boolean {
	return muted;
}

/** Close and forget the shared AudioContext (app teardown). Idempotent;
 *  the singleton is nulled before close() so no cue can reuse a closing ctx. */
export function closeAudio(): void {
	const current = audio;
	audio = null;
	if (!current) return;
	try {
		void current.ctx.close().catch(() => undefined);
	} catch {
		return; // Closing a dead/unusual context must never break teardown.
	}
}

/** Test-only: reset module state between cases. */
export function _resetSfxForTests(): void {
	closeAudio();
	muted = false;
}
