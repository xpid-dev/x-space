import { describe, expect, it, vi } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, RollResult } from "$lib/engine/types";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	ChoreographyDirector,
	type ChoreographyHooks,
	MAX_TURN_MS,
	specialTurnDuration,
} from "./director";

function roller(...values: number[]): () => number {
	let index = 0;
	return () => {
		const value = values[index];
		index += 1;
		if (value === undefined) throw new Error("Dice sequence exhausted");
		return value;
	};
}

function scenario(position: number): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("Missing test player");
	state.players[0] = { ...player, position };
	return state;
}

function hooks(overrides: Partial<ChoreographyHooks> = {}): ChoreographyHooks {
	return {
		onVisualState: () => {},
		onFlight: () => {},
		onDice: () => {},
		onMotion: () => {},
		onEffect: () => {},
		onEffectTarget: () => {},
		onEarthPulse: () => {},
		onSettled: () => {},
		onCancelled: () => {},
		...overrides,
	};
}

interface Observation {
	at: number;
	kind: string;
	position: number;
	credits: number;
	effect: string;
	motion: string;
	earth: boolean;
	flight: string;
}

interface ObservedRun {
	director: ChoreographyDirector;
	observations: Observation[];
}

function observe(before: GameState, result: RollResult): ObservedRun {
	const started = Date.now();
	let visual = before;
	let effect = "none";
	let motion = "idle";
	let earth = false;
	let flight = "none";
	const observations: Observation[] = [];
	const record = (kind: string): void => {
		const player = visual.players[0];
		observations.push({
			at: Date.now() - started,
			kind,
			position: player?.position ?? -1,
			credits: player?.credits ?? -1,
			effect,
			motion,
			earth,
			flight,
		});
	};
	const director = new ChoreographyDirector(
		hooks({
			onVisualState: (state) => {
				visual = state;
				record("visual");
			},
			onFlight: (frame) => {
				flight = frame?.kind ?? "none";
				record(`flight:${flight}`);
			},
			onMotion: (phase) => {
				motion = phase;
				record(`motion:${phase}`);
			},
			onEffect: (kind) => {
				effect = kind;
				record(`effect:${kind}`);
			},
			onEarthPulse: (active) => {
				earth = active;
				record(`earth:${active}`);
			},
			onSettled: () => record("settled"),
			onCancelled: () => record("cancelled"),
		}),
	);
	director.play(before, result);
	return { director, observations };
}

function observation(observations: readonly Observation[], kind: string): Observation {
	const found = observations.find((entry) => entry.kind === kind);
	if (!found) throw new Error(`Missing ${kind} observation`);
	return found;
}

describe("choreography timing", () => {
	it("includes complete entry-gated warp and capture treatments in the bounded busy timeline", async () => {
		vi.useFakeTimers();
		try {
			const cases = [
				{ position: 23, dice: [6, 6], kind: "warp" as const, expected: 3148 },
				{ position: 2, dice: [6, 6], kind: "black-hole" as const, expected: 3098 },
			];
			for (const testCase of cases) {
				expect(specialTurnDuration(12, testCase.kind)).toBe(testCase.expected);
				expect(testCase.expected).toBeLessThanOrEqual(MAX_TURN_MS);
				const before = scenario(testCase.position);
				const result = rollDiceAndMove(before, roller(...testCase.dice));
				const run = observe(before, result);
				await vi.advanceTimersByTimeAsync(MAX_TURN_MS);
				const settled = observation(run.observations, "settled");
				expect(settled.at).toBe(testCase.expected);
				expect(settled.effect).toBe("none");
				expect(settled.motion).toBe("idle");
				expect(settled.position).toBe(testCase.kind === "warp" ? 21 : 14);
				run.director.destroy();
			}
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("special choreography ordering", () => {
	it("opens the warp at Alpha and shows the arrival pulse at Beta before idle", async () => {
		vi.useFakeTimers();
		try {
			const before = scenario(0);
			const result = rollDiceAndMove(before, roller(3, 4));
			const run = observe(before, result);
			await vi.advanceTimersByTimeAsync(MAX_TURN_MS);
			const warpStart = observation(run.observations, "effect:warp");
			const exit = run.observations.find(
				(entry) => entry.kind === "flight:none" && entry.at > warpStart.at,
			);
			const arrival = observation(run.observations, "motion:arrival");
			const settled = observation(run.observations, "settled");
			expect(warpStart.position).toBe(7);
			expect(warpStart.credits).toBe(1500);
			expect(exit?.position).toBe(21);
			expect(arrival.position).toBe(21);
			expect(arrival.flight).toBe("none");
			expect(arrival.effect).toBe("warp");
			expect(arrival.at).toBe(exit?.at);
			expect(settled.at).toBe(arrival.at + ARRIVAL_MS);
			expect(settled.motion).toBe("idle");
			run.director.destroy();
		} finally {
			vi.useRealTimers();
		}
	});

	it("opens capture only at the Black Hole and keeps arrival inside the capture beat", async () => {
		vi.useFakeTimers();
		try {
			const before = scenario(2);
			const result = rollDiceAndMove(before, roller(6, 6));
			const run = observe(before, result);
			await vi.advanceTimersByTimeAsync(MAX_TURN_MS);
			const captureStart = observation(run.observations, "effect:black-hole");
			const arrival = observation(run.observations, "motion:arrival");
			const settled = observation(run.observations, "settled");
			expect(captureStart.position).toBe(14);
			expect(arrival.position).toBe(14);
			expect(arrival.flight).toBe("none");
			expect(arrival.effect).toBe("black-hole");
			expect(arrival.at).toBe(captureStart.at + CAPTURE_MS - ARRIVAL_MS);
			expect(settled.at).toBe(captureStart.at + CAPTURE_MS);
			run.director.destroy();
		} finally {
			vi.useRealTimers();
		}
	});

	it("emits the Beta Earth pulse with the Earth position and credit update", async () => {
		vi.useFakeTimers();
		try {
			const before = scenario(19);
			const result = rollDiceAndMove(before, roller(1, 1));
			const run = observe(before, result);
			await vi.advanceTimersByTimeAsync(MAX_TURN_MS);
			const warpStart = observation(run.observations, "effect:warp");
			const pulses = run.observations.filter((entry) => entry.kind === "earth:true");
			expect(warpStart.position).toBe(21);
			expect(warpStart.credits).toBe(1500);
			expect(warpStart.earth).toBe(false);
			expect(pulses).toHaveLength(1);
			expect(pulses[0]?.position).toBe(0);
			expect(pulses[0]?.credits).toBe(1700);
			expect(pulses[0]?.at).toBeGreaterThan(warpStart.at);
			const pulseEnd = run.observations.find(
				(entry) => entry.kind === "earth:false" && entry.at > (pulses[0]?.at ?? 0),
			);
			expect(pulseEnd?.at).toBe((pulses[0]?.at ?? 0) + 650);
			const arrival = observation(run.observations, "motion:arrival");
			expect(arrival.position).toBe(7);
			expect(arrival.credits).toBe(1700);
			run.director.destroy();
		} finally {
			vi.useRealTimers();
		}
	});
});
