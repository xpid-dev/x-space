/**
 * Pure 3D cube-face geometry for the dice tray.
 *
 * Each face is placed on the cube by rotating the face plane around one axis
 * and pushing it out by half the cube size. To bring a settled face to the
 * viewer (+z), the cube must be rotated by the *inverse* of that placement
 * rotation — e.g. face 2 is placed with rotateX(90deg), so settling it needs
 * rotateX(-90deg). Swapping those two signs puts the face on the back.
 */
export interface FaceRotation {
	axis: "x" | "y";
	angle: number;
}

/** Rotation that moves the face plane from the front (+z) to its cube slot. */
export const FACE_PLACEMENT: Record<number, FaceRotation> = {
	1: { axis: "x", angle: 0 },
	2: { axis: "x", angle: 90 },
	3: { axis: "y", angle: 90 },
	4: { axis: "y", angle: -90 },
	5: { axis: "x", angle: -90 },
	6: { axis: "y", angle: 180 },
};

/** Cube rotation that brings the given face to the front (+z). Inverse of placement. */
export function settleRotation(face: number): FaceRotation {
	const placement = FACE_PLACEMENT[face];
	if (!placement) throw new RangeError(`Unknown die face: ${face}`);
	// -180deg is the same orientation as 180deg; keep the canonical form.
	return { axis: placement.axis, angle: placement.angle === 180 ? 180 : -placement.angle };
}

const fn = (axis: "x" | "y") => (axis === "x" ? "rotateX" : "rotateY");

export function faceTransformCss(face: number): string {
	const { axis, angle } = FACE_PLACEMENT[face] ?? { axis: "x" as const, angle: 0 };
	return angle === 0 ? "translateZ(26px)" : `${fn(axis)}(${angle}deg) translateZ(26px)`;
}

export function settleTransformCss(face: number): string {
	const { axis, angle } = settleRotation(face);
	return angle === 0 ? "rotateX(0deg) rotateY(0deg)" : `${fn(axis)}(${angle}deg)`;
}

/** Pip positions on a 3x3 grid (column, row), 0-indexed. */
export const PIPS: Record<number, [number, number][]> = {
	1: [[2, 2]],
	2: [
		[0, 0],
		[2, 2],
	],
	3: [
		[0, 0],
		[1, 1],
		[2, 2],
	],
	4: [
		[0, 0],
		[0, 2],
		[2, 0],
		[2, 2],
	],
	5: [
		[0, 0],
		[0, 2],
		[1, 1],
		[2, 0],
		[2, 2],
	],
	6: [
		[0, 0],
		[0, 1],
		[0, 2],
		[2, 0],
		[2, 1],
		[2, 2],
	],
};
