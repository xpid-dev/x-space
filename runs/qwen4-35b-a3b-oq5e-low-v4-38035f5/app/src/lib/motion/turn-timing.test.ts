/**
 * M5 turn-timing unit tests — the pure pacing math behind the Choreographer.
 * Encodes the two invariants that must hold in every graphics mode:
 *  1. worst-case single turn (12 steps + tumble + special beat) ≤ 3.2s ceiling;
 *  2. enhanced special beats stay inside the DESIGN-BRIEF §5 spec bands
 *     (Wormhole 750–950ms, Black Hole 700–900ms) — capped, never breached.
 */
import { describe, expect, it } from "vitest";
import type { TurnEvents } from "$lib/engine/types";
import {
	ARRIVAL_BEAT_MS,
	CAPTURE_ENHANCED_MS,
	DICE_TUMBLE_MS,
	DICE_TUMBLE_SPECIAL_MS,
	GRANT_BADGE_ENHANCED_MS,
	GRANT_BADGE_MS,
	HOP_MS_FLOOR_SPECIAL,
	HOP_MS_MAX,
	HOP_MS_MIN,
	planTurnTiming,
	SETTLE_HOLD_MS,
	SPECIAL_BEAT_MS,
	TURN_CEILING_MS,
	totalDurationMs,
	WARP_ENHANCED_MS,
	WARP_STREAK_ENHANCED_MS,
	WARP_STREAK_MS,
} from "./turn-timing";

function makeEvents(overrides: Partial<TurnEvents> = {}): TurnEvents {
	const path = overrides.path ?? [1, 2, 3];
	return {
		playerIndex: 0,
		roll: { dice: [1, 2], total: 3, doubles: false },
		path,
		landed: path[path.length - 1] ?? 0,
		passedEarth: false,
		warp: null,
		trapped: false,
		escaped: null,
		held: false,
		dispatch: [],
		...overrides,
	};
}

const steps = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1);

describe("planTurnTiming — turn ceiling", () => {
	it("keeps every mode/kind/path combination within the 3.2s ceiling", () => {
		for (const enhanced of [false, true]) {
			for (const pathLength of [0, 1, 6, 7, 12]) {
				const kinds: Partial<TurnEvents>[] = [
					{},
					{ warp: { from: 7, to: 21 } },
					{ trapped: true },
					{ passedEarth: true },
				];
				for (const kind of kinds) {
					const events = makeEvents({ path: steps(pathLength), ...kind });
					const timing = planTurnTiming(events, enhanced);
					expect(totalDurationMs(timing)).toBeLessThanOrEqual(TURN_CEILING_MS);
				}
			}
		}
	});

	it("hits the ceiling exactly on the worst case (enhanced 12-step warp)", () => {
		const events = makeEvents({ path: steps(12), warp: { from: 7, to: 21 } });
		const timing = planTurnTiming(events, true);
		expect(totalDurationMs(timing)).toBe(TURN_CEILING_MS);
	});
});

describe("planTurnTiming — enhanced special bands", () => {
	it("stretches the wormhole beat toward 900ms but never past the band or ceiling", () => {
		for (const pathLength of [1, 6, 12]) {
			const events = makeEvents({ path: steps(pathLength), warp: { from: 7, to: 21 } });
			const timing = planTurnTiming(events, true);
			expect(timing.specialMs).toBeGreaterThanOrEqual(750);
			expect(timing.specialMs).toBeLessThanOrEqual(950);
		}
		const short = planTurnTiming(makeEvents({ path: steps(2), warp: { from: 7, to: 21 } }), true);
		expect(short.specialMs).toBe(WARP_ENHANCED_MS);
	});

	it("keeps the black-hole capture beat inside 700–900ms when enhanced", () => {
		for (const pathLength of [1, 6, 12]) {
			const events = makeEvents({ path: steps(pathLength), trapped: true });
			const timing = planTurnTiming(events, true);
			expect(timing.specialMs).toBeGreaterThanOrEqual(700);
			expect(timing.specialMs).toBeLessThanOrEqual(900);
		}
		const short = planTurnTiming(makeEvents({ path: steps(2), trapped: true }), true);
		expect(short.specialMs).toBe(CAPTURE_ENHANCED_MS);
	});

	it("keeps classic special beats at the M1–M4 baseline", () => {
		const warp = planTurnTiming(makeEvents({ warp: { from: 7, to: 21 } }), false);
		const capture = planTurnTiming(makeEvents({ trapped: true }), false);
		expect(warp.specialMs).toBe(SPECIAL_BEAT_MS);
		expect(capture.specialMs).toBe(SPECIAL_BEAT_MS);
	});

	it("stretches the flyby badge and warp streak in enhanced mode, streak < beat", () => {
		const classic = planTurnTiming(makeEvents(), false);
		const enhanced = planTurnTiming(makeEvents(), true);
		expect(classic.grantBadgeMs).toBe(GRANT_BADGE_MS);
		expect(enhanced.grantBadgeMs).toBe(GRANT_BADGE_ENHANCED_MS);
		expect(classic.warpStreakMs).toBe(WARP_STREAK_MS);
		expect(enhanced.warpStreakMs).toBe(WARP_STREAK_ENHANCED_MS);
		const warpEnhanced = planTurnTiming(makeEvents({ warp: { from: 7, to: 21 } }), true);
		expect(warpEnhanced.warpStreakMs).toBeLessThan(warpEnhanced.specialMs);
	});
});

describe("planTurnTiming — normal-turn budgets", () => {
	it("normal turns keep the full 160–220ms/tile budget and fixed beats", () => {
		for (const enhanced of [false, true]) {
			for (const pathLength of [1, 7, 12]) {
				const timing = planTurnTiming(makeEvents({ path: steps(pathLength) }), enhanced);
				expect(timing.tumbleMs).toBe(DICE_TUMBLE_MS);
				expect(timing.holdMs).toBe(SETTLE_HOLD_MS);
				expect(timing.arrivalMs).toBe(ARRIVAL_BEAT_MS);
				expect(timing.specialMs).toBe(0);
				expect(timing.hopMs).toBeGreaterThanOrEqual(HOP_MS_MIN);
				expect(timing.hopMs).toBeLessThanOrEqual(HOP_MS_MAX);
			}
		}
	});

	it("special turns compress hops toward the 140ms floor and drop hold/arrival", () => {
		for (const enhanced of [false, true]) {
			const timing = planTurnTiming(makeEvents({ path: steps(12), trapped: true }), enhanced);
			expect(timing.tumbleMs).toBe(DICE_TUMBLE_SPECIAL_MS);
			expect(timing.holdMs).toBe(0);
			expect(timing.arrivalMs).toBe(0);
			expect(timing.hopMs).toBeGreaterThanOrEqual(HOP_MS_FLOOR_SPECIAL);
			expect(timing.hopMs).toBeLessThanOrEqual(HOP_MS_MAX);
		}
	});

	it("zero-step plans produce no hop time", () => {
		const timing = planTurnTiming(makeEvents({ path: [] }), true);
		expect(timing.steps).toBe(0);
		expect(timing.hopMs).toBe(0);
	});
});
