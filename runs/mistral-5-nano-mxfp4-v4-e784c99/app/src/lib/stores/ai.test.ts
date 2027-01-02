import { describe, expect, it } from "vitest";
import { turnMotionScale } from "./ai";

describe("turn-scoped motion scaling", () => {
	it("keeps Human motion normal while compressing only AI motion", () => {
		expect(turnMotionScale("fast", true, false)).toBe(1);
		expect(turnMotionScale("normal", true, true)).toBe(1);
		expect(turnMotionScale("fast", true, true)).toBe(0.4);
		expect(turnMotionScale("fast", false, true)).toBe(0);
	});
});
