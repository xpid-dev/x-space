export type SfxName =
	| "dice"
	| "step"
	| "warp"
	| "rumble"
	| "credits"
	| "outpost"
	| "auction-bid"
	| "auction-win"
	| "trade-accept"
	| "trade-decline";

export interface SfxToneOptions {
	readonly frequency: number;
	readonly endFrequency?: number;
	readonly duration: number;
	readonly delay?: number;
	readonly type?: OscillatorType;
	readonly volume?: number;
}

export interface SfxContext {
	readonly state: string;
	resume(): Promise<void>;
	createTone(options: SfxToneOptions): void;
	setMasterVolume(value: number): void;
	stopAll(): void;
	close(): Promise<void>;
}

export type SfxContextFactory = () => SfxContext | null;

interface ActiveTone {
	readonly oscillator: OscillatorNode;
	readonly envelope: GainNode;
}

class WebAudioContext implements SfxContext {
	private readonly active = new Set<ActiveTone>();
	private readonly master: GainNode;

	constructor(private readonly context: AudioContext) {
		this.master = context.createGain();
		this.master.gain.value = 1;
		this.master.connect(context.destination);
	}

	get state(): string {
		return this.context.state;
	}

	resume(): Promise<void> {
		return this.context.resume();
	}

	setMasterVolume(value: number): void {
		this.master.gain.setValueAtTime(value, this.context.currentTime);
	}

	stopAll(): void {
		for (const { oscillator, envelope } of this.active) {
			try {
				oscillator.stop();
			} catch {
				// Already stopped nodes are harmless during cancellation.
			}
			try {
				oscillator.disconnect();
				envelope.disconnect();
			} catch {
				// Disconnected nodes are harmless during cancellation.
			}
		}
		this.active.clear();
	}

	createTone(options: SfxToneOptions): void {
		if (this.context.state === "closed") return;
		const oscillator = this.context.createOscillator();
		const envelope = this.context.createGain();
		const start = this.context.currentTime + (options.delay ?? 0);
		const end = start + options.duration;
		const volume = options.volume ?? 0.08;
		oscillator.type = options.type ?? "sine";
		oscillator.frequency.setValueAtTime(options.frequency, start);
		if (options.endFrequency !== undefined) {
			oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, end);
		}
		envelope.gain.setValueAtTime(0.0001, start);
		envelope.gain.exponentialRampToValueAtTime(volume, start + 0.012);
		envelope.gain.exponentialRampToValueAtTime(0.0001, end);
		oscillator.connect(envelope);
		envelope.connect(this.master);
		const tone = { oscillator, envelope };
		this.active.add(tone);
		oscillator.onended = () => {
			this.active.delete(tone);
			oscillator.disconnect();
			envelope.disconnect();
		};
		oscillator.start(start);
		oscillator.stop(end + 0.02);
	}

	async close(): Promise<void> {
		this.stopAll();
		try {
			await this.context.close();
		} finally {
			this.master.disconnect();
		}
	}
}

function browserContext(): SfxContext | null {
	let context: AudioContext | null = null;
	try {
		if (typeof window === "undefined" || !window.AudioContext) return null;
		context = new window.AudioContext();
		return new WebAudioContext(context);
	} catch {
		if (context) {
			try {
				void context.close().catch(() => undefined);
			} catch {
				// A failed construction must not leak the raw context.
			}
		}
		return null;
	}
}

const SOUNDS: Record<SfxName, readonly SfxToneOptions[]> = {
	dice: [
		{ frequency: 1100, endFrequency: 620, duration: 0.045, type: "square", volume: 0.035 },
		{
			frequency: 900,
			endFrequency: 480,
			duration: 0.04,
			delay: 0.055,
			type: "square",
			volume: 0.03,
		},
		{
			frequency: 1250,
			endFrequency: 700,
			duration: 0.05,
			delay: 0.11,
			type: "square",
			volume: 0.025,
		},
	],
	step: [{ frequency: 410, endFrequency: 650, duration: 0.09, type: "triangle", volume: 0.045 }],
	warp: [
		{ frequency: 160, endFrequency: 1400, duration: 0.38, type: "sawtooth", volume: 0.07 },
		{ frequency: 240, endFrequency: 1800, duration: 0.32, delay: 0.04, type: "sine", volume: 0.04 },
	],
	rumble: [
		{ frequency: 62, endFrequency: 34, duration: 0.72, type: "sine", volume: 0.13 },
		{
			frequency: 41,
			endFrequency: 28,
			duration: 0.62,
			delay: 0.04,
			type: "triangle",
			volume: 0.06,
		},
	],
	credits: [
		{ frequency: 660, duration: 0.14, type: "sine", volume: 0.055 },
		{ frequency: 990, duration: 0.2, delay: 0.09, type: "sine", volume: 0.05 },
	],
	outpost: [
		{ frequency: 330, duration: 0.12, type: "triangle", volume: 0.05 },
		{ frequency: 440, duration: 0.14, delay: 0.08, type: "triangle", volume: 0.05 },
		{ frequency: 660, duration: 0.22, delay: 0.16, type: "sine", volume: 0.06 },
	],
	"auction-bid": [
		{ frequency: 520, endFrequency: 760, duration: 0.1, type: "square", volume: 0.04 },
	],
	"auction-win": [
		{ frequency: 440, duration: 0.12, type: "triangle", volume: 0.05 },
		{ frequency: 660, duration: 0.16, delay: 0.08, type: "triangle", volume: 0.05 },
		{ frequency: 880, duration: 0.2, delay: 0.16, type: "sine", volume: 0.05 },
	],
	"trade-accept": [
		{ frequency: 540, duration: 0.1, type: "sine", volume: 0.045 },
		{ frequency: 810, duration: 0.16, delay: 0.07, type: "sine", volume: 0.045 },
	],
	"trade-decline": [
		{ frequency: 280, endFrequency: 180, duration: 0.16, type: "triangle", volume: 0.04 },
	],
};

export class SfxPlayer {
	private context: SfxContext | null = null;
	private muted = false;
	private generation = 0;

	constructor(private readonly factory: SfxContextFactory = browserContext) {}

	setMuted(muted: boolean): void {
		this.muted = muted;
		if (muted) this.context?.stopAll();
		this.context?.setMasterVolume(muted ? 0 : 1);
	}

	unlock(): void {
		if (this.muted) return;
		const generation = this.generation;
		try {
			if (!this.context) this.context = this.factory();
			const context = this.context;
			if (context?.state === "suspended") {
				void context.resume().catch(() => {
					if (this.generation !== generation || this.context !== context) return;
					this.context = null;
					context.stopAll();
					void context.close().catch(() => undefined);
				});
			}
		} catch {
			const context = this.context;
			this.context = null;
			if (context) {
				context.stopAll();
				void context.close().catch(() => undefined);
			}
		}
	}

	play(name: SfxName): void {
		if (this.muted) return;
		this.unlock();
		const context = this.context;
		if (!context || context.state === "closed") return;
		for (const tone of SOUNDS[name]) context.createTone(tone);
	}

	async dispose(): Promise<void> {
		this.generation += 1;
		const context = this.context;
		this.context = null;
		if (!context) return;
		context.stopAll();
		try {
			await context.close();
		} catch {
			// The context is already detached; cleanup must remain best-effort.
		}
	}
}
