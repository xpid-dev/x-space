import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame } from "$lib/engine/game";
import type { DiceRoll, MoveResult, SpaceIndex } from "$lib/engine/types";
import {
	CAPTURE_MS,
	type ChoreographyHooks,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	type DicePhase,
	HOP_MS,
	type HopKind,
	MAX_TURN_MS,
	planTurn,
	TurnChoreographer,
	WARP_MS,
} from "./choreography";
import type { SpecialEffect } from "./layout";

interface Records {
	hops: { duration: number; kind: HopKind; waypoints: SpaceIndex[] }[];
	effects: { kind: SpecialEffect; position: SpaceIndex; at: number }[];
	positions: { mode: "move" | "anchor" | "reveal"; position: SpaceIndex; at: number }[];
	finishes: { playerId: number; position: SpaceIndex; at: number }[];
	dice: { phase: DicePhase; at: number }[];
	cancellations: number;
}

function records(): Records {
	return { hops: [], effects: [], positions: [], finishes: [], dice: [], cancellations: 0 };
}

function hooksFor(record: Records, overrides: Partial<ChoreographyHooks> = {}): ChoreographyHooks {
	return {
		reducedMotion: () => false,
		dice: (roll: DiceRoll, phase: DicePhase) => {
			void roll;
			record.dice.push({ phase, at: Date.now() });
		},
		captureToken: () => null,
		moveToken: (_playerId, position) => {
			record.positions.push({ mode: "move", position, at: Date.now() });
			return Promise.resolve();
		},
		anchorToken: (_playerId, position) => {
			record.positions.push({ mode: "anchor", position, at: Date.now() });
			return Promise.resolve();
		},
		revealToken: (_playerId, position) => {
			record.positions.push({ mode: "reveal", position, at: Date.now() });
			return Promise.resolve();
		},
		hopToken: (_playerId, _from, duration, kind, waypoints = []) => {
			record.hops.push({ duration, kind, waypoints: [...waypoints] });
		},
		effect: (kind, position) => {
			record.effects.push({ kind, position, at: Date.now() });
		},
		cancelMotion: () => {
			record.cancellations += 1;
		},
		finish: (playerId, position) => {
			record.finishes.push({ playerId, position, at: Date.now() });
		},
		...overrides,
	};
}

function result(overrides: Partial<MoveResult> = {}): MoveResult {
	const base: MoveResult = {
		state: createGame(2),
		dice: { first: 1, second: 2 },
		path: [1, 2, 3],
		warp: null,
		landing: 3,
		finalPosition: 3,
		captured: false,
		escaped: false,
		fuelPaid: false,
		events: [],
	};
	return { ...base, ...overrides };
}

const warp = {
	from: 7,
	to: 21,
	path: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
} as const;
const longWarpPath = [24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7] as const;
const longCapturePath = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

function fakeTime(): void {
	vi.useFakeTimers();
	vi.setSystemTime(0);
}

afterEach(() => {
	vi.useRealTimers();
});

describe("turn choreography", () => {
	it("chooses the least compressed plan that fits the turn ceiling", () => {
		expect(planTurn(result({ path: [6, 7], warp, landing: 7, finalPosition: 21 }))).toEqual({
			mode: "sequential",
			foldedHops: 0,
		});
		expect(planTurn(result({ path: longWarpPath, warp, landing: 7, finalPosition: 21 }))).toEqual({
			mode: "composite",
			foldedHops: 2,
		});
		expect(
			planTurn(result({ path: longCapturePath, landing: 14, finalPosition: 14, captured: true })),
		).toEqual({ mode: "composite", foldedHops: 3 });
	});

	it("emits a landing pulse after ordinary tile hops", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(result(), 0);

		await vi.advanceTimersByTimeAsync(MAX_TURN_MS);
		await playing;

		expect(record.hops).toEqual([
			{ duration: HOP_MS, kind: "hop", waypoints: [] },
			{ duration: HOP_MS, kind: "hop", waypoints: [] },
			{ duration: HOP_MS, kind: "hop", waypoints: [] },
		]);
		expect(record.effects).toContainEqual({ kind: "arrival", position: 3, at: 1310 });
		expect(record.finishes).toEqual([{ playerId: 0, position: 3, at: 1490 }]);
	});

	it("keeps a short warp sequential and reveals the exit only after the full warp", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(
			result({ path: [6, 7], warp, landing: 7, finalPosition: 21 }),
			0,
		);

		await vi.advanceTimersByTimeAsync(2080);
		await playing;

		expect(record.hops.map((hop) => [hop.kind, hop.duration, hop.waypoints])).toEqual([
			["hop", HOP_MS, []],
			["hop", HOP_MS, []],
			["warp", WARP_MS, []],
		]);
		expect(record.effects).toEqual([
			{ kind: "warp", position: 7, at: 1150 },
			{ kind: "warp", position: 21, at: 1900 },
			{ kind: "arrival", position: 21, at: 1900 },
		]);
		expect(record.positions.filter((position) => position.mode === "reveal")).toEqual([
			{ mode: "reveal", position: 6, at: 990 },
			{ mode: "reveal", position: 7, at: 1150 },
			{ mode: "reveal", position: 21, at: 1900 },
		]);
		expect(record.finishes).toEqual([{ playerId: 0, position: 21, at: 2080 }]);
	});

	it("gives a short capture its full spiral and arrival beat", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(
			result({ path: [13, 14], landing: 14, finalPosition: 14, captured: true }),
			0,
		);

		await vi.advanceTimersByTimeAsync(2130);
		await playing;

		expect(record.hops.at(-1)).toEqual({ duration: CAPTURE_MS, kind: "capture", waypoints: [] });
		expect(record.effects).toEqual([
			{ kind: "capture", position: 14, at: 1150 },
			{ kind: "arrival", position: 14, at: 1950 },
		]);
		expect(record.finishes).toEqual([{ playerId: 0, position: 14, at: 2130 }]);
	});

	it("does not truncate a long warp and finishes inside the hard ceiling", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(
			result({ path: longWarpPath, warp, landing: 7, finalPosition: 21 }),
			0,
		);

		await vi.advanceTimersByTimeAsync(2999);
		expect(record.finishes).toHaveLength(0);
		expect(record.cancellations).toBe(1);
		await vi.advanceTimersByTimeAsync(1);
		await playing;

		expect(record.hops.at(-1)).toEqual({ duration: WARP_MS, kind: "warp", waypoints: [6, 7] });
		expect(record.effects).toEqual([
			{ kind: "warp", position: 7, at: 2410 },
			{ kind: "warp", position: 21, at: 2820 },
			{ kind: "arrival", position: 21, at: 2820 },
		]);
		expect(record.finishes).toEqual([{ playerId: 0, position: 21, at: 3000 }]);
		expect(record.cancellations).toBe(1);
	});

	it("does not truncate a long capture and retains its arrival beat", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(
			result({ path: longCapturePath, landing: 14, finalPosition: 14, captured: true }),
			0,
		);

		await vi.advanceTimersByTimeAsync(2889);
		expect(record.finishes).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1);
		await playing;

		expect(record.hops.at(-1)).toEqual({
			duration: CAPTURE_MS,
			kind: "capture",
			waypoints: [12, 13, 14],
		});
		expect(record.effects).toEqual([
			{ kind: "capture", position: 14, at: 2250 },
			{ kind: "arrival", position: 14, at: 2710 },
		]);
		expect(record.finishes).toEqual([{ playerId: 0, position: 14, at: 2890 }]);
		expect(record.cancellations).toBe(1);
	});

	it("overlaps only the dice settle when a full special sequence still fits", async () => {
		fakeTime();
		const record = records();
		const path = [26, 27, 0, 1, 2, 3, 4, 5, 6, 7] as const;
		const choreographer = new TurnChoreographer(hooksFor(record));
		const playing = choreographer.play(result({ path, warp, landing: 7, finalPosition: 21 }), 0);

		await vi.advanceTimersByTimeAsync(3180);
		await playing;

		expect(planTurn(result({ path, warp, landing: 7, finalPosition: 21 })).mode).toBe("overlap");
		expect(record.hops.at(-1)).toEqual({ duration: WARP_MS, kind: "warp", waypoints: [] });
		expect(record.dice).toContainEqual({ phase: "idle", at: DICE_TUMBLE_MS + DICE_SETTLE_MS });
		expect(record.finishes).toEqual([{ playerId: 0, position: 21, at: 3180 }]);
	});

	it("cancels and fast-forwards when an awaited anchor exceeds the hard deadline", async () => {
		fakeTime();
		const record = records();
		const anchorResolvers: (() => void)[] = [];
		const choreographer = new TurnChoreographer(
			hooksFor(record, {
				anchorToken: () =>
					new Promise<void>((resolve) => {
						anchorResolvers.push(resolve);
					}),
			}),
		);
		const playing = choreographer.play(result(), 0);

		await vi.advanceTimersByTimeAsync(MAX_TURN_MS);

		expect(record.cancellations).toBe(2);
		expect(record.finishes).toEqual([{ playerId: 0, position: 3, at: MAX_TURN_MS }]);
		anchorResolvers.forEach((resolve) => {
			resolve();
		});
		await playing;
		expect(record.finishes).toHaveLength(1);
	});

	it("collapses reduced motion to one immediate settled update", async () => {
		fakeTime();
		const record = records();
		const choreographer = new TurnChoreographer(hooksFor(record, { reducedMotion: () => true }));
		const playing = choreographer.play(
			result({ path: [13, 14], landing: 14, finalPosition: 14, captured: true }),
			0,
		);
		await playing;

		expect(record.hops).toHaveLength(0);
		expect(record.effects).toHaveLength(0);
		expect(record.positions).toEqual([{ mode: "move", position: 14, at: 0 }]);
		expect(record.finishes).toEqual([{ playerId: 0, position: 14, at: 0 }]);
	});
});
