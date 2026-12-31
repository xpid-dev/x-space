/** Cube-space rotation that brings the numbered face toward the viewer. */
export function dieTransform(value: number): string {
	switch (value) {
		case 2:
			return "rotateY(-90deg)";
		case 3:
			return "rotateY(180deg)";
		case 4:
			return "rotateY(90deg)";
		case 5:
			return "rotateX(-90deg)";
		case 6:
			return "rotateX(90deg)";
		default:
			return "rotateX(0) rotateY(0)";
	}
}

/** The physical face transforms are shared with the orientation regression test. */
export function dieFaceTransform(face: number): string {
	switch (face) {
		case 1:
			return "rotateY(0) translateZ(21px)";
		case 2:
			return "rotateY(90deg) translateZ(21px)";
		case 3:
			return "rotateY(180deg) translateZ(21px)";
		case 4:
			return "rotateY(-90deg) translateZ(21px)";
		case 5:
			return "rotateX(90deg) translateZ(21px)";
		case 6:
			return "rotateX(-90deg) translateZ(21px)";
		default:
			return "rotateY(0) translateZ(21px)";
	}
}
