/**
 * Zero-asset Web Audio sound effects for Space Monopoly.
 *
 * Every sound is synthesized on demand from oscillators and short noise
 * buffers, so the game ships no audio files. The AudioContext is created
 * lazily after the first user gesture (browser autoplay policy) and every
 * failure is swallowed: audio must never break gameplay.
 */

export type SoundCue = "dice" | "step" | "warp" | "black-hole" | "credits" | "charge" | "build";

export interface CueEvent {
	readonly cue: SoundCue;
	/** Milliseconds to wait before this cue plays. */
	readonly at?: number;
	/** Number of ship-step blips (clamped 1–12). */
	readonly steps?: number;
}

/** Minimum milliseconds between two plays of the same cue (prevents stacking). */
const CUE_THROTTLE: Record<SoundCue, number> = {
	dice: 120,
	step: 40,
	warp: 400,
	"black-hole": 800,
	credits: 140,
	charge: 140,
	build: 180,
};

type AudioContextCtor = typeof AudioContext;

/**
 * Local xorshift PRNG for synthesis noise. It deliberately avoids Math.random
 * so priming dice randomness in tests (or any caller) never perturbs audio,
 * and audio never consumes the game's random stream.
 */
let noiseState = (() => {
	const source = globalThis.crypto;
	if (source?.getRandomValues) {
		const values = new Uint32Array(1);
		source.getRandomValues(values);
		return (values[0] ?? 0x9e3779b9) >>> 0 || 0x9e3779b9;
	}
	return (Date.now() ^ 0x9e3779b9) >>> 0 || 0x9e3779b9;
})();

function noiseRandom(): number {
	noiseState ^= noiseState << 13;
	noiseState ^= noiseState >>> 17;
	noiseState ^= noiseState << 5;
	noiseState >>>= 0;
	return noiseState / 4_294_967_296;
}

function getAudioContextCtor(): AudioContextCtor | null {
	if (typeof window === "undefined") return null;
	const scope = window as unknown as {
		AudioContext?: AudioContextCtor;
		webkitAudioContext?: AudioContextCtor;
	};
	return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

export class SfxEngine {
	private context: AudioContext | null = null;
	private master: GainNode | null = null;
	private noiseBuffer: AudioBuffer | null = null;
	private muted = false;
	private lastPlayed = new Map<SoundCue, number>();
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private volume = 0.32;

	/** True once an AudioContext exists and is running. */
	get ready(): boolean {
		return this.context?.state === "running";
	}

	get isMuted(): boolean {
		return this.muted;
	}

	/**
	 * Create or resume the AudioContext. Call from a trusted user gesture.
	 * Safe to call repeatedly and in environments without Web Audio.
	 */
	unlock(): void {
		const ctor = getAudioContextCtor();
		if (!ctor) return;

		try {
			if (!this.context) {
				this.context = new ctor();
				this.master = this.context.createGain();
				this.master.gain.value = this.muted ? 0 : this.volume;
				this.master.connect(this.context.destination);
			}
			if (this.context.state === "suspended") {
				void this.context.resume().catch(() => undefined);
			}
		} catch {
			this.context = null;
			this.master = null;
		}
	}

	setMuted(muted: boolean): void {
		this.muted = muted;
		if (!this.context || !this.master) return;
		try {
			const now = this.context.currentTime;
			this.master.gain.cancelScheduledValues(now);
			this.master.gain.setTargetAtTime(muted ? 0 : this.volume, now, 0.02);
		} catch {
			// A closed context is simply silent.
		}
	}

	/** Play a single cue, respecting mute state and the throttle window. */
	play(cue: SoundCue, delayMs = 0): void {
		if (this.muted) return;
		this.unlock();
		const context = this.context;
		const master = this.master;
		if (!context || !master || context.state !== "running") return;

		const now = performance.now();
		const previous = this.lastPlayed.get(cue) ?? Number.NEGATIVE_INFINITY;
		if (now - previous < CUE_THROTTLE[cue] && delayMs === 0) return;
		this.lastPlayed.set(cue, now);

		const start = context.currentTime + Math.max(delayMs, 0) / 1000;
		try {
			this.render(cue, start, context, master);
		} catch {
			// Ignore synthesis failures (rare closed-context races).
		}
	}

	/** Schedule a list of cues from a state transition. */
	playSequence(events: readonly CueEvent[]): void {
		if (this.muted) return;
		if (events.length === 0) return;
		this.unlock();
		if (!this.ready) return;

		for (const event of events) {
			const delay = Math.max(event.at ?? 0, 0);
			if (delay === 0) {
				if (event.cue === "step") {
					this.playSteps(event.steps ?? 1, 0);
				} else {
					this.play(event.cue);
				}
				continue;
			}
			const timer = setTimeout(() => {
				this.timers.delete(timer);
				if (event.cue === "step") {
					this.playSteps(event.steps ?? 1, 0);
				} else {
					this.play(event.cue);
				}
			}, delay);
			this.timers.add(timer);
		}
	}

	/** Play a slow train of ship-step blips. */
	playSteps(steps: number, delayMs = 0): void {
		const count = Math.min(12, Math.max(1, Math.round(steps)));
		for (let index = 0; index < count; index += 1) {
			this.play("step", delayMs + index * 70);
		}
	}

	/** Cancel scheduled cues (used when the session resets or unmounts). */
	stopPending(): void {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
	}

	private getNoise(context: AudioContext): AudioBuffer {
		if (this.noiseBuffer && this.noiseBuffer.sampleRate === context.sampleRate) {
			return this.noiseBuffer;
		}
		const buffer = context.createBuffer(
			1,
			Math.floor(context.sampleRate * 1.5),
			context.sampleRate,
		);
		const data = buffer.getChannelData(0);
		for (let index = 0; index < data.length; index += 1) {
			data[index] = noiseRandom() * 2 - 1;
		}
		this.noiseBuffer = buffer;
		return buffer;
	}

	private render(cue: SoundCue, start: number, context: AudioContext, master: GainNode): void {
		switch (cue) {
			case "dice":
				this.renderDice(start, context, master);
				break;
			case "step":
				this.renderStep(start, context, master);
				break;
			case "warp":
				this.renderWarp(start, context, master);
				break;
			case "black-hole":
				this.renderBlackHole(start, context, master);
				break;
			case "credits":
				this.renderCredits(start, context, master);
				break;
			case "charge":
				this.renderCharge(start, context, master);
				break;
			case "build":
				this.renderBuild(start, context, master);
				break;
		}
	}

	private envelope(
		gain: GainNode,
		start: number,
		peak: number,
		attack: number,
		decay: number,
	): void {
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), start + attack);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
	}

	private tone(
		context: AudioContext,
		master: GainNode,
		options: {
			start: number;
			frequency: number;
			endFrequency?: number;
			duration: number;
			peak: number;
			type?: OscillatorType;
			attack?: number;
		},
	): void {
		const oscillator = context.createOscillator();
		const gain = context.createGain();
		oscillator.type = options.type ?? "sine";
		oscillator.frequency.setValueAtTime(options.frequency, options.start);
		if (options.endFrequency) {
			oscillator.frequency.exponentialRampToValueAtTime(
				options.endFrequency,
				options.start + options.duration,
			);
		}
		this.envelope(gain, options.start, options.peak, options.attack ?? 0.006, options.duration);
		oscillator.connect(gain).connect(master);
		oscillator.start(options.start);
		oscillator.stop(options.start + options.duration + 0.08);
	}

	private noise(
		context: AudioContext,
		master: GainNode,
		options: {
			start: number;
			duration: number;
			peak: number;
			filterType: BiquadFilterType;
			frequency: number;
			endFrequency?: number;
			q?: number;
		},
	): void {
		const source = context.createBufferSource();
		source.buffer = this.getNoise(context);
		const filter = context.createBiquadFilter();
		filter.type = options.filterType;
		filter.frequency.setValueAtTime(options.frequency, options.start);
		if (options.endFrequency) {
			filter.frequency.exponentialRampToValueAtTime(
				options.endFrequency,
				options.start + options.duration,
			);
		}
		filter.Q.value = options.q ?? 0.9;
		const gain = context.createGain();
		this.envelope(gain, options.start, options.peak, 0.01, options.duration);
		source.connect(filter).connect(gain).connect(master);
		source.start(options.start, noiseRandom() * 0.4);
		source.stop(options.start + options.duration + 0.08);
	}

	private renderDice(start: number, context: AudioContext, master: GainNode): void {
		for (let index = 0; index < 6; index += 1) {
			const time = start + index * 0.045 + noiseRandom() * 0.012;
			const peak = 0.2 - index * 0.022;
			this.noise(context, master, {
				start: time,
				duration: 0.035,
				peak,
				filterType: "bandpass",
				frequency: 2100 + noiseRandom() * 1400,
				q: 1.6,
			});
			this.tone(context, master, {
				start: time,
				frequency: 340 + noiseRandom() * 220,
				duration: 0.03,
				peak: peak * 0.4,
				type: "square",
			});
		}
	}

	private renderStep(start: number, context: AudioContext, master: GainNode): void {
		this.tone(context, master, {
			start,
			frequency: 620,
			endFrequency: 880,
			duration: 0.055,
			peak: 0.075,
			type: "triangle",
			attack: 0.004,
		});
		this.noise(context, master, {
			start,
			duration: 0.03,
			peak: 0.03,
			filterType: "highpass",
			frequency: 1600,
		});
	}

	private renderWarp(start: number, context: AudioContext, master: GainNode): void {
		this.noise(context, master, {
			start,
			duration: 0.62,
			peak: 0.16,
			filterType: "bandpass",
			frequency: 320,
			endFrequency: 4600,
			q: 1.1,
		});
		this.tone(context, master, {
			start,
			frequency: 170,
			endFrequency: 1500,
			duration: 0.55,
			peak: 0.1,
			type: "sawtooth",
		});
		this.tone(context, master, {
			start: start + 0.34,
			frequency: 880,
			endFrequency: 1760,
			duration: 0.22,
			peak: 0.07,
			type: "sine",
		});
	}

	private renderBlackHole(start: number, context: AudioContext, master: GainNode): void {
		this.tone(context, master, {
			start,
			frequency: 68,
			endFrequency: 34,
			duration: 1.3,
			peak: 0.24,
			type: "sine",
			attack: 0.16,
		});
		this.tone(context, master, {
			start,
			frequency: 102,
			endFrequency: 48,
			duration: 1.1,
			peak: 0.08,
			type: "triangle",
			attack: 0.2,
		});
		this.noise(context, master, {
			start,
			duration: 1.15,
			peak: 0.11,
			filterType: "lowpass",
			frequency: 420,
			endFrequency: 120,
			q: 0.7,
		});
	}

	private renderCredits(start: number, context: AudioContext, master: GainNode): void {
		const notes = [880, 1318.5, 1760];
		for (const [index, frequency] of notes.entries()) {
			this.tone(context, master, {
				start: start + index * 0.055,
				frequency,
				duration: 0.16 - index * 0.02,
				peak: 0.075 - index * 0.014,
				type: "triangle",
			});
		}
	}

	private renderCharge(start: number, context: AudioContext, master: GainNode): void {
		this.tone(context, master, {
			start,
			frequency: 360,
			endFrequency: 150,
			duration: 0.24,
			peak: 0.08,
			type: "triangle",
		});
	}

	private renderBuild(start: number, context: AudioContext, master: GainNode): void {
		this.tone(context, master, {
			start,
			frequency: 128,
			endFrequency: 62,
			duration: 0.22,
			peak: 0.18,
			type: "sine",
		});
		this.noise(context, master, {
			start,
			duration: 0.09,
			peak: 0.09,
			filterType: "bandpass",
			frequency: 2400,
			q: 2.4,
		});
		this.tone(context, master, {
			start: start + 0.05,
			frequency: 990,
			endFrequency: 1320,
			duration: 0.18,
			peak: 0.06,
			type: "triangle",
		});
	}
}

/** Shared engine used by the reactive store wrapper. */
export const sfx = new SfxEngine();
