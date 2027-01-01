import { describe, expect, it } from "vitest";
import { FACE_PLACEMENT, FACE_ROTATION } from "./dieFaces";

type Vec3 = [number, number, number];

function rotateX([x, y, z]: Vec3, deg: number): Vec3 {
	const r = (deg * Math.PI) / 180;
	return [x, y * Math.cos(r) - z * Math.sin(r), y * Math.sin(r) + z * Math.cos(r)];
}

function rotateY([x, y, z]: Vec3, deg: number): Vec3 {
	const r = (deg * Math.PI) / 180;
	return [x * Math.cos(r) + z * Math.sin(r), y, -x * Math.sin(r) + z * Math.cos(r)];
}

/** Apply a CSS `rotateX(a) rotateY(b)` transform to a vector. */
function applyRotation([rx, ry]: readonly [number, number], v: Vec3): Vec3 {
	return rotateX(rotateY(v, ry), rx);
}

describe("die face geometry", () => {
	it("covers every face 1–6 exactly once in both maps", () => {
		expect(
			Object.keys(FACE_PLACEMENT)
				.map(Number)
				.sort((a, b) => a - b),
		).toEqual([1, 2, 3, 4, 5, 6]);
		expect(
			Object.keys(FACE_ROTATION)
				.map(Number)
				.sort((a, b) => a - b),
		).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it.each([1, 2, 3, 4, 5, 6])(
		"brings face %i to the front (+Z) after placement + display rotation",
		(face) => {
			// Face local normal is +Z; placement rotates it onto a cube side,
			// then the display rotation must return it to +Z.
			const placement = FACE_PLACEMENT[face];
			const display = FACE_ROTATION[face];
			if (!placement || !display) throw new Error(`missing die geometry for face ${face}`);
			const normal = applyRotation(display, applyRotation(placement, [0, 0, 1]));
			expect(normal[0]).toBeCloseTo(0);
			expect(normal[1]).toBeCloseTo(0);
			expect(normal[2]).toBeCloseTo(1);
		},
	);

	it("gives faces 2 and 5 distinct, opposite display rotations", () => {
		// Regression: 2 and 5 were swapped, so a rolled 2 showed the 5-pip
		// face and vice versa.
		expect(FACE_ROTATION[2]).toEqual([0, -90]);
		expect(FACE_ROTATION[5]).toEqual([0, 90]);
		expect(FACE_ROTATION[2]).not.toEqual(FACE_ROTATION[5]);
	});
});
