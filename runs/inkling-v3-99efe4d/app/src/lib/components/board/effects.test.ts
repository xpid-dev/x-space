import { describe, expect, test } from "vitest";
import type { MoveRecord } from "$lib/engine/types";
import { effectsForMove } from "./effects";

function makeMove(overrides: Partial<MoveRecord> = {}): MoveRecord {
	return {
		player: 0,
		from: 0,
		to: 5,
		path: [1, 2, 3, 4, 5],
		earthCredits: 0,
		roll: 5,
		dice: [2, 3],
		landedOn: 5,
		warped: false,
		trapped: false,
		...overrides,
	};
}

describe("effectsForMove", () => {
	test("a plain move triggers nothing", () => {
		expect(effectsForMove(makeMove(), 5)).toEqual([]);
	});

	test("a warp triggers the warp flash", () => {
		const move = makeMove({ warped: true, landedOn: 7, to: 21, path: [1, 2, 3, 4, 5, 6, 7, 21] });
		expect(effectsForMove(move, 21)).toEqual(["warp-flash"]);
	});

	test("a Wormhole Beta warp also pays Earth credits — both effects", () => {
		const move = makeMove({
			warped: true,
			landedOn: 21,
			to: 7,
			earthCredits: 200,
			path: [22, 23, 24, 25, 26, 27, 0, 7],
		});
		expect(effectsForMove(move, 7)).toEqual(["warp-flash", "earth-flyby"]);
	});

	test("earthCredits pays even on a non-warp move (Earth landing/passing)", () => {
		const move = makeMove({ landedOn: 0, to: 0, earthCredits: 200, path: [28 - 1, 0] });
		expect(effectsForMove(move, 0)).toEqual(["earth-flyby"]);
	});

	test("the vortex keys off the final position — trapped landing", () => {
		const move = makeMove({ landedOn: 14, to: 14, trapped: true, path: [10, 11, 12, 13, 14] });
		expect(effectsForMove(move, 14)).toEqual(["black-hole-vortex"]);
	});

	test("the vortex keys off the final position — card-driven Black Hole arrival", () => {
		// Card `moveTo: 14` — the engine post-move position is 14, even though the
		// move itself was not "warped" or "trapped".
		const move = makeMove({ landedOn: 6, to: 6, path: [1, 2, 3, 4, 5, 6] });
		expect(effectsForMove(move, 14)).toEqual(["black-hole-vortex"]);
	});

	test("an instant no-op trapped-stay move still fires the vortex", () => {
		// Trapped-stay: path is the start cell itself, roll > 0 — no animation.
		const move = makeMove({ from: 14, to: 14, trapped: true, path: [14], roll: 3, dice: [1, 2] });
		expect(effectsForMove(move, 14)).toEqual(["black-hole-vortex"]);
	});

	test("a warp onto the Black Hole keeps warp-flash + vortex", () => {
		// Engine forbids warp → 14 in current rules, but the selector stays total.
		const move = makeMove({ warped: true, landedOn: 7, to: 14, path: [1, 2, 3, 4, 5, 6, 7, 14] });
		expect(effectsForMove(move, 14)).toEqual(["warp-flash", "black-hole-vortex"]);
	});

	test("a move that pays Earth AND is trapped fires both, vortex included", () => {
		const move = makeMove({
			landedOn: 14,
			to: 14,
			trapped: true,
			earthCredits: 200,
			path: [10, 11, 12, 13, 0, 14],
		});
		expect(effectsForMove(move, 14)).toEqual(["black-hole-vortex", "earth-flyby"]);
	});
});
