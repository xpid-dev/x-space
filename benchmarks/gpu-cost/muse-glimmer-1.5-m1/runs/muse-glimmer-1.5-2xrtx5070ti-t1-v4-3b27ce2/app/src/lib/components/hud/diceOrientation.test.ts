import { describe, expect, it } from "vitest";
import { FACE_TRANSFORM, faceNormal, PIPS, shownNormal } from "./diceOrientation";

const EPS = 1e-9;
const FRONT: [number, number, number] = [0, 0, 1];

function expectVec(actual: [number, number, number], expected: [number, number, number]) {
	const [ax, ay, az]: [number, number, number] = actual;
	const [ex, ey, ez]: [number, number, number] = expected;
	expect(ax).toBeCloseTo(ex, 9);
	expect(ay).toBeCloseTo(ey, 9);
	expect(az).toBeCloseTo(ez, 9);
}

describe("DiceCube face orientation", () => {
	it("brings the rolled face to the front for every value 1-6", () => {
		for (const value of [1, 2, 3, 4, 5, 6]) {
			expectVec(shownNormal(value, value), FRONT);
		}
	});

	it("never shows a different face when displaying a value", () => {
		for (const value of [1, 2, 3, 4, 5, 6]) {
			for (const face of [1, 2, 3, 4, 5, 6]) {
				if (face !== value) {
					const n = shownNormal(face, value);
					expect(n[2]).toBeLessThan(1 - EPS);
				}
			}
		}
	});

	it("places opposite faces back-to-back and summing to 7", () => {
		const pairs: [number, number][] = [
			[1, 6],
			[2, 5],
			[3, 4],
		];
		for (const [a, b] of pairs) {
			expect(a + b).toBe(7);
			const na = faceNormal(a);
			const nb = faceNormal(b);
			expectVec(nb, [-na[0], -na[1], -na[2]]);
		}
	});

	it("defines every face transform and pip layout", () => {
		for (const face of [1, 2, 3, 4, 5, 6]) {
			expect(FACE_TRANSFORM[face]).toBeTruthy();
			expect(PIPS[face]).toHaveLength(face);
		}
	});
});
