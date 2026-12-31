import { describe, expect, it } from "vitest";
import { dieFaceTransform, dieTransform } from "./dice";

type Vector = [number, number, number];
type Axis = "X" | "Y" | "Z";

function clean(vector: Vector): Vector {
	return [
		vector[0] === 0 ? 0 : vector[0],
		vector[1] === 0 ? 0 : vector[1],
		vector[2] === 0 ? 0 : vector[2],
	];
}

function rotate(vector: Vector, axis: Axis, degrees: number): Vector {
	const radians = (degrees * Math.PI) / 180;
	const cosine = Math.round(Math.cos(radians));
	const sine = Math.round(Math.sin(radians));
	const [x, y, z] = vector;
	if (axis === "X") return clean([x, cosine * y - sine * z, sine * y + cosine * z]);
	if (axis === "Y") return clean([cosine * x + sine * z, y, -sine * x + cosine * z]);
	return clean([cosine * x - sine * y, sine * x + cosine * y, z]);
}

/** Compose the actual CSS rotations and return the settled face's screen axes. */
function settledAxes(outer: string, face: string): { x: Vector; y: Vector; z: Vector } {
	const operations = [...`${outer} ${face}`.matchAll(/rotate([XYZ])\((-?\d+(?:\.\d+)?)deg\)/g)];
	let x: Vector = [1, 0, 0];
	let y: Vector = [0, 1, 0];
	let z: Vector = [0, 0, 1];
	for (let index = operations.length - 1; index >= 0; index -= 1) {
		const operation = operations[index];
		const axis = operation?.[1];
		const angle = operation?.[2];
		if (axis === undefined || angle === undefined) continue;
		if (axis !== "X" && axis !== "Y" && axis !== "Z") continue;
		const degrees = Number(angle);
		x = rotate(x, axis, degrees);
		y = rotate(y, axis, degrees);
		z = rotate(z, axis, degrees);
	}
	return { x, y, z };
}

describe("dice face orientation", () => {
	it("settles every numbered face with upright screen axes", () => {
		for (let value = 1; value <= 6; value += 1) {
			const axes = settledAxes(dieTransform(value), dieFaceTransform(value));
			expect(axes.x, `value ${value} x-axis`).toEqual([1, 0, 0]);
			expect(axes.y, `value ${value} y-axis`).toEqual([0, 1, 0]);
			expect(axes.z, `value ${value} normal`).toEqual([0, 0, 1]);
		}
	});
});
