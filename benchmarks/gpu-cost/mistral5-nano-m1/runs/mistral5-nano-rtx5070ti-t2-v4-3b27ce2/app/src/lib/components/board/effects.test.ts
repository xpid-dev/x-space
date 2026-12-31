import { describe, expect, it } from "vitest";
import { boardEffectFor, shouldRestInOrbit } from "./effects";

describe("board effect persistence", () => {
	it("keeps Earth telemetry alive outside flight and derives orbital rest from capture state", () => {
		expect(boardEffectFor(0, null, null, { id: 1 })).toBe("earth");
		expect(boardEffectFor(1, null, null, { id: 1 })).toBeNull();
		expect(shouldRestInOrbit({ inBlackHole: true })).toBe(true);
		expect(shouldRestInOrbit({ inBlackHole: false })).toBe(false);
	});
});
