import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { mulberry32 } from "$lib/engine/rng";
import type { Movement } from "$lib/engine/types";
import { flightDuration, flightMarkers, flightTrack, flybyGrant, trackDistance } from "./flight";
import {
	BLIND_DISPLAY,
	type DisplayEvidence,
	detectQualityTier,
	FLIGHT_LEG_MS,
	FLIGHT_MAX_MS,
	isLowPower,
	isSmoothDisplay,
	LIFT_OFF_MS,
	resolveQualityTier,
	visualProfile,
} from "./policy";

/** What a platform would have to report for this tier to be handed to it. */
function evidence(overrides: Partial<DisplayEvidence>): DisplayEvidence {
	return { ...BLIND_DISPLAY, ...overrides };
}

const HEALTHY_MACHINE = { canvas2d: true, hardware: true, webgl: "webgl2" as const };

describe("the Graphics Mode policy", () => {
	it("refuses to paint a canvas on a platform that cannot hand one out", () => {
		// No `2d` context, and nothing else worth complaining about.
		expect(detectQualityTier(evidence({}))).toBe("restrained");
		expect(detectQualityTier(evidence({ cores: 72, memoryGb: 0, canvas2d: false }))).toBe(
			"restrained",
		);
	});

	it("treats reduced motion as a request for less animation, not slower animation", () => {
		const quiet = evidence({
			...HEALTHY_MACHINE,
			cores: 16,
			memoryGb: 32,
			frameRate: 120,
			reducedMotion: true,
		});

		expect(isSmoothDisplay(quiet)).toBe(true);
		expect(detectQualityTier(quiet)).toBe("restrained");
	});

	it("reads a weak machine out of the hints it does report", () => {
		const thin = evidence({ ...HEALTHY_MACHINE, cores: 2, memoryGb: 2, frameRate: 60 });

		expect(isLowPower(thin)).toBe(true);
		expect(detectQualityTier(thin)).toBe("standard");

		// 45 Hz is not a panel that wants 60 repaints a second, cores or no cores.
		const slowPanel = evidence({ ...HEALTHY_MACHINE, cores: 8, memoryGb: 8, frameRate: 45 });

		expect(isLowPower(slowPanel)).toBe(false);
		expect(isSmoothDisplay(slowPanel)).toBe(false);
		expect(detectQualityTier(slowPanel)).toBe("standard");

		expect(
			detectQualityTier(evidence({ ...HEALTHY_MACHINE, cores: 8, memoryGb: 8, frameRate: 60 })),
		).toBe("cinematic");
	});

	it("honours a remembered choice, and re-resolves a fresh one", () => {
		const slowPanel = evidence({ ...HEALTHY_MACHINE, cores: 8, memoryGb: 8, frameRate: 45 });

		// A remembered `restrained` is a choice, so it survives even a machine that
		// could draw more, and a 45 Hz desktop that gets the effects back still gets
		// `standard` rather than the 60 Hz budget it never had.
		expect(resolveQualityTier("restrained", slowPanel)).toBe("restrained");
		expect(resolveQualityTier("cinematic", slowPanel)).toBe("standard");
		expect(
			resolveQualityTier(
				"cinematic",
				evidence({ ...HEALTHY_MACHINE, cores: 8, memoryGb: 8, frameRate: 60 }),
			),
		).toBe("cinematic");
	});

	it("spends nothing on a quiet platform, and the whole budget on a strong one", () => {
		const quiet = evidence({
			...HEALTHY_MACHINE,
			cores: 16,
			memoryGb: 32,
			frameRate: 120,
			reducedMotion: true,
		});
		const strong = evidence({ ...HEALTHY_MACHINE, cores: 16, memoryGb: 32, frameRate: 120 });

		// `Classic HUD` is a *mode*, and the mode always wins: no canvas at all.
		expect(visualProfile("classic", "cinematic", strong)).toMatchObject({
			layers: 0,
			paint: 0,
			effects: false,
			flightMs: 0,
		});

		expect(visualProfile("enhanced", "restrained", quiet)).toMatchObject({
			layers: 1,
			depth: 1,
			paint: 0.1,
			effects: false,
			flightMs: 0,
		});

		expect(visualProfile("enhanced", "cinematic", strong)).toMatchObject({
			layers: 1,
			depth: 3,
			effects: true,
			flightMs: FLIGHT_MAX_MS,
			legMs: FLIGHT_LEG_MS,
			liftOffMs: LIFT_OFF_MS,
		});
	});
});

describe("a resolved roll, replayed as motion", () => {
	const STRONG = evidence({ ...HEALTHY_MACHINE, cores: 16, memoryGb: 32, frameRate: 120 });
	const QUIET_DISPLAY = evidence({
		...HEALTHY_MACHINE,
		cores: 16,
		memoryGb: 32,
		frameRate: 120,
		reducedMotion: true,
	});

	const LOUD = visualProfile("enhanced", "cinematic", STRONG);
	const QUIET = visualProfile("enhanced", "restrained", QUIET_DISPLAY);
	const SILENT = visualProfile("classic", "cinematic", STRONG);

	function move(overrides: Partial<Movement>): Movement {
		return {
			start: 0,
			position: 0,
			backwards: false,
			stride: 0,
			warpFrom: null,
			warpTo: null,
			wrapped: false,
			grant: 0,
			hop: [],
			...overrides,
		};
	}

	it("flies a 14-space warp and an 8-space walk, and never runs long", () => {
		const warp = move({ start: 21, position: 7, warpFrom: 21, warpTo: 7, hop: [21, 7] });
		const walk = move({ start: 3, position: 11, stride: 8, hop: [3, 4, 5, 6, 7, 8, 9, 10, 11] });

		// A warp is measured as the 14 spaces it skipped, and painted as one burn; a
		// walk is measured as the eight spaces it was actually walked over.
		expect(flightTrack(walk)).toHaveLength(9);
		expect(flightTrack(move({ hop: [21, 7] }))).toEqual([21, 7]);
		expect(trackDistance(flightTrack(warp))).toBe(14);
		expect(LOUD.flightMs).toBe(820);

		expect(flightDuration(flightTrack(warp), LOUD)).toBeLessThanOrEqual(FLIGHT_MAX_MS);
		expect(flightDuration(flightTrack(walk), LOUD)).toBeLessThanOrEqual(FLIGHT_MAX_MS);
		expect(flightDuration(flightTrack(walk), LOUD)).toBeGreaterThan(0);
	});

	it("gives a quiet platform no motion at all, rather than the same motion at half pace", () => {
		const warp = move({ start: 21, position: 7, warpFrom: 21, warpTo: 7, hop: [21, 7] });

		expect(QUIET.effects).toBe(false);
		expect(QUIET.flightMs).toBe(0);
		expect(flightDuration(flightTrack(warp), QUIET)).toBe(0);
		expect(flightDuration(flightTrack(warp), SILENT)).toBe(0);
	});

	it("pays a fly-by bonus in one badge, whoever earned it", () => {
		const state = createGame(2, { rng: mulberry32(20260221) });
		const paid = {
			...state,
			players: state.players.map((ship, seat) =>
				seat === 0 ? { ...ship, path: move({ grant: 200 }) } : ship,
			),
		};

		expect(flybyGrant(state)).toBe(0);
		expect(flybyGrant(paid)).toBe(200);

		// The badge is painted from one fact per frame, and the marker is *at* a
		// position the moment the game says it is, with no timer left to cancel.
		expect(flightMarkers(paid, 0, QUIET)).toEqual([]);
	});
});
