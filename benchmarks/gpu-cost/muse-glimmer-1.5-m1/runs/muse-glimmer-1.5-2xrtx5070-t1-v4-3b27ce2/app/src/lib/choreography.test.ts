import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	DICE_TUMBLE_MS,
	MAX_PATH_ENTRIES,
	STEP_MS,
	WARP_BEAT_MS,
	worstCaseRollMs,
	worstCaseTrappedMs,
} from "./choreography";
import { createGame, rollDiceAndMove } from "./engine/game";

describe("choreography budget (DESIGN-BRIEF §5, <= 3.2s)", () => {
	it("keeps the worst-case 12-dice warp roll within the ceiling", () => {
		expect(worstCaseRollMs()).toBeLessThanOrEqual(3200);
		expect(worstCaseTrappedMs()).toBeLessThanOrEqual(3200);
	});

	it("keeps each beat inside its design range", () => {
		expect(DICE_TUMBLE_MS).toBeGreaterThanOrEqual(650);
		expect(DICE_TUMBLE_MS).toBeLessThanOrEqual(850);
		expect(STEP_MS).toBeGreaterThanOrEqual(160);
		expect(STEP_MS).toBeLessThanOrEqual(220);
		expect(WARP_BEAT_MS).toBeGreaterThanOrEqual(160);
		expect(ARRIVAL_MS).toBeGreaterThanOrEqual(180);
		expect(ARRIVAL_MS).toBeLessThanOrEqual(250);
	});

	it("matches the engine's longest path: 12 steps plus one warp destination", () => {
		// Player at 9 rolling 6+6 steps 10..21 (12 steps) then warps 21 -> 7.
		const state = createGame(2);
		const started = {
			...state,
			players: state.players.map((p) => (p.id === 0 ? { ...p, position: 9 } : p)),
		};
		const next = rollDiceAndMove(started, () => [6, 6]);
		expect(next.lastMove?.path).toHaveLength(MAX_PATH_ENTRIES);
		expect(next.lastMove?.warpedFrom).toBe(21);
	});
});
