import { describe, expect, it } from "vitest";
import { diceView } from "./dice";

const roll = { first: 1, second: 2 } as const;

describe("dice readout lock-in", () => {
	it("keeps final values out of tumble and settle output", () => {
		for (const phase of ["tumble", "settle"] as const) {
			const view = diceView(roll, phase);
			expect(view.revealed).toBe(false);
			expect(view.total).toBe("—");
			expect(view.label).not.toContain("1 and 2");
			expect(view.announcement).not.toContain("Total 3");
		}
		expect(diceView(roll, "tumble").displayRoll).toEqual({ first: 1, second: 1 });
	});

	it("reveals the rolled faces and total only after the settle beat", () => {
		const view = diceView(roll, "idle");
		expect(view.revealed).toBe(true);
		expect(view.total).toBe("3");
		expect(view.label).toBe("Dice tray: 1 and 2");
		expect(view.announcement).toBe("Dice 1 and 2. Total 3.");
	});
});
