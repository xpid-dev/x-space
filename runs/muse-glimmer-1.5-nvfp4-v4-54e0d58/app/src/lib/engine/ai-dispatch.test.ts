import { describe, expect, it } from "vitest";
import { applyAiAction } from "./ai-dispatch";
import { createGame } from "./game";

const deckRng = () => 0.999999;

function diceQueue(faces: number[]): { rng: () => number; calls: () => number } {
	let calls = 0;
	const rng = () => {
		const face = faces[calls] ?? 1;
		calls += 1;
		return (face - 0.5) / 6;
	};
	return { rng, calls: () => calls };
}

describe("applyAiAction guards", () => {
	it("returns null (no commit, dice untouched) for an action the pending state forbids", () => {
		const state = createGame(2, { rng: deckRng });
		const dice = diceQueue([3, 3]);
		expect(applyAiAction(state, { type: "buy" }, dice.rng, deckRng)).toBeNull();
		expect(applyAiAction(state, { type: "end-turn" }, dice.rng, deckRng)?.hasRolled).toBe(false);
		expect(dice.calls()).toBe(0);
	});

	it("rolls once, then refuses a second roll without consuming dice", () => {
		const state = createGame(2, { rng: deckRng });
		const dice = diceQueue([3, 3, 1, 1]);
		const rolled = applyAiAction(state, { type: "roll" }, dice.rng, deckRng);
		expect(rolled?.hasRolled).toBe(true);
		expect(dice.calls()).toBe(2);
		expect(applyAiAction(rolled ?? state, { type: "roll" }, dice.rng, deckRng)).toBeNull();
		expect(dice.calls()).toBe(2);
	});

	it("refuses end-turn while a decision is pending, accepts the matching decision", () => {
		const state = createGame(2, { rng: deckRng });
		const dice = diceQueue([3, 3]);
		const rolled = applyAiAction(state, { type: "roll" }, dice.rng, deckRng);
		// Roll 3+3 lands on space 6 (a property) → buy pending.
		expect(rolled?.pendingAction?.type).toBe("buy");
		if (!rolled) throw new Error("expected roll");
		expect(applyAiAction(rolled, { type: "end-turn" }, dice.rng, deckRng)).toBeNull();
		expect(
			applyAiAction(rolled, { type: "pass" }, dice.rng, deckRng)?.pendingAction,
		).not.toBeNull();
	});
});
