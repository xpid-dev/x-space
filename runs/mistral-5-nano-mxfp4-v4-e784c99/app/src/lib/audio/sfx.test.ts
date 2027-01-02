import { describe, expect, it, vi } from "vitest";
import { SfxEngine } from "./sfx";

class FakeParam {
	value = 0;
	setValueAtTime = vi.fn(() => this);
	exponentialRampToValueAtTime = vi.fn(() => this);
	cancelScheduledValues = vi.fn(() => this);
	setTargetAtTime = vi.fn(() => this);
}

class FakeNode {
	connect = vi.fn(() => this);
	disconnect = vi.fn(() => this);
}

class FakeSource extends FakeNode {
	onended: (() => void) | null = null;
	start = vi.fn(() => this);
	stop = vi.fn(() => this);
}

function fakeAudioContext() {
	const oscillators: Array<FakeSource & { frequency: FakeParam }> = [];
	const gains: Array<FakeNode & { gain: FakeParam }> = [];
	const sources: FakeSource[] = [];
	const createGain = vi.fn(() => {
		const node = Object.assign(new FakeNode(), { gain: new FakeParam() });
		gains.push(node);
		return node;
	});
	const createOscillator = vi.fn(() => {
		const node = Object.assign(new FakeSource(), { frequency: new FakeParam(), type: "sine" });
		oscillators.push(node);
		return node;
	});
	const createBiquadFilter = vi.fn(() =>
		Object.assign(new FakeNode(), {
			frequency: new FakeParam(),
			Q: new FakeParam(),
			type: "lowpass",
		}),
	);
	const createBufferSource = vi.fn(() => {
		const node = new FakeSource();
		sources.push(node);
		return node;
	});
	const close = vi.fn(() => Promise.resolve());
	const context = {
		currentTime: 0,
		state: "running",
		sampleRate: 8_000,
		destination: new FakeNode(),
		createGain,
		createOscillator,
		createBiquadFilter,
		createBuffer: vi.fn((_channels: number, length: number) => ({
			getChannelData: () => new Float32Array(length),
		})),
		createBufferSource,
		resume: vi.fn(() => Promise.resolve()),
		close,
	} as unknown as AudioContext;
	return { context, oscillators, gains, sources, close };
}

describe("SfxEngine", () => {
	it("unlocks once and schedules filtered, envelope-shaped cues", () => {
		const audio = fakeAudioContext();
		const factory = vi.fn(() => audio.context);
		const engine = new SfxEngine(factory);
		engine.dice();
		expect(factory).not.toHaveBeenCalled();
		engine.unlock();
		engine.unlock();
		expect(factory).toHaveBeenCalledTimes(1);
		engine.step(2);
		engine.warp();
		engine.blackHole();
		engine.credits();
		engine.construction(true);
		engine.auctionBid();
		engine.auctionWin();
		engine.tradeOffer();
		engine.tradeAccept();
		engine.tradeDecline();
		expect(audio.oscillators.length).toBeGreaterThan(0);
		expect(audio.sources.length).toBeGreaterThan(0);
		expect(audio.oscillators.every((node) => node.start.mock.calls.length === 1)).toBe(true);
		expect(
			audio.gains.some((node) => node.gain.exponentialRampToValueAtTime.mock.calls.length > 0),
		).toBe(true);
		engine.dispose();
		expect(audio.close).toHaveBeenCalledTimes(1);
		expect(
			[...audio.oscillators, ...audio.sources].every((source) => source.stop.mock.calls.length > 0),
		).toBe(true);
	});

	it("mutes the master bus without scheduling new cues", () => {
		const audio = fakeAudioContext();
		const engine = new SfxEngine(() => audio.context);
		engine.unlock();
		engine.setMuted(true);
		expect(audio.gains[0]?.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, 0.015);
		const oscillatorCount = audio.oscillators.length;
		engine.dice();
		expect(audio.oscillators).toHaveLength(oscillatorCount);
		engine.dispose();
	});
});
