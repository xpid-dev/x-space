export const DIE_FACES = [
	{ value: 1, transform: "rotateY(0deg) translateZ(var(--die-depth))" },
	{ value: 6, transform: "rotateY(180deg) translateZ(var(--die-depth))" },
	{ value: 3, transform: "rotateY(90deg) translateZ(var(--die-depth))" },
	{ value: 4, transform: "rotateY(-90deg) translateZ(var(--die-depth))" },
	{ value: 2, transform: "rotateX(90deg) translateZ(var(--die-depth))" },
	{ value: 5, transform: "rotateX(-90deg) translateZ(var(--die-depth))" },
] as const;

const DEFAULT_DIE_REST_TRANSFORM = "rotateX(0deg) rotateY(0deg) rotateZ(0deg)";

export const DIE_REST_TRANSFORMS: Record<number, string> = {
	1: DEFAULT_DIE_REST_TRANSFORM,
	2: "rotateX(-90deg) rotateY(0deg) rotateZ(0deg)",
	3: "rotateX(0deg) rotateY(-90deg) rotateZ(0deg)",
	4: "rotateX(0deg) rotateY(90deg) rotateZ(0deg)",
	5: "rotateX(90deg) rotateY(0deg) rotateZ(0deg)",
	6: "rotateX(0deg) rotateY(180deg) rotateZ(0deg)",
};

export function dieRestTransform(value: number | null): string {
	return DIE_REST_TRANSFORMS[value ?? 1] ?? DEFAULT_DIE_REST_TRANSFORM;
}
