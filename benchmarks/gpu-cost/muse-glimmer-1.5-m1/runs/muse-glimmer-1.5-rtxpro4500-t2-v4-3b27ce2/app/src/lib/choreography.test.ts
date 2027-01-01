import { describe, expect, it } from "vitest";
import { faceOrientation, stepDelayFor, totalTurnMs } from "./choreography";

describe("faceOrientation", () => {
	it("maps every face to a distinct, canonical orientation", () => {
		const map = new Map([1, 2, 3, 4, 5, 6].map((v) => [v, faceOrientation(v)] as const));
		expect(new Set(map.values()).size).toBe(6);
		expect(faceOrientation(1)).toBe("");
		expect(faceOrientation(6)).toBe("rotateY(180deg)");
		expect(faceOrientation(2)).toBe("rotateY(-90deg)");
		expect(faceOrientation(5)).toBe("rotateY(90deg)");
		expect(faceOrientation(3)).toBe("rotateX(-90deg)");
		expect(faceOrientation(4)).toBe("rotateX(90deg)");
		expect(() => faceOrientation(0)).toThrow(RangeError);
		expect(() => faceOrientation(7)).toThrow(RangeError);
	});
});

describe("faceOrientation fronts the rolled face", () => {
	// Outward normals implied by DiceCube's faceTransform placements:
	// 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom. Applying the
	// orientation returned for a value must bring that face's normal to
	// (0, 0, 1) (toward the viewer) — guards against 3/4-style swaps
	// that a bare distinctness check cannot catch.
	const normals: Record<number, [number, number, number]> = {
		1: [0, 0, 1],
		6: [0, 0, -1],
		2: [1, 0, 0],
		5: [-1, 0, 0],
		3: [0, -1, 0],
		4: [0, 1, 0],
	};
	function applyRotation([x, y, z]: [number, number, number], transform: string) {
		for (const m of transform.matchAll(/(rotateX|rotateY|rotateZ)\((-?\d+)deg\)/g)) {
			const a = (Number(m[2]) * Math.PI) / 180;
			const [c, s] = [Math.cos(a), Math.sin(a)];
			if (m[1] === "rotateX") [y, z] = [y * c - z * s, y * s + z * c];
			else if (m[1] === "rotateY") [x, z] = [x * c + z * s, -x * s + z * c];
			else [x, y] = [x * c - y * s, x * s + y * c];
		}
		return [x, y, z];
	}
	it("brings every face's normal to the front", () => {
		for (const [value, normal] of Object.entries(normals)) {
			const front = applyRotation(normal, faceOrientation(Number(value)));
			expect(
				front.map((v) => {
					const r = Math.round(v * 100) / 100;
					return r === 0 ? 0 : r;
				}),
			).toEqual([0, 0, 1]);
		}
	});
});

describe("stepDelayFor", () => {
	it("keeps every turn within the 3.2s budget", () => {
		for (let steps = 1; steps <= 12; steps++) {
			expect(totalTurnMs(steps, false)).toBeLessThanOrEqual(3200);
			expect(totalTurnMs(steps, true)).toBeLessThanOrEqual(3200);
		}
	});
	it("is readable (160-190ms) for typical rolls and shrinks only when needed", () => {
		expect(stepDelayFor(7)).toBeGreaterThanOrEqual(160);
		expect(stepDelayFor(7)).toBeLessThanOrEqual(190);
		expect(stepDelayFor(0)).toBe(0);
		expect(stepDelayFor(12)).toBeLessThan(stepDelayFor(7));
	});
});
