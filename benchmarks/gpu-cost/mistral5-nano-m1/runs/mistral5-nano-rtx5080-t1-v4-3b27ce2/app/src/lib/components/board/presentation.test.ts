import { describe, expect, it } from "vitest";
import { getSpace, getWarpDestination } from "$lib/engine/board";
import { BLACK_HOLE_FUEL_COST, EARTH_GRANT } from "$lib/engine/types";
import { formatCredits, formatIndex } from "$lib/format";
import { getEarthGrantLabel, getSpaceReadout } from "./presentation";

describe("board rule presentation", () => {
	it("derives corner readouts from canonical board and rule values", () => {
		expect(getSpaceReadout(getSpace(0))).toBe(`+${formatCredits(EARTH_GRANT)} GRANT`);
		expect(getSpaceReadout(getSpace(7))).toBe(`WARP → ${formatIndex(getWarpDestination(7))}`);
		expect(getSpaceReadout(getSpace(21))).toBe(`WARP → ${formatIndex(getWarpDestination(21))}`);
		expect(getSpaceReadout(getSpace(14))).toBe(`${formatCredits(BLACK_HOLE_FUEL_COST)} ESCAPE`);
		expect(getEarthGrantLabel()).toBe(`+${formatCredits(EARTH_GRANT)}`);
	});
});
