import { describe, expect, it } from "vitest";
import { EARTH_GRANT } from "$lib/engine/movement";
import type { GamePhase, MoveResult, Player } from "$lib/engine/types";
import { planEffects } from "./effectPlan";
import { buildMoveTiming, type MoveTiming } from "./tokenMotion";

function move(overrides: Partial<MoveResult> = {}): MoveResult {
	return {
		playerId: 0,
		from: 0,
		to: 7,
		steps: [1, 2, 3, 4, 5, 6, 7],
		earthGrants: 0,
		trappedByBlackHole: false,
		...overrides,
	};
}

function trappedPlayer(inBlackHole = true, bankrupt = false) {
	return { inBlackHole, bankrupt } as Pick<Player, "inBlackHole" | "bankrupt">;
}

function timingFor(next: MoveResult, enhanced = true): MoveTiming {
	return buildMoveTiming(next, enhanced);
}

describe("enhanced effect planner", () => {
	it("emits nothing for classic mode or reduced motion but advances the watermark", () => {
		const warp = move({ warp: { from: 7, to: 21 }, to: 21 });
		const classic = planEffects({
			move: warp,
			players: [trappedPlayer(true)],
			phase: "black-hole-choice",
			mode: "classic",
			reducedMotion: false,
			timing: timingFor(warp),
			moveId: 4,
			watermark: 0,
		});
		expect(classic).toEqual({ cues: [], vortex: false, nextWatermark: 4 });

		const reduced = planEffects({
			move: warp,
			players: [trappedPlayer(true)],
			phase: "black-hole-choice",
			mode: "enhanced",
			reducedMotion: true,
			timing: timingFor(warp),
			moveId: 4,
			watermark: 0,
		});
		expect(reduced).toEqual({ cues: [], vortex: false, nextWatermark: 4 });
	});

	it("plans Wormhole Warp, Black Hole Pull, and Earth Flyby with canonical timing/label", () => {
		const warp = move({ warp: { from: 7, to: 21 }, to: 21 });
		const warpPlan = planEffects({
			move: warp,
			players: [],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(warp),
			moveId: 1,
			watermark: 0,
		});
		expect(warpPlan.cues).toHaveLength(1);
		expect(warpPlan.cues[0]).toMatchObject({
			kind: "wormhole-warp",
			space: 7,
			delayMs: Math.round(timingFor(warp).warpMs ?? 0),
		});
		expect(warpPlan.nextWatermark).toBe(1);

		const trap = move({
			from: 12,
			to: 14,
			steps: [13, 14],
			trappedByBlackHole: true,
		});
		const trapPlan = planEffects({
			move: trap,
			players: [trappedPlayer(true)],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(trap),
			moveId: 2,
			watermark: 1,
		});
		expect(trapPlan.cues).toHaveLength(1);
		expect(trapPlan.cues[0]).toMatchObject({
			kind: "black-hole-pull",
			space: 14,
			delayMs: timingFor(trap).arrivalMs,
		});
		expect(trapPlan.vortex).toBe(true);

		const earth = move({ from: 26, to: 2, steps: [27, 0, 1, 2], earthGrants: 1 });
		const earthPlan = planEffects({
			move: earth,
			players: [],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(earth),
			moveId: 3,
			watermark: 2,
		});
		expect(earthPlan.cues).toHaveLength(1);
		expect(earthPlan.cues[0]).toMatchObject({
			kind: "earth-flyby",
			space: 0,
			label: `+${EARTH_GRANT} CR`,
			delayMs: timingFor(earth).earthMs,
		});
	});

	it("shows the persistent vortex for a trapped hold even with lastMove null", () => {
		const plan = planEffects({
			move: null,
			players: [trappedPlayer(true)],
			phase: "black-hole-choice",
			mode: "enhanced",
			reducedMotion: false,
			timing: buildMoveTiming(move(), true),
			moveId: 0,
			watermark: 0,
		});
		expect(plan.vortex).toBe(true);
		expect(plan.cues).toEqual([]);

		const staying = planEffects({
			move: null,
			players: [trappedPlayer(true)],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: buildMoveTiming(move(), true),
			moveId: 0,
			watermark: 0,
		});
		expect(staying.vortex).toBe(true);

		const bank = planEffects({
			move: null,
			players: [trappedPlayer(true, true)],
			phase: "awaiting-roll" as GamePhase,
			mode: "enhanced",
			reducedMotion: false,
			timing: buildMoveTiming(move(), true),
			moveId: 0,
			watermark: 0,
		});
		expect(bank.vortex).toBe(false);
	});

	it("never replays a restored or Classic→Enhanced prior move", () => {
		const warp = move({ warp: { from: 7, to: 21 }, to: 21 });
		const restored = planEffects({
			move: warp,
			players: [],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(warp),
			moveId: 0,
			watermark: 0,
		});
		expect(restored.cues).toEqual([]);

		const classicMove = planEffects({
			move: warp,
			players: [],
			phase: "awaiting-end-turn",
			mode: "classic",
			reducedMotion: false,
			timing: timingFor(warp),
			moveId: 5,
			watermark: 0,
		});
		expect(classicMove.nextWatermark).toBe(5);
		const toggled = planEffects({
			move: warp,
			players: [],
			phase: "awaiting-end-turn",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(warp),
			moveId: 5,
			watermark: classicMove.nextWatermark,
		});
		expect(toggled.cues).toEqual([]);
	});

	it("emits no cues for ordinary moves or missing move results", () => {
		const plain = move({ from: 0, to: 5, steps: [1, 2, 3, 4, 5] });
		const plan = planEffects({
			move: plain,
			players: [trappedPlayer(false)],
			phase: "buy-decision",
			mode: "enhanced",
			reducedMotion: false,
			timing: timingFor(plain),
			moveId: 2,
			watermark: 1,
		});
		expect(plan.cues).toEqual([]);
		expect(plan.vortex).toBe(false);
	});
});
