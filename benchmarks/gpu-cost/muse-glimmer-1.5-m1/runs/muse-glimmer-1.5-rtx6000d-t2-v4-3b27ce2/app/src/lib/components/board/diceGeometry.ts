/**
 * Single source of truth for the physical die cube.
 *
 * Each face is placed on the cube by one axis rotation plus translateZ.
 * The "show" rotation that brings a face to the front is the exact inverse
 * of its placement rotation — derived here, never hand-tabulated, so the
 * two tables cannot drift apart (a hand-written inverse once swapped
 * faces 3 and 4).
 */
export const FACE_ROTATION: Record<number, { axis: "X" | "Y"; angle: number }> = {
	1: { axis: "Y", angle: 0 },
	6: { axis: "Y", angle: 180 },
	2: { axis: "Y", angle: 90 },
	5: { axis: "Y", angle: -90 },
	3: { axis: "X", angle: 90 },
	4: { axis: "X", angle: -90 },
};

function rotate(axis: "X" | "Y", angle: number): string {
	return `rotate${axis}(${angle}deg)`;
}

/** Placement transform for a face on the cube (opposite faces sum to 7). */
export const FACE_TRANSFORM: Record<number, string> = Object.fromEntries(
	Object.entries(FACE_ROTATION).map(([face, { axis, angle }]) => [
		face,
		angle === 0 ? "translateZ(28px)" : `${rotate(axis, angle)} translateZ(28px)`,
	]),
);

/** Outer rotation that brings a face to the front (inverse of placement). */
export const SHOW: Record<number, string> = Object.fromEntries(
	Object.entries(FACE_ROTATION).map(([face, { axis, angle }]) => [
		face,
		angle === 0 ? "none" : rotate(axis, -angle),
	]),
);
