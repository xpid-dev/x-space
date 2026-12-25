import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	isMuted,
	MUTE_KEY,
	playCue,
	resetAudioSession,
	resetSfxForTests,
	type SfxContextLike,
	type SfxGainLike,
	type SfxNodeLike,
	type SfxOscillatorLike,
	type SfxParamLike,
	setMuted,
	setSfxContextFactory,
	shutdownAudio,
	unlockAudio,
} from "./sfx";

class Param implements SfxParamLike {
	value = 0;
	setValueAtTime(value: number): void {
		this.value = value;
	}
	linearRampToValueAtTime(value: number): void {
		this.value = value;
	}
	exponentialRampToValueAtTime(value: number): void {
		this.value = value;
	}
}

class Node implements SfxNodeLike {
	disconnectCalls = 0;
	disconnected = false;
	connect(): unknown {
		return this;
	}
	disconnect(): void {
		this.disconnectCalls += 1;
		this.disconnected = true;
	}
}

class Gain extends Node implements SfxGainLike {
	gain = new Param();
}

class Oscillator extends Node implements SfxOscillatorLike {
	type: OscillatorType = "sine";
	frequency = new Param();
	onended: (() => void) | null = null;
	start(): void {}
	stop(): void {}
}

class Context implements SfxContextLike {
	currentTime = 4;
	state: SfxContextLike["state"] = "suspended";
	destination = new Node();
	sampleRate = 48_000;
	oscillators: Oscillator[] = [];
	gains: Gain[] = [];
	resumeCalls = 0;
	closeCalls = 0;
	resumePromise: Promise<void> | null = null;
	createGain(): SfxGainLike {
		const gain = new Gain();
		this.gains.push(gain);
		return gain;
	}
	createOscillator(): SfxOscillatorLike {
		const osc = new Oscillator();
		this.oscillators.push(osc);
		return osc;
	}
	resume(): Promise<void> {
		this.resumeCalls += 1;
		if (this.resumePromise) return this.resumePromise;
		this.state = "running";
		return Promise.resolve();
	}
	close(): Promise<void> {
		this.closeCalls += 1;
		this.state = "closed";
		return Promise.resolve();
	}
}

function memoryStorage() {
	const data = new Map<string, string>();
	return {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => {
			data.set(key, value);
		},
		removeItem: (key: string) => {
			data.delete(key);
		},
	};
}

let contexts: Context[];

function makeContext(): Context {
	const next = new Context();
	contexts.push(next);
	return next;
}

beforeEach(() => {
	contexts = [];
	vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
	vi.stubGlobal("localStorage", memoryStorage());
	resetSfxForTests();
	setSfxContextFactory(makeContext);
});

afterEach(() => {
	resetSfxForTests();
	vi.unstubAllGlobals();
});

describe("audio lifecycle teardown", () => {
	it("resetAudioSession stops/disconnects voices and drops pending cues but keeps the context", () => {
		unlockAudio();
		const context = contexts[0];
		if (!context) throw new Error("expected audio context");
		expect(contexts).toHaveLength(1);
		playCue("dice");
		expect(context.oscillators).toHaveLength(5);
		const activeOscillators = [...context.oscillators];
		const activeGains = context.gains.slice(1);

		context.state = "suspended";
		context.resumePromise = new Promise(() => {});
		playCue("warp");
		expect(context.oscillators).toHaveLength(5);

		resetAudioSession();
		expect(activeOscillators.every((osc) => osc.disconnected)).toBe(true);
		expect(activeGains.every((gain) => gain.disconnected)).toBe(true);
		expect(activeOscillators.every((osc) => osc.onended === null)).toBe(true);
		expect(context.closeCalls).toBe(0);
		expect(contexts).toHaveLength(1);

		context.state = "running";
		playCue("step");
		expect(context.oscillators).toHaveLength(6);
	});

	it("shutdownAudio closes the context exactly once and unlockAudio rebuilds afterward", () => {
		unlockAudio();
		playCue("credit");
		const first = contexts[0];
		if (!first) throw new Error("expected audio context");
		const voice = first.oscillators[0];
		const voiceGain = first.gains[1];
		expect(voice).toBeDefined();
		expect(voiceGain).toBeDefined();

		shutdownAudio();
		expect(first.closeCalls).toBe(1);
		expect(voice?.disconnected).toBe(true);
		expect(voiceGain?.disconnected).toBe(true);
		shutdownAudio();
		expect(first.closeCalls).toBe(1);
		expect(contexts).toHaveLength(1);

		playCue("dice");
		expect(first.oscillators).toHaveLength(2);
		unlockAudio();
		expect(contexts).toHaveLength(2);
		const second = contexts[1];
		expect(second?.state).toBe("running");
		playCue("build");
		expect(second?.oscillators).toHaveLength(3);
	});

	it("keeps the persisted mute preference across reset and shutdown", () => {
		setMuted(true);
		expect(isMuted()).toBe(true);
		expect(resetAudioSession).not.toThrow();
		shutdownAudio();
		expect(isMuted()).toBe(true);
		expect(localStorage.getItem(MUTE_KEY)).toBe("1");
		resetSfxForTests();
		expect(isMuted()).toBe(true);
	});

	it("disconnects voices on mute and clears them on the next reset safely", () => {
		setMuted(false);
		unlockAudio();
		playCue("warp");
		const context = contexts[0];
		if (!context) throw new Error("expected audio context");
		const oscillators = [...context.oscillators];
		expect(oscillators).toHaveLength(2);

		setMuted(true);
		expect(oscillators.every((osc) => osc.disconnected)).toBe(true);
		expect(oscillators.every((osc) => osc.onended === null)).toBe(true);
		expect(() => resetAudioSession()).not.toThrow();
		expect(context.closeCalls).toBe(0);
	});
});
