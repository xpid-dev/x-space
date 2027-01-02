import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	_resetSfxForTests,
	closeAudio,
	isMuted,
	playAuctionBid,
	playAuctionWin,
	playBlackHole,
	playBuild,
	playCredits,
	playDice,
	playStep,
	playTradeAccept,
	playTradeDecline,
	playWarp,
	setMuted,
} from "./sfx";

class FakeParam {
	value = 0;
	setValueAtTime = vi.fn();
	exponentialRampToValueAtTime = vi.fn();
	linearRampToValueAtTime = vi.fn();
}
class FakeNode {
	frequency = new FakeParam();
	gain = new FakeParam();
	Q = new FakeParam();
	type = "sine";
	connect = vi.fn();
	disconnect = vi.fn();
	start = vi.fn();
	stop = vi.fn();
}
class FakeAudioContext {
	static instances: FakeAudioContext[] = [];
	state: AudioContextState = "running";
	currentTime = 0;
	sampleRate = 44100;
	destination = new FakeNode();
	oscillators: FakeNode[] = [];
	constructor() {
		FakeAudioContext.instances.push(this);
	}
	createOscillator(): FakeNode {
		const osc = new FakeNode();
		this.oscillators.push(osc);
		return osc;
	}
	createGain(): FakeNode {
		return new FakeNode();
	}
	createBiquadFilter(): FakeNode {
		return new FakeNode();
	}
	createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
		return {
			length,
			sampleRate,
			numberOfChannels: 1,
			duration: length / sampleRate,
			getChannelData: () => new Float32Array(length),
		} as unknown as AudioBuffer;
	}
	createBufferSource(): FakeNode {
		return new FakeNode();
	}
	resume(): Promise<void> {
		return Promise.resolve();
	}
}

describe("sfx", () => {
	beforeEach(() => {
		_resetSfxForTests();
		FakeAudioContext.instances = [];
		vi.stubGlobal("window", { AudioContext: FakeAudioContext });
	});
	afterEach(() => {
		_resetSfxForTests();
		vi.unstubAllGlobals();
	});

	it("creates one lazy context and schedules tones for each cue", () => {
		playDice();
		playStep(0);
		playStep(5);
		playWarp();
		playBlackHole();
		playCredits();
		playBuild();
		playAuctionBid();
		playAuctionWin();
		playTradeAccept();
		playTradeDecline();
		expect(FakeAudioContext.instances).toHaveLength(1);
		const oscillators = FakeAudioContext.instances[0]?.oscillators ?? [];
		expect(oscillators.length).toBeGreaterThan(10);
		expect(oscillators.every((o) => o.start.mock.calls.length === 1)).toBe(true);
	});

	it("is a no-op while muted (no context created)", () => {
		setMuted(true);
		playDice();
		playStep(1);
		playWarp();
		playAuctionBid();
		playTradeAccept();
		expect(FakeAudioContext.instances).toHaveLength(0);
		expect(isMuted()).toBe(true);
		setMuted(false);
		expect(isMuted()).toBe(false);
	});

	it("never throws without window/AudioContext", () => {
		vi.stubGlobal("window", undefined);
		expect(() => playDice()).not.toThrow();
		expect(() => playWarp()).not.toThrow();
	});

	it("closeAudio is idempotent and lets a fresh context be created", () => {
		playDice();
		expect(FakeAudioContext.instances).toHaveLength(1);
		closeAudio();
		expect(() => closeAudio()).not.toThrow();
		playDice();
		expect(FakeAudioContext.instances).toHaveLength(2);
	});

	it("never throws when the constructor throws", () => {
		class Exploding extends FakeAudioContext {
			constructor() {
				super();
				throw new Error("blocked");
			}
		}
		vi.stubGlobal("window", { AudioContext: Exploding });
		expect(() => playCredits()).not.toThrow();
	});
});
