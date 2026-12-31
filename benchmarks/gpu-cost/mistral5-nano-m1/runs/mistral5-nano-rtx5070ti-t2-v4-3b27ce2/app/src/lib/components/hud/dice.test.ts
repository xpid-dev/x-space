import { describe, expect, it } from "vitest";
import type { DiceRoll } from "$lib/engine/types";
import { diceAnimationFor, dieOrientation, rollTotalVisible } from "./dice";

describe("dice presentation", () => {
	it("gives every rolled face a distinct resting orientation and locks the total after tumble", () => {
		const orientations = ([1, 2, 3, 4, 5, 6] as const).map((die) => dieOrientation(die));
		expect(
			new Set(orientations.map((orientation) => `${orientation.x}/${orientation.y}`)).size,
		).toBe(6);
		expect(dieOrientation(3)).toEqual({ x: "0deg", y: "180deg" });
		expect(dieOrientation(4)).toEqual({ x: "0deg", y: "90deg" });
		const roll: DiceRoll = { first: 3, second: 4, total: 7, doubles: false };
		expect(rollTotalVisible("tumble", roll)).toBe(false);
		expect(rollTotalVisible("dice-settle", roll)).toBe(true);
		expect(rollTotalVisible("settled", null)).toBe(false);
	});

	it("locks dice only during dice-settle, never again after arrival or in reduced motion", () => {
		expect(diceAnimationFor("tumble")).toBe("tumble");
		expect(diceAnimationFor("dice-settle")).toBe("lock");
		expect(diceAnimationFor("flight")).toBeNull();
		expect(diceAnimationFor("arrival")).toBeNull();
		expect(diceAnimationFor("settled")).toBeNull();
		expect(diceAnimationFor("tumble", true)).toBeNull();
		expect(diceAnimationFor("dice-settle", true)).toBeNull();
	});
});
