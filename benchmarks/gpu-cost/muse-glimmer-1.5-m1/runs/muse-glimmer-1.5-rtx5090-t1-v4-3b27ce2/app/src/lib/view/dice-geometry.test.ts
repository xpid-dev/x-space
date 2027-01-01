import { describe, expect, it } from "vitest";
import { frontFaceFor } from "./dice-geometry";

// Regression: ORIENTATION for faces 2 and 5 was swapped, so a settled die
// showed the opposite pole's pips (roll 2 -> 5 pips, roll 5 -> 2 pips).
describe("dice geometry", () => {
	it("settles every rolled face front, showing its own pips", () => {
		for (let face = 1; face <= 6; face++) {
			expect(frontFaceFor(face)).toBe(face);
		}
	});
});
