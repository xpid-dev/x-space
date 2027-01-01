import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import type { Space } from "$lib/engine/types";
import { tileReadout } from "./geometry";

function spaceAt(index: number): Space {
	const space = BOARD[index];
	if (space === undefined) throw new Error(`no space at index ${index}`);
	return space;
}

describe("tile readouts (QA-1)", () => {
	it("every space has a non-empty readout", () => {
		for (const space of BOARD) {
			expect(tileReadout(space).length).toBeGreaterThan(0);
		}
	});

	it("readouts keep prices and special-space descriptors", () => {
		expect(tileReadout(spaceAt(1))).toBe("60 CR");
		expect(tileReadout(spaceAt(27))).toBe("400 CR");
		expect(tileReadout(spaceAt(0))).toBe("+200 CR GRANT");
		expect(tileReadout(spaceAt(7))).toBe("WARP 14 SPACES");
		expect(tileReadout(spaceAt(21))).toBe("WARP 14 SPACES");
		expect(tileReadout(spaceAt(14))).toBe("EVENT HORIZON");
		expect(tileReadout(spaceAt(4))).toBe("EVENT DECK");
		expect(tileReadout(spaceAt(11))).toBe("SIGNAL DECK");
	});
});
