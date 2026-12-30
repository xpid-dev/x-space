/**
 * M8 decomposition — synthesized voice builders for the SFX palette
 * (docs/DESIGN-BRIEF.md §7).
 *
 * Pure Web Audio graph construction: every cue is shaped from oscillators +
 * filtered noise with ADSR-ish envelopes and gentle gain staging — a cohesive
 * sci-fi instrument panel, never raw beeps. No context lifecycle lives here;
 * ./sfx.ts owns the AudioContext singleton, mute state, and cue dispatch, and
 * passes the context + master bus into `playCue`.
 */

export type SfxName =
	| "dice-tumble"
	| "dice-lock"
	| "step"
	| "warp"
	| "blackhole"
	| "credit"
	| "build"
	| "card-flip"
	| "victory"
	| "auction-bid"
	| "auction-win"
	| "trade-accept"
	| "trade-decline";

interface ToneOptions {
	readonly type: OscillatorType;
	/** Start frequency (Hz); glides to `to` over the duration when provided. */
	readonly from: number;
	readonly to?: number;
	readonly duration: number;
	readonly gain: number;
	readonly delay?: number;
	/** Low-pass/band-pass shaping — every cue stays filtered (no raw beeps). */
	readonly filter?: {
		readonly type: BiquadFilterType;
		readonly freq: number;
		/** Optional cutoff glide target (band-pass sweeps). */
		readonly to?: number;
		readonly q?: number;
	};
	/** Slow amplitude pulse (Black Hole rumble). */
	readonly pulseHz?: number;
}

/** One envelope-shaped oscillator voice (attack → exponential decay). */
function tone(context: AudioContext, out: GainNode, options: ToneOptions): void {
	const start = context.currentTime + (options.delay ?? 0);
	const osc = context.createOscillator();
	osc.type = options.type;
	osc.frequency.setValueAtTime(options.from, start);
	if (options.to !== undefined) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(options.to, 1), start + options.duration);
	}
	const envelope = context.createGain();
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.exponentialRampToValueAtTime(
		options.gain,
		start + Math.min(0.02, options.duration * 0.2),
	);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);

	let tail: AudioNode = envelope;
	if (options.filter) {
		const filter = context.createBiquadFilter();
		filter.type = options.filter.type;
		filter.frequency.setValueAtTime(options.filter.freq, start);
		if (options.filter.to !== undefined) {
			filter.frequency.exponentialRampToValueAtTime(
				Math.max(options.filter.to, 1),
				start + options.duration,
			);
		}
		filter.Q.value = options.filter.q ?? 0.8;
		envelope.connect(filter);
		tail = filter;
	}
	if (options.pulseHz !== undefined) {
		// Sub-bass amplitude pulse (slow LFO on the gain node).
		const lfo = context.createOscillator();
		lfo.type = "sine";
		lfo.frequency.value = options.pulseHz;
		const depth = context.createGain();
		depth.gain.value = options.gain * 0.4;
		lfo.connect(depth);
		depth.connect(envelope.gain);
		lfo.start(start);
		lfo.stop(start + options.duration + 0.05);
	}
	osc.connect(envelope);
	tail.connect(out);
	osc.start(start);
	osc.stop(start + options.duration + 0.05);
}

/** Cached 1s white-noise buffer (dice clicks, relay ticks, card whoosh). */
let noiseBuffer: AudioBuffer | null = null;

function noise(
	context: AudioContext,
	out: GainNode,
	options: {
		readonly duration: number;
		readonly gain: number;
		readonly delay?: number;
		readonly filter: {
			readonly type: BiquadFilterType;
			readonly freq: number;
			readonly to?: number;
			readonly q?: number;
		};
	},
): void {
	if (noiseBuffer === null) {
		noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
		const channel = noiseBuffer.getChannelData(0);
		for (let i = 0; i < channel.length; i += 1) {
			channel[i] = Math.random() * 2 - 1;
		}
	}
	const start = context.currentTime + (options.delay ?? 0);
	const source = context.createBufferSource();
	source.buffer = noiseBuffer;
	source.loop = true;
	const filter = context.createBiquadFilter();
	filter.type = options.filter.type;
	filter.frequency.setValueAtTime(options.filter.freq, start);
	if (options.filter.to !== undefined) {
		filter.frequency.exponentialRampToValueAtTime(options.filter.to, start + options.duration);
	}
	filter.Q.value = options.filter.q ?? 1;
	const envelope = context.createGain();
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.exponentialRampToValueAtTime(options.gain, start + 0.008);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
	source.connect(filter);
	filter.connect(envelope);
	envelope.connect(out);
	source.start(start);
	source.stop(start + options.duration + 0.05);
}

/** Fire one cue's node graph on the given context/master bus. Exhaustive over SfxName. */
export function playCue(context: AudioContext, out: GainNode, name: SfxName, stepIndex = 0): void {
	switch (name) {
		case "dice-tumble": {
			// Staggered filtered mechanical clicks across the tumble (~650ms).
			for (let i = 0; i < 7; i += 1) {
				noise(context, out, {
					duration: 0.03,
					gain: 0.16 - i * 0.015,
					delay: 0.05 + i * 0.085 + (i % 2) * 0.012,
					filter: { type: "bandpass", freq: 1900 + (i % 3) * 420, q: 2.4 },
				});
			}
			break;
		}
		case "dice-lock": {
			// Crisp dual-tone lock blip + settle tick.
			tone(context, out, {
				type: "triangle",
				from: 660,
				duration: 0.07,
				gain: 0.2,
				filter: { type: "lowpass", freq: 2600 },
			});
			tone(context, out, {
				type: "triangle",
				from: 990,
				duration: 0.09,
				gain: 0.16,
				delay: 0.06,
				filter: { type: "lowpass", freq: 3200 },
			});
			noise(context, out, {
				duration: 0.025,
				gain: 0.08,
				filter: { type: "highpass", freq: 2400 },
			});
			break;
		}
		case "step": {
			// Ascending pitched telemetry hop — climbs with each tile of the roll.
			const freq = 392 * 2 ** (Math.min(stepIndex, 13) / 12);
			tone(context, out, {
				type: "sine",
				from: freq,
				to: freq * 1.06,
				duration: 0.09,
				gain: 0.14,
				filter: { type: "lowpass", freq: freq * 3 },
			});
			break;
		}
		case "warp": {
			// Resonant band-pass-swept shimmer: 220Hz → 880Hz → 330Hz glide.
			tone(context, out, {
				type: "sawtooth",
				from: 220,
				to: 880,
				duration: 0.34,
				gain: 0.12,
				filter: { type: "bandpass", freq: 500, to: 1800, q: 6 },
			});
			tone(context, out, {
				type: "sawtooth",
				from: 880,
				to: 330,
				duration: 0.4,
				gain: 0.12,
				delay: 0.32,
				filter: { type: "bandpass", freq: 1600, to: 600, q: 6 },
			});
			tone(context, out, {
				type: "sine",
				from: 440,
				to: 165,
				duration: 0.5,
				gain: 0.1,
				delay: 0.3,
				filter: { type: "lowpass", freq: 1200 },
			});
			break;
		}
		case "blackhole": {
			// Deep filtered sub-bass drone 90Hz → 42Hz with a slow amplitude pulse.
			tone(context, out, {
				type: "sine",
				from: 90,
				to: 42,
				duration: 0.95,
				gain: 0.3,
				pulseHz: 5.5,
				filter: { type: "lowpass", freq: 220 },
			});
			tone(context, out, {
				type: "sawtooth",
				from: 88,
				to: 41,
				duration: 0.9,
				gain: 0.06,
				delay: 0.04,
				filter: { type: "lowpass", freq: 160 },
			});
			break;
		}
		case "credit": {
			// Ascending major-triad chime (Earth grant / purchase settled).
			const triad = [523.25, 659.25, 783.99];
			triad.forEach((freq, i) => {
				tone(context, out, {
					type: "sine",
					from: freq,
					duration: 0.34,
					gain: 0.14,
					delay: i * 0.07,
					filter: { type: "lowpass", freq: freq * 2.4 },
				});
			});
			break;
		}
		case "build": {
			// Mechanical relay click + warm harmonic lock-in chord.
			noise(context, out, {
				duration: 0.02,
				gain: 0.12,
				filter: { type: "bandpass", freq: 3000, q: 3 },
			});
			[220, 277.18, 329.63].forEach((freq, i) => {
				tone(context, out, {
					type: "triangle",
					from: freq,
					duration: 0.4,
					gain: 0.1,
					delay: 0.05 + i * 0.03,
					filter: { type: "lowpass", freq: freq * 3 },
				});
			});
			break;
		}
		case "card-flip": {
			// Short filtered whoosh under the 3D flip.
			noise(context, out, {
				duration: 0.18,
				gain: 0.1,
				filter: { type: "bandpass", freq: 700, to: 2600, q: 1.6 },
			});
			tone(context, out, {
				type: "sine",
				from: 320,
				to: 520,
				duration: 0.16,
				gain: 0.07,
				filter: { type: "lowpass", freq: 1400 },
			});
			break;
		}
		case "victory": {
			// Celebrating C-E-G-C fanfare with soft decay.
			[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
				tone(context, out, {
					type: "triangle",
					from: freq,
					duration: i === 3 ? 0.7 : 0.3,
					gain: 0.13,
					delay: i * 0.12,
					filter: { type: "lowpass", freq: freq * 2.2 },
				});
			});
			break;
		}
		case "auction-bid": {
			// Relay tick + rising bid blip — a gavel-adjacent chirp per raise.
			noise(context, out, {
				duration: 0.02,
				gain: 0.1,
				filter: { type: "bandpass", freq: 2400, q: 3 },
			});
			tone(context, out, {
				type: "square",
				from: 440,
				to: 660,
				duration: 0.09,
				gain: 0.08,
				filter: { type: "lowpass", freq: 1800 },
			});
			break;
		}
		case "auction-win": {
			// Double gavel thud under a resolving major-third chime.
			for (const [delay, gain] of [
				[0, 0.22],
				[0.12, 0.16],
			] as const) {
				tone(context, out, {
					type: "sine",
					from: 130,
					to: 65,
					duration: 0.12,
					gain,
					delay,
					filter: { type: "lowpass", freq: 320 },
				});
				noise(context, out, {
					duration: 0.03,
					gain: gain * 0.5,
					delay,
					filter: { type: "bandpass", freq: 900, q: 1.4 },
				});
			}
			[523.25, 659.25].forEach((freq, i) => {
				tone(context, out, {
					type: "sine",
					from: freq,
					duration: 0.3,
					gain: 0.12,
					delay: 0.16 + i * 0.08,
					filter: { type: "lowpass", freq: freq * 2.4 },
				});
			});
			break;
		}
		case "trade-accept": {
			// Warm ascending fourth — handshake confirmed.
			[392, 523.25].forEach((freq, i) => {
				tone(context, out, {
					type: "triangle",
					from: freq,
					duration: 0.26,
					gain: 0.13,
					delay: i * 0.09,
					filter: { type: "lowpass", freq: freq * 2.6 },
				});
			});
			break;
		}
		case "trade-decline": {
			// Descending minor second, damped — door closed gently.
			tone(context, out, {
				type: "triangle",
				from: 330,
				to: 294,
				duration: 0.22,
				gain: 0.12,
				filter: { type: "lowpass", freq: 900 },
			});
			break;
		}
	}
}
