import { describe, expect, it } from "vitest";
import { ringGridPosition } from "./layout";

describe("rendered ring geometry", () => {
	it("uses one simple clockwise perimeter with the documented corners", () => {
		const positions = Array.from({ length: 28 }, (_, index) => ringGridPosition(index));
		expect(new Set(positions.map((point) => `${point.column}:${point.row}`)).size).toBe(28);
		const distance = (a: (typeof positions)[number], b: (typeof positions)[number]) =>
			Math.abs(a.column - b.column) + Math.abs(a.row - b.row);

		for (let index = 0; index < positions.length; index += 1) {
			const current = positions[index];
			const next = positions[(index + 1) % positions.length];
			if (!current || !next) throw new Error("Missing ring position.");
			expect(distance(current, next), `sector ${index} → ${(index + 1) % 28}`).toBe(1);
			for (let other = index + 1; other < positions.length; other += 1) {
				if (other === index + 1 || (index === 0 && other === 27)) continue;
				const candidate = positions[other];
				if (!candidate) throw new Error("Missing ring position.");
				expect(distance(current, candidate), `non-ring contact ${index}/${other}`).not.toBe(1);
			}
		}
		expect(ringGridPosition(0)).toEqual({ column: 8, row: 8 });
		expect(ringGridPosition(7)).toEqual({ column: 1, row: 8 });
		expect(ringGridPosition(14)).toEqual({ column: 1, row: 1 });
		expect(ringGridPosition(21)).toEqual({ column: 8, row: 1 });
	});
});
