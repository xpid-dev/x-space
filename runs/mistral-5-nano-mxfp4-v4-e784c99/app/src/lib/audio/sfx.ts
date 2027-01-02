type AudioContextFactory = () => AudioContext;

interface ToneOptions {
	type: OscillatorType;
	frequency: number;
	endFrequency?: number;
	offset?: number;
	duration: number;
	volume?: number;
	filter?: BiquadFilterType;
	filterFrequency?: number;
	filterEndFrequency?: number;
}

interface NoiseOptions {
	offset?: number;
	duration: number;
	frequency: number;
	volume?: number;
}

/** Lazy, zero-asset Web Audio instrument panel. */
export class SfxEngine {
	#context: AudioContext | null = null;
	#master: GainNode | null = null;
	#nodes = new Set<AudioNode>();
	#sources = new Set<AudioScheduledSourceNode>();
	#muted = false;

	constructor(private readonly contextFactory?: AudioContextFactory) {}

	get muted(): boolean {
		return this.#muted;
	}

	setMuted(muted: boolean): void {
		this.#muted = muted;
		if (!this.#context || !this.#master) return;
		const now = this.#context.currentTime;
		this.#master.gain.cancelScheduledValues(now);
		this.#master.gain.setTargetAtTime(muted ? 0 : 0.22, now, 0.015);
	}

	unlock(): void {
		if (typeof window === "undefined" && !this.contextFactory) return;
		if (!this.#context) {
			try {
				const context = this.contextFactory ? this.contextFactory() : new window.AudioContext();
				const master = context.createGain();
				master.gain.value = this.#muted ? 0 : 0.22;
				master.connect(context.destination);
				this.#context = context;
				this.#master = master;
			} catch {
				return;
			}
		}
		if (this.#context.state === "suspended") {
			void this.#context.resume().catch(() => undefined);
		}
	}

	#ready(): AudioContext | null {
		if (this.#muted || !this.#context || this.#context.state === "closed" || !this.#master)
			return null;
		return this.#context;
	}

	#track(node: AudioNode): void {
		this.#nodes.add(node);
	}

	#source(source: AudioScheduledSourceNode, nodes: readonly AudioNode[]): void {
		this.#sources.add(source);
		for (const node of nodes) this.#track(node);
		source.onended = () => {
			this.#sources.delete(source);
			for (const node of nodes) {
				this.#nodes.delete(node);
				try {
					node.disconnect();
				} catch {
					this.#nodes.delete(node);
				}
			}
		};
	}

	#tone(options: ToneOptions): void {
		const context = this.#ready();
		const master = this.#master;
		if (!context || !master) return;
		const start = context.currentTime + (options.offset ?? 0);
		const duration = options.duration;
		const oscillator = context.createOscillator();
		const filter = context.createBiquadFilter();
		const gain = context.createGain();
		oscillator.type = options.type;
		oscillator.frequency.setValueAtTime(options.frequency, start);
		if (options.endFrequency !== undefined) {
			oscillator.frequency.exponentialRampToValueAtTime(
				Math.max(1, options.endFrequency),
				start + duration,
			);
		}
		filter.type = options.filter ?? "lowpass";
		filter.frequency.setValueAtTime(options.filterFrequency ?? 2_400, start);
		if (options.filterEndFrequency !== undefined) {
			filter.frequency.exponentialRampToValueAtTime(
				Math.max(1, options.filterEndFrequency),
				start + duration,
			);
		}
		filter.Q.value = 0.7;
		const volume = options.volume ?? 0.08;
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.025, duration / 3));
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		oscillator.connect(filter);
		filter.connect(gain);
		gain.connect(master);
		this.#source(oscillator, [oscillator, filter, gain]);
		oscillator.start(start);
		oscillator.stop(start + duration + 0.02);
	}

	#noise(options: NoiseOptions): void {
		const context = this.#ready();
		const master = this.#master;
		if (!context || !master) return;
		const start = context.currentTime + (options.offset ?? 0);
		const length = Math.max(1, Math.ceil(context.sampleRate * options.duration));
		const buffer = context.createBuffer(1, length, context.sampleRate);
		const data = buffer.getChannelData(0);
		let seed = 0x51f15e;
		for (let index = 0; index < data.length; index += 1) {
			seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
			data[index] = (seed / 0xffffffff) * 2 - 1;
		}
		const source = context.createBufferSource();
		const filter = context.createBiquadFilter();
		const gain = context.createGain();
		source.buffer = buffer;
		filter.type = "bandpass";
		filter.frequency.setValueAtTime(options.frequency, start);
		filter.Q.value = 1.2;
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(options.volume ?? 0.1, start + 0.008);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
		source.connect(filter);
		filter.connect(gain);
		gain.connect(master);
		this.#source(source, [source, filter, gain]);
		source.start(start);
		source.stop(start + options.duration + 0.01);
	}

	dice(): void {
		for (let click = 0; click < 6; click += 1) {
			this.#noise({
				offset: click * 0.085,
				duration: 0.045,
				frequency: 1_100 + click * 170,
				volume: 0.07,
			});
		}
		this.#tone({
			type: "triangle",
			frequency: 660,
			endFrequency: 880,
			offset: 0.61,
			duration: 0.12,
			volume: 0.09,
		});
		this.#tone({ type: "sine", frequency: 990, offset: 0.68, duration: 0.1, volume: 0.06 });
	}

	step(step: number): void {
		const frequency = 220 * 2 ** (Math.min(Math.max(step, 0), 16) / 24);
		this.#tone({
			type: "triangle",
			frequency,
			endFrequency: frequency * 1.08,
			duration: 0.09,
			volume: 0.055,
			filterFrequency: 1_800,
		});
	}

	warp(): void {
		this.#tone({
			type: "sawtooth",
			frequency: 220,
			endFrequency: 880,
			duration: 0.38,
			volume: 0.075,
			filter: "bandpass",
			filterFrequency: 500,
			filterEndFrequency: 2_400,
		});
		this.#tone({
			type: "sine",
			frequency: 880,
			endFrequency: 330,
			offset: 0.3,
			duration: 0.44,
			volume: 0.08,
		});
	}

	blackHole(): void {
		this.#tone({
			type: "sine",
			frequency: 90,
			endFrequency: 42,
			duration: 0.85,
			volume: 0.2,
			filterFrequency: 180,
		});
		this.#tone({
			type: "sawtooth",
			frequency: 55,
			endFrequency: 35,
			duration: 0.8,
			volume: 0.045,
			filterFrequency: 140,
		});
	}

	credits(): void {
		[523.25, 659.25, 783.99].forEach((frequency, index) => {
			this.#tone({ type: "sine", frequency, offset: index * 0.085, duration: 0.24, volume: 0.075 });
		});
	}

	auctionBid(): void {
		this.#noise({ duration: 0.025, frequency: 2_200, volume: 0.045 });
		this.#tone({
			type: "triangle",
			frequency: 1_250,
			endFrequency: 920,
			duration: 0.075,
			volume: 0.045,
			filterFrequency: 2_800,
		});
	}

	auctionWin(): void {
		[392, 523.25, 659.25].forEach((frequency, index) => {
			this.#tone({
				type: "triangle",
				frequency,
				offset: index * 0.075,
				duration: 0.3,
				volume: 0.065,
				filterFrequency: 2_200,
			});
		});
	}

	tradeOffer(): void {
		this.#tone({ type: "sine", frequency: 440, endFrequency: 660, duration: 0.16, volume: 0.055 });
	}

	tradeAccept(): void {
		[659.25, 880].forEach((frequency, index) => {
			this.#tone({ type: "sine", frequency, offset: index * 0.09, duration: 0.25, volume: 0.065 });
		});
	}

	tradeDecline(): void {
		[330, 220].forEach((frequency, index) => {
			this.#tone({
				type: "triangle",
				frequency,
				offset: index * 0.11,
				duration: 0.22,
				volume: 0.045,
				filterFrequency: 900,
			});
		});
	}

	construction(starbase = false): void {
		this.#noise({ duration: 0.04, frequency: 1_500, volume: 0.08 });
		const chord = starbase ? [261.63, 329.63, 392, 523.25] : [220, 277.18, 329.63];
		chord.forEach((frequency, index) => {
			this.#tone({
				type: "triangle",
				frequency,
				offset: 0.055 + index * 0.018,
				duration: 0.38,
				volume: 0.055,
			});
		});
	}

	dispose(): void {
		for (const source of this.#sources) {
			try {
				source.stop();
			} catch {
				this.#sources.delete(source);
			}
		}
		this.#sources.clear();
		for (const node of this.#nodes) {
			try {
				node.disconnect();
			} catch {
				this.#nodes.delete(node);
			}
		}
		this.#nodes.clear();
		this.#master?.disconnect();
		const context = this.#context;
		this.#context = null;
		this.#master = null;
		if (context && context.state !== "closed") void context.close().catch(() => undefined);
	}
}

export const sfx = new SfxEngine();
