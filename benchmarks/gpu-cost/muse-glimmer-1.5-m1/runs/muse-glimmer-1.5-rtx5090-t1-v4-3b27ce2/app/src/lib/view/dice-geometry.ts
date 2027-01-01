/**
 * Pure 3D cube geometry for the dice tray (no Svelte/DOM).
 *
 * `FACE_TRANSFORM` places each pip face on the cube; `ORIENTATION` is the
 * cube rotation that brings a rolled face to the front. The two tables must
 * agree: applying `ORIENTATION[face]` to the face's placed normal must yield
 * the front normal (0, 0, 1). Faces 2 and 5 sit on opposite poles, so their
 * orientations are easy to swap — `frontFaceFor` exists to pin that down.
 *
 * CSS coordinates: x right, y down, z toward the viewer. A transform list
 * `rotateX(a) rotateY(b)` composes as Rx(a) · Ry(b) (Ry applies first).
 */

export const FACE_TRANSFORM: Record<number, string> = {
	1: "rotateY(0deg) translateZ(var(--cube))",
	6: "rotateY(180deg) translateZ(var(--cube))",
	3: "rotateY(90deg) translateZ(var(--cube))",
	4: "rotateY(-90deg) translateZ(var(--cube))",
	2: "rotateX(90deg) translateZ(var(--cube))",
	5: "rotateX(-90deg) translateZ(var(--cube))",
};

/** Face -> cube orientation that brings that face to the front. */
export const ORIENTATION: Record<number, { rx: number; ry: number }> = {
	1: { rx: 0, ry: 0 },
	2: { rx: -90, ry: 0 },
	3: { rx: 0, ry: -90 },
	4: { rx: 0, ry: 90 },
	5: { rx: 90, ry: 0 },
	6: { rx: 0, ry: 180 },
};

/** Pip cells (3×3 grid, row-major) lit for each face. */
export const PIPS: Record<number, number[]> = {
	1: [4],
	2: [0, 8],
	3: [0, 4, 8],
	4: [0, 2, 6, 8],
	5: [0, 2, 4, 6, 8],
	6: [0, 2, 3, 5, 6, 8],
};

type Vec3 = [number, number, number];

/** Outward normal of each face after its `FACE_TRANSFORM` placement. */
const FACE_NORMAL: Record<number, Vec3> = {
	1: [0, 0, 1],
	6: [0, 0, -1],
	3: [1, 0, 0],
	4: [-1, 0, 0],
	2: [0, -1, 0],
	5: [0, 1, 0],
};

function rotateX([x, y, z]: Vec3, degrees: number): Vec3 {
	const r = (degrees * Math.PI) / 180;
	const c = Math.cos(r);
	const s = Math.sin(r);
	return [x, y * c - z * s, y * s + z * c];
}

function rotateY([x, y, z]: Vec3, degrees: number): Vec3 {
	const r = (degrees * Math.PI) / 180;
	const c = Math.cos(r);
	const s = Math.sin(r);
	return [x * c + z * s, y, -x * s + z * c];
}

function isFront(v: Vec3): boolean {
	return Math.abs(v[0]) < 1e-9 && Math.abs(v[1]) < 1e-9 && Math.abs(v[2] - 1) < 1e-9;
}

/**
 * Which pip face ends up front when the cube is settled with
 * `ORIENTATION[rolled]` (extra full spins do not change the result).
 */
export function frontFaceFor(rolled: number): number | null {
	const o = ORIENTATION[rolled];
	if (!o) return null;
	for (const [face, normal] of Object.entries(FACE_NORMAL)) {
		if (isFront(rotateX(rotateY(normal, o.ry), o.rx))) return Number(face);
	}
	return null;
}
