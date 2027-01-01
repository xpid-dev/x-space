/**
 * Geometry for the physical CSS 3D cube die.
 *
 * Each face is placed on the cube by a single-axis rotation followed by
 * `translateZ(26px)`, so its outward normal starts at +Z and is rotated
 * onto the cube's side. To display a face to the viewer, the whole cube
 * must be rotated by the *inverse* of that placement rotation, bringing
 * the face's normal back to +Z. Swapping two inverses (e.g. 2 and 5)
 * shows the opposite face while the pip count / total still reads the
 * rolled value, so the two maps live here as one testable source of truth.
 */

export type FaceRotation = [rotateX: number, rotateY: number];

/** Rotation used to place each face on the cube (before translateZ). */
export const FACE_PLACEMENT: Record<number, FaceRotation> = {
	1: [90, 0],
	2: [0, 90],
	3: [0, 0],
	4: [-90, 0],
	5: [0, -90],
	6: [0, 180],
};

/** Cube rotation that brings each placed face to the front (+Z). */
export const FACE_ROTATION: Record<number, FaceRotation> = {
	1: [-90, 0],
	2: [0, -90],
	3: [0, 0],
	4: [90, 0],
	5: [0, 90],
	6: [0, 180],
};

export function facePlacementTransform(face: number): string {
	const [rx, ry] = FACE_PLACEMENT[face] ?? [0, 0];
	return `rotateX(${rx}deg) rotateY(${ry}deg) translateZ(26px)`;
}
