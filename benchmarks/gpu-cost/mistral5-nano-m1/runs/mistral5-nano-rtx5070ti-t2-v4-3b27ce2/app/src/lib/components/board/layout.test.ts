import { describe, expect, it } from "vitest";
import { BOARD_LAYOUT, flightOffset, isFlightPhase, isFlightPresentationPhase } from "./layout";

describe("board view geometry", () => {
	it("keeps the canonical ring continuous and gives adjacent flight offsets", () => {
		expect(BOARD_LAYOUT).toHaveLength(28);
		for (let index = 0; index < BOARD_LAYOUT.length; index += 1) {
			const current = BOARD_LAYOUT[index];
			const next = BOARD_LAYOUT[(index + 1) % BOARD_LAYOUT.length];
			expect(current).toBeDefined();
			expect(next).toBeDefined();
			if (!current || !next) continue;
			const [, column, row] = current;
			const [, nextColumn, nextRow] = next;
			expect(Math.abs(column - nextColumn) + Math.abs(row - nextRow)).toBe(1);
			const offset = flightOffset(index);
			const nextOffset = flightOffset((index + 1) % BOARD_LAYOUT.length);
			expect(Math.abs(offset.x - nextOffset.x) + Math.abs(offset.y - nextOffset.y)).toBe(100);
		}
		expect(isFlightPresentationPhase("tumble")).toBe(true);
		expect(isFlightPresentationPhase("dice-settle")).toBe(true);
		expect(isFlightPhase("tumble")).toBe(false);
		expect(isFlightPhase("flight")).toBe(true);
		expect(isFlightPhase("settled")).toBe(false);
	});
});
