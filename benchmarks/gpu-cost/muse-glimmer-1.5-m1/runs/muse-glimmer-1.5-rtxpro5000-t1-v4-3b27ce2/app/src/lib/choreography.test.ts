import { describe, expect, it } from "vitest";
import { MAX_TURN_MS, planChoreography } from "./choreography";

describe("planChoreography", () => {
	it("stays within the 3.2s ceiling for the worst case (12 steps + warp + trap)", () => {
		const plan = planChoreography({
			steps: 12,
			hasWarp: true,
			hasTrap: true,
			reducedMotion: false,
		});
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});

	it("keeps a readable per-tile delay for ordinary rolls", () => {
		const plan = planChoreography({
			steps: 7,
			hasWarp: false,
			hasTrap: false,
			reducedMotion: false,
		});
		expect(plan.perTileMs).toBeGreaterThanOrEqual(160);
		expect(plan.perTileMs).toBeLessThanOrEqual(220);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});

	it("scales per-tile delay down instead of breaching the ceiling on long warps", () => {
		const plan = planChoreography({
			steps: 12,
			hasWarp: true,
			hasTrap: false,
			reducedMotion: false,
		});
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
		expect(plan.perTileMs).toBeGreaterThanOrEqual(90);
	});

	it("collapses to zero under reduced motion", () => {
		const plan = planChoreography({ steps: 12, hasWarp: true, hasTrap: true, reducedMotion: true });
		expect(plan).toEqual({
			diceMs: 0,
			settleMs: 0,
			perTileMs: 0,
			arrivalMs: 0,
			warpMs: 0,
			trapMs: 0,
			totalMs: 0,
		});
	});
});

describe("parseDiceQueue", () => {
	it("parses, skips malformed entries and falls back safely", async () => {
		const { parseDiceQueue } = await import("./diceQueue");
		expect(parseDiceQueue("3,4;2,6")).toEqual([
			[3, 4],
			[2, 6],
		]);
		expect(parseDiceQueue("0,7;bad;1,2")).toEqual([[1, 2]]);
		expect(parseDiceQueue(null)).toEqual([]);
		expect(parseDiceQueue("")).toEqual([]);
	});
});
