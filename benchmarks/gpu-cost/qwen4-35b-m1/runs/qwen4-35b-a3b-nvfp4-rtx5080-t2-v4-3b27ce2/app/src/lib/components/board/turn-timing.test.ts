import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	DICE_TUMBLE_COMPRESSED_MS,
	DICE_TUMBLE_MS,
	planTurnTiming,
	TILE_MS_BASE,
	TILE_MS_MIN,
	TURN_BUDGET_MS,
	type TurnKind,
	turnKindFor,
} from "./turn-timing";

const KINDS: TurnKind[] = ["move", "warp", "capture"];

describe("planTurnTiming", () => {
	it("keeps every worst-case turn inside the 3.2s ceiling (reachable 2d6 domain ≤ 12)", () => {
		for (const kind of KINDS) {
			for (let steps = 0; steps <= 12; steps += 1) {
				const timing = planTurnTiming(steps, kind);
				expect(timing.totalMs, `${kind} × ${steps} steps`).toBeLessThanOrEqual(TURN_BUDGET_MS);
			}
		}
	});

	it("stays legible for defensive steps beyond 2d6 range", () => {
		// Unreachable with 2d6 (≤ 12); the planner must keep hops inside the
		// readable band (pinning to the floor when the budget runs out) rather
		// than silently shrinking beats below their briefed bands.
		for (const kind of KINDS) {
			const timing = planTurnTiming(14, kind);
			expect(timing.tileMs).toBeGreaterThanOrEqual(TILE_MS_MIN);
			expect(timing.tileMs).toBeLessThanOrEqual(TILE_MS_BASE);
		}
		expect(planTurnTiming(14, "warp").tileMs).toBe(TILE_MS_MIN);
		expect(planTurnTiming(14, "capture").tileMs).toBe(TILE_MS_MIN);
	});

	it("keeps per-tile flight inside the 160–220ms band whenever hops animate", () => {
		for (const kind of KINDS) {
			for (let steps = 1; steps <= 12; steps += 1) {
				const { tileMs, steps: animated } = planTurnTiming(steps, kind);
				if (animated > 0) {
					expect(tileMs, `${kind} × ${steps}`).toBeGreaterThanOrEqual(TILE_MS_MIN);
					expect(tileMs, `${kind} × ${steps}`).toBeLessThanOrEqual(TILE_MS_BASE);
				}
			}
		}
	});

	it("keeps dice tumble inside the 650–850ms band", () => {
		for (const kind of KINDS) {
			const { diceMs } = planTurnTiming(6, kind);
			expect(diceMs).toBeGreaterThanOrEqual(DICE_TUMBLE_COMPRESSED_MS);
			expect(diceMs).toBeLessThanOrEqual(DICE_TUMBLE_MS);
			expect(diceMs).toBe(kind === "move" ? DICE_TUMBLE_MS : DICE_TUMBLE_COMPRESSED_MS);
		}
	});

	it("matches the brief example: a roll of 7 flies in ~1.2–1.5s", () => {
		const { tileMs, steps, totalMs } = planTurnTiming(7, "move");
		expect(steps).toBe(7);
		expect(tileMs).toBe(TILE_MS_BASE);
		const flight = steps * tileMs;
		expect(flight).toBeGreaterThanOrEqual(1200);
		expect(flight).toBeLessThanOrEqual(1500);
		expect(totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
	});

	it("compresses long flights but never below the readable floor", () => {
		const short = planTurnTiming(4, "move");
		const long = planTurnTiming(12, "move");
		expect(short.tileMs).toBe(TILE_MS_BASE);
		expect(long.tileMs).toBeLessThan(TILE_MS_BASE);
		expect(long.tileMs).toBeGreaterThanOrEqual(TILE_MS_MIN);
	});

	it("capture replaces the final hop with the spiral", () => {
		const plain = planTurnTiming(12, "move");
		const capture = planTurnTiming(12, "capture");
		expect(capture.steps).toBe(11);
		expect(capture.terminalMs).toBe(CAPTURE_MS);
		expect(plain.terminalMs).toBe(ARRIVAL_MS);
		expect(capture.totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
	});

	it("warp terminal excludes the overlapping portal-open", () => {
		const warp = planTurnTiming(12, "warp");
		expect(warp.terminalMs).toBeLessThan(CAPTURE_MS); // 800 − 200 overlap
		expect(warp.diceMs).toBe(DICE_TUMBLE_COMPRESSED_MS);
	});

	it("zero-step turns (trapped stay) are dice-only", () => {
		const timing = planTurnTiming(0, "move");
		expect(timing.tileMs).toBe(0);
		expect(timing.steps).toBe(0);
		expect(timing.totalMs).toBe(DICE_TUMBLE_MS + ARRIVAL_MS);
	});
});

describe("turnKindFor", () => {
	it("classifies warps, captures, and plain moves", () => {
		expect(turnKindFor({ warped: true, trapped: false, path: [1, 2] })).toBe("warp");
		expect(turnKindFor({ warped: false, trapped: true, path: [1, 2, 14] })).toBe("capture");
		// Trapped but stayed (empty path) is a dice-only beat, not a spiral.
		expect(turnKindFor({ warped: false, trapped: true, path: [] })).toBe("move");
		expect(turnKindFor({ warped: false, trapped: false, path: [1] })).toBe("move");
	});
});
