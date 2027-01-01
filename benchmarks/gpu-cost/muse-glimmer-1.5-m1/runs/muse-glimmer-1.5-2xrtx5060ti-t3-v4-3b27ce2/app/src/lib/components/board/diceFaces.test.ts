import { describe, expect, it } from "vitest";
import { FACE_STYLE, FACE_TRANSFORMS, PIPS } from "./diceFaces.js";

type Vec = [number, number, number];

function rotateX(v: Vec, deg: number): Vec {
	const r = (deg * Math.PI) / 180;
	return [v[0], v[1] * Math.cos(r) - v[2] * Math.sin(r), v[1] * Math.sin(r) + v[2] * Math.cos(r)];
}
function rotateY(v: Vec, deg: number): Vec {
	const r = (deg * Math.PI) / 180;
	return [v[0] * Math.cos(r) + v[2] * Math.sin(r), v[1], -v[0] * Math.sin(r) + v[2] * Math.cos(r)];
}

/** Apply a CSS transform list to a vector (rightmost function acts first). */
function apply(transform: string, v: Vec): Vec {
	const fns = [...transform.matchAll(/(rotate[XY])\((-?\d+(?:\.\d+)?)deg\)/g)];
	for (let i = fns.length - 1; i >= 0; i--) {
		const fn = fns[i];
		if (!fn) continue;
		v = fn[1] === "rotateX" ? rotateX(v, Number(fn[2])) : rotateY(v, Number(fn[2]));
	}
	return v;
}

describe("dice face orientation", () => {
	it("brings every settled face to the front (+Z) normal", () => {
		for (let face = 1; face <= 6; face++) {
			// Local face normal: (0,0,1) rotated by the face's own placement.
			const style = FACE_STYLE[face];
			const transform = FACE_TRANSFORMS[face];
			if (!style || !transform) throw new Error(`Missing face definition for ${face}`);
			const localNormal = apply(style, [0, 0, 1]);
			const settled = apply(transform, localNormal);
			expect(settled, `face ${face}`).toEqual([
				expect.closeTo(0, 5),
				expect.closeTo(0, 5),
				expect.closeTo(1, 5),
			]);
		}
	});

	it("defines all six faces with unique pip patterns", () => {
		expect(Object.keys(FACE_TRANSFORMS).sort()).toEqual(["1", "2", "3", "4", "5", "6"]);
		expect(Object.keys(FACE_STYLE).sort()).toEqual(["1", "2", "3", "4", "5", "6"]);
		const patterns = new Set(Object.values(PIPS).map((p) => p.join(",")));
		expect(patterns.size).toBe(6);
		for (let face = 1; face <= 6; face++) {
			const pips = PIPS[face];
			if (!pips) throw new Error(`Missing pips for face ${face}`);
			expect(pips).toHaveLength(face);
		}
	});
});
