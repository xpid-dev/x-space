import { describe, expect, it } from "vitest";
import {
	FACE_PLACEMENT,
	faceTransformCss,
	PIPS,
	settleRotation,
	settleTransformCss,
} from "./dice-faces.js";

type Vec = [number, number, number];

function rotateX([x, y, z]: Vec, degrees: number): Vec {
	const r = (degrees * Math.PI) / 180;
	return [x, y * Math.cos(r) - z * Math.sin(r), y * Math.sin(r) + z * Math.cos(r)];
}

function rotateY([x, y, z]: Vec, degrees: number): Vec {
	const r = (degrees * Math.PI) / 180;
	return [x * Math.cos(r) + z * Math.sin(r), y, -x * Math.sin(r) + z * Math.cos(r)];
}

function applyRotation(v: Vec, rotation: { axis: "x" | "y"; angle: number }): Vec {
	return rotation.axis === "x" ? rotateX(v, rotation.angle) : rotateY(v, rotation.angle);
}

describe("dice face geometry", () => {
	it("settles every face to the front (+z), never the back", () => {
		// Face normal starts at +z; placement puts it on its cube slot, then the
		// cube's settle rotation must bring it back to +z. A sign error (e.g.
		// faces 2 and 5 swapped) leaves the normal at +/-x or +/-y.
		for (let face = 1; face <= 6; face++) {
			const placement = FACE_PLACEMENT[face];
			expect(placement, `face ${face} placement`).toBeDefined();
			if (!placement) continue;
			const normal = applyRotation(applyRotation([0, 0, 1], placement), settleRotation(face));
			for (let i = 0; i < 3; i++) {
				const component = normal[i];
				const expected = i === 2 ? 1 : 0;
				expect(
					Math.abs((component ?? Number.NaN) - expected),
					`face ${face} normal[${i}]`,
				).toBeLessThan(1e-9);
			}
		}
	});

	it("emits inverse settle rotations for the top/bottom faces", () => {
		expect(settleTransformCss(2)).toBe("rotateX(-90deg)");
		expect(settleTransformCss(5)).toBe("rotateX(90deg)");
		expect(settleTransformCss(3)).toBe("rotateY(-90deg)");
		expect(settleTransformCss(4)).toBe("rotateY(90deg)");
		expect(faceTransformCss(2)).toBe("rotateX(90deg) translateZ(26px)");
		expect(faceTransformCss(5)).toBe("rotateX(-90deg) translateZ(26px)");
	});

	it("renders exactly `face` unique pips on the 3x3 grid", () => {
		for (let face = 1; face <= 6; face++) {
			const pips = PIPS[face];
			expect(pips, `face ${face} pips`).toBeDefined();
			if (!pips) continue;
			expect(pips).toHaveLength(face);
			expect(new Set(pips.map(([c, r]) => `${c},${r}`)).size).toBe(face);
			for (const [c, r] of pips) {
				expect(c).toBeGreaterThanOrEqual(0);
				expect(c).toBeLessThanOrEqual(2);
				expect(r).toBeGreaterThanOrEqual(0);
				expect(r).toBeLessThanOrEqual(2);
			}
		}
	});
});
