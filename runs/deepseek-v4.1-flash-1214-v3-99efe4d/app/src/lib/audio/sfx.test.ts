import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame } from "$lib/engine/game";
import type { GameEvent, GameState } from "$lib/engine/types";
import {
	isMuted,
	MUTE_KEY,
	playCue,
	resetSfxForTests,
	type SfxContextLike,
	type SfxGainLike,
	type SfxNodeLike,
	type SfxOscillatorLike,
	type SfxParamLike,
	setMuted,
	setSfxContextFactory,
	unlockAudio,
} from "./sfx";
import { emitTransitionSfx } from "./transitionSfx";

class FakeParam implements SfxParamLike {
	value = 0;
	readonly events: string[] = [];
	setValueAtTime(value: number, when: number): void {
		this.value = value;
		this.events.push(`set:${value}@${when}`);
	}
	linearRampToValueAtTime(value: number, when: number): void {
		this.value = value;
		this.events.push(`linear:${value}@${when}`);
	}
	exponentialRampToValueAtTime(value: number, when: number): void {
		this.value = value;
		this.events.push(`exp:${value}@${when}`);
	}
}

class FakeNode implements SfxNodeLike {
	readonly connections: unknown[] = [];
	disconnected = false;
	connect(destination: SfxNodeLike | SfxParamLike): unknown {
		this.connections.push(destination);
		return destination;
	}
	disconnect(): void {
		this.disconnected = true;
	}
}

class FakeGain extends FakeNode implements SfxGainLike {
	gain = new FakeParam();
}

class FakeOscillator extends FakeNode implements SfxOscillatorLike {
	type: OscillatorType = "sine";
	frequency = new FakeParam();
	onended: (() => void) | null = null;
	startedAt: number | null = null;
	stoppedAt: number | null = null;
	start(when = 0): void {
		this.startedAt = when;
	}
	stop(when = 0): void {
		this.stoppedAt = when;
	}
}

class FakeContext implements SfxContextLike {
	currentTime = 10;
	state: SfxContextLike["state"] = "suspended";
	destination = new FakeNode();
	sampleRate = 48_000;
	readonly oscillators: FakeOscillator[] = [];
	readonly gains: FakeGain[] = [];
	resumeCalls = 0;
	closed = false;
	createGain(): SfxGainLike {
		const gain = new FakeGain();
		this.gains.push(gain);
		return gain;
	}
	createOscillator(): SfxOscillatorLike {
		const osc = new FakeOscillator();
		this.oscillators.push(osc);
		return osc;
	}
	resume(): Promise<void> {
		this.resumeCalls += 1;
		this.state = "running";
		return Promise.resolve();
	}
	close(): Promise<void> {
		this.closed = true;
		this.state = "closed";
		return Promise.resolve();
	}
}

function memoryStorage() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => {
			data.set(key, value);
		},
		removeItem: (key: string) => {
			data.delete(key);
		},
	};
}

function stubWindow(reducedMotion = false): void {
	vi.stubGlobal("window", {
		matchMedia: (query: string) => ({ matches: reducedMotion && query.includes("reduce") }),
	});
}

let context: FakeContext;

beforeEach(() => {
	context = new FakeContext();
	stubWindow();
	vi.stubGlobal("localStorage", memoryStorage());
	resetSfxForTests();
	setSfxContextFactory(() => context);
});

afterEach(() => {
	resetSfxForTests();
	vi.unstubAllGlobals();
});

describe("zero-asset Web Audio SFX", () => {
	it("stays silent before a user gesture and creates one lazy context", () => {
		let created = 0;
		setSfxContextFactory(() => {
			created += 1;
			context.state = "suspended";
			return context;
		});
		playCue("dice");
		expect(created).toBe(0);
		expect(context.oscillators).toHaveLength(0);

		unlockAudio();
		context.state = "suspended";
		unlockAudio();
		expect(created).toBe(1);
		expect(context.resumeCalls).toBe(2);
	});

	it("synthesizes every cue and never throws when audio is unsupported", () => {
		setSfxContextFactory(() => null);
		expect(() => unlockAudio()).not.toThrow();
		expect(() => playCue("warp")).not.toThrow();

		setSfxContextFactory(() => context);
		unlockAudio();
		const counts: Record<string, number> = {};
		for (const cue of [
			"dice",
			"step",
			"warp",
			"black-hole",
			"credit",
			"build",
			"auction-bid",
			"auction-win",
			"trade-accept",
			"trade-decline",
		] as const) {
			const before = context.oscillators.length;
			playCue(cue);
			counts[cue] = context.oscillators.length - before;
		}
		expect(counts).toEqual({
			dice: 5,
			step: 1,
			warp: 2,
			"black-hole": 2,
			credit: 2,
			build: 3,
			"auction-bid": 2,
			"auction-win": 4,
			"trade-accept": 3,
			"trade-decline": 2,
		});
		expect(context.oscillators.every((osc) => osc.startedAt !== null)).toBe(true);
		expect(context.oscillators.every((osc) => osc.stoppedAt !== null)).toBe(true);
	});

	it("supports delayed per-step cues from the transition mapper", () => {
		unlockAudio();
		const base = createGame(2);
		context.oscillators.length = 0;
		const moved: GameState = {
			...base,
			lastRoll: [2, 3],
			lastMove: {
				playerId: 0,
				from: 0,
				to: 5,
				steps: [1, 2, 3, 4, 5],
				earthGrants: 0,
				trappedByBlackHole: false,
			},
		};
		emitTransitionSfx(base, moved);
		// 5 dice clicks + 5 step blips; step starts are staggered from context.currentTime.
		expect(context.oscillators).toHaveLength(10);
		const starts = context.oscillators.slice(5).map((osc) => osc.startedAt ?? 0);
		expect(starts).toEqual([10, 10.09, 10.18, 10.27, 10.36]);
	});

	it("shortens per-step blips when reduced motion is requested", () => {
		stubWindow(true);
		unlockAudio();
		const base = createGame(2);
		context.oscillators.length = 0;
		const moved: GameState = {
			...base,
			lastRoll: [3, 3],
			lastMove: {
				playerId: 0,
				from: 0,
				to: 6,
				steps: [1, 2, 3, 4, 5, 6],
				earthGrants: 0,
				trappedByBlackHole: false,
			},
		};
		emitTransitionSfx(base, moved);
		// 5 dice clicks + 1 immediate step blip (no delayed cascade).
		expect(context.oscillators).toHaveLength(6);
		expect(context.oscillators.at(-1)?.startedAt).toBe(10);
	});

	it("emits synthesized cues for auction and trade events", () => {
		unlockAudio();
		const base = createGame(2);
		const cases: [GameEvent, number][] = [
			[{ type: "auction-bid", playerId: 0, spaceIndex: 2, amount: 6 }, 2],
			[{ type: "auction-drop", playerId: 0, spaceIndex: 2 }, 0],
			[{ type: "auction-win", playerId: 0, spaceIndex: 2, price: 6 }, 4],
			[
				{
					type: "trade",
					proposerId: 0,
					recipientId: 1,
					creditsProposer: 50,
					creditsRecipient: 0,
					spacesProposer: [1],
					spacesRecipient: [],
					thrustersProposer: [],
					thrustersRecipient: [],
				},
				3,
			],
			[{ type: "trade-declined", proposerId: 0, recipientId: 1 }, 2],
		];
		for (const [event, expected] of cases) {
			const before = context.oscillators.length;
			emitTransitionSfx(base, { ...base, lastEvent: event });
			expect(context.oscillators.length - before, event.type).toBe(expected);
		}
	});

	it("persists mute preference and silences active voices immediately", () => {
		const storage = memoryStorage();
		vi.stubGlobal("localStorage", storage);
		unlockAudio();
		playCue("dice");
		expect(context.oscillators).toHaveLength(5);
		expect(isMuted()).toBe(false);

		setMuted(true);
		expect(isMuted()).toBe(true);
		expect(storage.getItem(MUTE_KEY)).toBe("1");
		expect(context.gains[0]?.gain.value).toBe(0);
		expect(context.oscillators.every((osc) => osc.onended === null)).toBe(true);

		playCue("warp");
		expect(context.oscillators).toHaveLength(5);

		setMuted(false);
		expect(storage.getItem(MUTE_KEY)).toBe("0");
		expect(context.gains[0]?.gain.value).toBe(0.7);
		playCue("warp");
		expect(context.oscillators).toHaveLength(7);

		// A fresh page load reads the persisted preference.
		setMuted(true);
		resetSfxForTests();
		expect(isMuted()).toBe(true);
	});
});
