import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import { earthGrant, spaceReadout } from "./readout";

describe("board rule copy", () => {
	it("derives Earth, wormhole, and Black Hole readouts from space metadata", () => {
		const earth = BOARD[0];
		const alpha = BOARD[7];
		const blackHole = BOARD[14];
		expect(spaceReadout(earth)).toBe(`+${earth.grant} CR GRANT`);
		expect(earthGrant(earth)).toBe(earth.grant);
		expect(spaceReadout(alpha)).toBe(`WARP · ${alpha.warpDistance}`);
		expect(spaceReadout(blackHole)).toBe(`${blackHole.fuelCost} CR ESCAPE`);
	});
});
