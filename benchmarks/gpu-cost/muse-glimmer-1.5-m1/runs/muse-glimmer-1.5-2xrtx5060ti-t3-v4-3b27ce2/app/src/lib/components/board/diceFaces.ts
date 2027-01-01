/** Pure 3D cube face definitions shared by Dice.svelte and its orientation test. */

export const FACE_TRANSFORMS: Record<number, string> = {
	1: "rotateX(0deg) rotateY(0deg)",
	2: "rotateY(-90deg)",
	3: "rotateX(-90deg)",
	4: "rotateX(90deg)",
	5: "rotateY(90deg)",
	6: "rotateY(180deg)",
};
export const PIPS: Record<number, number[]> = {
	1: [4],
	2: [0, 8],
	3: [0, 4, 8],
	4: [0, 2, 6, 8],
	5: [0, 2, 4, 6, 8],
	6: [0, 2, 3, 5, 6, 8],
};
export const FACE_STYLE: Record<number, string> = {
	1: "transform: translateZ(28px);",
	2: "transform: translateX(28px) rotateY(90deg);",
	3: "transform: translateY(-28px) rotateX(90deg);",
	4: "transform: translateY(28px) rotateX(-90deg);",
	5: "transform: translateX(-28px) rotateY(-90deg);",
	6: "transform: translateZ(-28px) rotateY(180deg);",
};
