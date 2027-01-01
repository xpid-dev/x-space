/**
 * 3D dice-cube face orientation (view layer only).
 *
 * Each face is placed with FACE_TRANSFORM (its local +Z becomes the face
 * normal). To show a value, the whole cube is rotated by FACE_ROTATION,
 * which must bring that face's normal to the viewer (0, 0, 1). Opposite
 * faces sum to 7: 1/6, 2/5, 3/4.
 */
export const FACE_TRANSFORM: Record<number, string> = {
	1: "rotateX(0deg) rotateY(0deg)",
	2: "rotateX(90deg) rotateY(0deg)",
	3: "rotateX(0deg) rotateY(-90deg)",
	4: "rotateX(0deg) rotateY(90deg)",
	5: "rotateX(-90deg) rotateY(0deg)",
	6: "rotateX(0deg) rotateY(180deg)",
};

export const FACE_ROTATION: Record<number, string> = {
	1: "rotateX(0deg) rotateY(0deg)",
	2: "rotateX(-90deg) rotateY(0deg)",
	3: "rotateX(0deg) rotateY(90deg)",
	4: "rotateX(0deg) rotateY(-90deg)",
	5: "rotateX(90deg) rotateY(0deg)",
	6: "rotateX(0deg) rotateY(180deg)",
};

export const PIPS: Record<number, number[]> = {
	1: [4],
	2: [0, 8],
	3: [0, 4, 8],
	4: [0, 2, 6, 8],
	5: [0, 2, 4, 6, 8],
	6: [0, 2, 3, 5, 6, 8],
};

type Vec3 = [number, number, number];

function rotateX(v: Vec3, deg: number): Vec3 {
	const rad = (deg * Math.PI) / 180;
	const [x, y, z] = v;
	return [x, y * Math.cos(rad) - z * Math.sin(rad), y * Math.sin(rad) + z * Math.cos(rad)];
}

function rotateY(v: Vec3, deg: number): Vec3 {
	const rad = (deg * Math.PI) / 180;
	const [x, y, z] = v;
	return [x * Math.cos(rad) + z * Math.sin(rad), y, -x * Math.sin(rad) + z * Math.cos(rad)];
}

/** Applies a CSS transform list to a vector. CSS lists compose right-to-left. */
export function applyTransform(transform: string, v: Vec3): Vec3 {
	const fns = [...transform.matchAll(/(rotateX|rotateY)\((-?\d+(?:\.\d+)?)deg\)/g)].reverse();
	let out = v;
	for (const [, fn, deg] of fns) {
		out = fn === "rotateX" ? rotateX(out, Number(deg)) : rotateY(out, Number(deg));
	}
	return out;
}

/** Unit normal of `face` after placement, before any cube rotation. */
export function faceNormal(face: number): Vec3 {
	return applyTransform(FACE_TRANSFORM[face] ?? "", [0, 0, 1]);
}

/** Normal of `face` once the cube is rotated to display `value`. */
export function shownNormal(face: number, value: number): Vec3 {
	return applyTransform(FACE_ROTATION[value] ?? "", faceNormal(face));
}
