import { describe, expect, it } from "vitest";
import { FACE_ROTATION, FACE_TRANSFORM, SHOW } from "./diceGeometry";

function parseRotation(transform: string): { axis: string; angle: number } | null {
	const match = /rotate([XY])\((-?\d+)deg\)/.exec(transform);
	if (!match || match[1] === undefined || match[2] === undefined) return null;
	return { axis: match[1], angle: Number(match[2]) };
}

describe("dice cube geometry", () => {
	it("brings every face to the front: SHOW is the exact inverse of placement", () => {
		for (const face of [1, 2, 3, 4, 5, 6]) {
			const faceTransform = FACE_TRANSFORM[face];
			const showTransform = SHOW[face];
			if (faceTransform === undefined || showTransform === undefined)
				throw new Error(`missing face ${face}`);
			const placement = parseRotation(faceTransform);
			const show = parseRotation(showTransform);
			if (placement === null) {
				// Front face (1): no placement rotation, no show rotation.
				expect(showTransform).toBe("none");
				continue;
			}
			expect(show).not.toBeNull();
			expect(show?.axis).toBe(placement.axis);
			expect(show?.angle).toBe(-placement.angle);
		}
	});

	it("places faces 3 and 4 on opposite X faces with correctly inverted shows", () => {
		expect(FACE_TRANSFORM[3]).toBe("rotateX(90deg) translateZ(28px)");
		expect(FACE_TRANSFORM[4]).toBe("rotateX(-90deg) translateZ(28px)");
		expect(SHOW[3]).toBe("rotateX(-90deg)");
		expect(SHOW[4]).toBe("rotateX(90deg)");
	});

	it("puts opposite faces summing to 7 on opposite sides of the cube", () => {
		for (const [face, { axis, angle }] of Object.entries(FACE_ROTATION)) {
			const opposite = FACE_ROTATION[7 - Number(face)];
			if (opposite === undefined) throw new Error(`missing opposite for ${face}`);
			expect(opposite.axis).toBe(axis);
			expect(Math.abs(angle - opposite.angle)).toBe(180);
		}
	});
});
