import { describe, expect, it } from "vitest";
import type { LastMove } from "$lib/engine/types";
import {
	PER_TILE_MAX_MS,
	PER_TILE_MIN_MS,
	planChoreography,
	planTotalMs,
	TOTAL_BUDGET_MS,
} from "./choreography";

function moveFor(steps: number, variant: "plain" | "warp" | "capture"): LastMove {
	const d1 = Math.min(6, steps - 1);
	const d2 = steps - d1;
	return {
		playerId: "p1",
		dice: [d1, d2] as const,
		from: 0,
		to: variant === "warp" ? 21 : variant === "capture" ? 14 : steps % 28,
		passedEarth: false,
		warpedFrom: variant === "warp" ? 7 : null,
		trapped: variant === "capture",
		outcome: variant === "capture" ? "captured" : "moved",
	};
}

describe("planChoreography", () => {
	it("keeps per-tile flight in 160–220ms and the total ≤ 3.2s for every roll shape", () => {
		for (let steps = 2; steps <= 12; steps += 1) {
			for (const variant of ["plain", "warp", "capture"] as const) {
				const plan = planChoreography(moveFor(steps, variant), false);
				expect(plan.steps).toBe(steps);
				expect(plan.perTileMs).toBeGreaterThanOrEqual(PER_TILE_MIN_MS);
				expect(plan.perTileMs).toBeLessThanOrEqual(PER_TILE_MAX_MS);
				expect(planTotalMs(plan)).toBeLessThanOrEqual(TOTAL_BUDGET_MS);
			}
		}
	});

	it("holds 160ms/tile on a 12-step warp instead of dipping below the floor", () => {
		const plan = planChoreography(moveFor(12, "warp"), false);
		expect(plan.perTileMs).toBe(160);
		expect(planTotalMs(plan)).toBeLessThanOrEqual(3200);
	});

	it("collapses to instant under reduced motion", () => {
		expect(planChoreography(moveFor(12, "warp"), true)).toEqual({
			diceMs: 0,
			perTileMs: 0,
			warpMs: 0,
			captureMs: 0,
			arrivalMs: 0,
			steps: 0,
		});
	});

	it("plans no flight for a trapped stay", () => {
		const plan = planChoreography(
			{ ...moveFor(4, "plain"), outcome: "trapped-stay", to: 14 },
			false,
		);
		expect(plan.steps).toBe(0);
		expect(plan.perTileMs).toBe(0);
	});
});
