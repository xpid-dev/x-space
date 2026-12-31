import { describe, expect, it } from "vitest";
import { getTileLayout } from "./layout";

function expectEdgeAdjacentRing(layouts: ReturnType<typeof getTileLayout>[]): void {
	for (let index = 0; index < layouts.length; index += 1) {
		const current = layouts[index];
		const next = layouts[(index + 1) % layouts.length];
		if (!current || !next) throw new Error("Missing tile layout.");
		const distance = Math.abs(current.row - next.row) + Math.abs(current.column - next.column);
		expect(distance, `desktop ${index} → ${(index + 1) % layouts.length}`).toBe(1);
	}
}

describe("adaptive board geometry", () => {
	it("uses 28 unique desktop perimeter cells with edge-adjacent ring order", () => {
		const layouts = Array.from({ length: 28 }, (_, index) => getTileLayout(index));
		expect(new Set(layouts.map((layout) => `${layout.row}:${layout.column}`)).size).toBe(28);
		expect(layouts[0]).toMatchObject({ row: 8, column: 8 });
		expect(layouts[7]).toMatchObject({ row: 8, column: 1 });
		expect(layouts[14]).toMatchObject({ row: 1, column: 1 });
		expect(layouts[21]).toMatchObject({ row: 1, column: 8 });
		expectEdgeAdjacentRing(layouts);
	});

	it("preserves every mobile ring edge, including the 27 → 0 return", () => {
		const layouts = Array.from({ length: 28 }, (_, index) => getTileLayout(index));
		for (let index = 0; index < layouts.length; index += 1) {
			const current = layouts[index];
			const next = layouts[(index + 1) % layouts.length];
			if (!current || !next) throw new Error("Missing mobile tile layout.");
			const distance =
				Math.abs(current.mobileRow - next.mobileRow) +
				Math.abs(current.mobileColumn - next.mobileColumn);
			expect(distance, `mobile ${index} → ${(index + 1) % layouts.length}`).toBe(1);
		}
		expect(
			new Set(layouts.map((layout) => `${layout.mobileRow}:${layout.mobileColumn}`)).size,
		).toBe(28);
	});
});
