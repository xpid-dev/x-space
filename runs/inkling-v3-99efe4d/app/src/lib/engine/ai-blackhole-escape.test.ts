/**
 * Black Hole escape (Milestone 6) — trapped-player AI decision tests.
 *
 * Every branch of the trapped-player decision tree is covered with crafted
 * states, plus the rev-9 regression: an unaffordable trapped seat with no
 * Escape Thrusters must end the turn rather than roll forever.
 */

import { describe, expect, test } from "vitest";
import { decideAiAction, settleAiTurn } from "./ai";
import { AI_AGGRO, AI_CONS, anchored, craftedState, withPlayer } from "./ai-test-helpers";
import type { GameState } from "./types";

describe("black hole escape", () => {
	function trapped(credits: number, patch: Partial<GameState["players"][number]> = {}) {
		const state = craftedState([credits, 500], {}, 14);
		return withPlayer(state, { position: 14, inBlackHole: true, blackHoleTurns: 1, ...patch });
	}

	test("thrusters always beat other options", () => {
		const state = trapped(2000, { escapeThrusters: 1 });
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "thrusters" });
	});

	test("conservative pays fuel while trapped; aggressive keeps rolling", () => {
		const state = trapped(500, { blackHoleTurns: 1 });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "payFuel" });
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "roll" });
	});

	test("conservative rolls when it cannot afford fuel", () => {
		const state = trapped(10, { blackHoleTurns: 1 });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "roll" });
	});

	test("the 3rd trapped turn always rolls (engine auto-pay path)", () => {
		const state = trapped(500, { blackHoleTurns: 2 });
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "roll" });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "roll" });
	});

	test("unaffordable 3rd+ trapped turn ends the turn (never rolls forever)", () => {
		// rev-9: every decideAiAction call used to return "roll" for these states,
		// so the uncapped view-layer controller could spin indefinitely — the
		// engine never auto-frees an unaffordable player. The human bails out via
		// End turn; the AI mirrors the bail-out.
		for (const blackHoleTurns of [2, 5]) {
			const state = trapped(10, { blackHoleTurns, escapeThrusters: 0 });
			expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "endTurn" });
			expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "endTurn" });
		}
	});

	test("unaffordable 1st/2nd trapped turn still rolls for doubles escape", () => {
		// Earlier trapped turns retain the doubles-escape path (the engine escapes
		// via doubles while trapped); the roll is bounded by the 3rd-turn bail-out.
		const state = trapped(10, { blackHoleTurns: 1, escapeThrusters: 0 });
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "roll" });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "roll" });
	});

	test("affordable 3rd trapped turn still rolls (engine auto-pay path)", () => {
		// Guard against an overzealous endTurn: the afford-fuel path must remain.
		const state = trapped(150, { blackHoleTurns: 2, escapeThrusters: 0 });
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "roll" });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "roll" });
	});
});

/* ── rev-9: settleAiTurn termination ── */

describe("settleAiTurn — black hole termination", () => {
	// Deterministic stub: a non-doubles trapped roll stays trapped, counter grows.
	const stillTrapped = (s: GameState): GameState => ({
		...s,
		players: s.players.map((p, i) =>
			i === 0 ? { ...p, inBlackHole: true, blackHoleTurns: p.blackHoleTurns + 1 } : p,
		),
	});

	test("unaffordable trapped seats terminate cleanly (no guard trip)", () => {
		// [blackHoleTurns, seat] — a 3rd+ trap and a 1st-turn trap both terminate.
		for (const [blackHoleTurns, seat] of [
			[2, AI_AGGRO],
			[1, AI_CONS],
		] as const) {
			const base = craftedState([10, 500], {}, 14);
			const trapped = withPlayer(base, {
				position: 14,
				inBlackHole: true,
				blackHoleTurns,
				escapeThrusters: 0,
			});
			const result = settleAiTurn(trapped, seat, stillTrapped);
			// The turn must terminate cleanly — never the diagnostic guard.
			expect(result.guardTripped).toBe(false);
			// The end-turn bail-out advances the turn past the AI seat.
			expect(result.state.currentPlayerIndex).toBe(1);
			expect(result.state.winnerIndex).toBeNull();
		}
	});
});
