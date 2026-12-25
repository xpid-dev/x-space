export interface Star {
	x: number;
	y: number;
	depth: number;
	radius: number;
	alpha: number;
	phase: number;
	speed: number;
	color: number;
}

export interface NebulaBlob {
	x: number;
	y: number;
	radius: number;
	rgb: string;
	alpha: number;
}

export interface BackdropField {
	seed: number;
	stars: readonly Star[];
	nebula: readonly NebulaBlob[];
}

export const STAR_COUNT = 156;
export const DEFAULT_BACKDROP_SEED = 0x51a7;

export const STAR_COLORS: readonly string[] = [
	"#f8fafc",
	"#bae6fd",
	"#e0e7ff",
	"#f5d0fe",
	"#fde68a",
];

const NEBULA_RGB: readonly string[] = [
	"56, 189, 248",
	"192, 132, 252",
	"52, 211, 153",
	"99, 102, 241",
];

function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

/** Deterministic normalized star + nebula field, independent of viewport size. */
export function createBackdropField(
	seed = DEFAULT_BACKDROP_SEED,
	starCount = STAR_COUNT,
): BackdropField {
	const rand = mulberry32(seed);
	const stars: Star[] = [];
	for (let index = 0; index < starCount; index += 1) {
		const depth = 0.18 + rand() * 0.82;
		const big = rand() > 0.87;
		stars.push({
			x: rand(),
			y: rand(),
			depth,
			radius: big ? 1.25 + depth * 1.15 : 0.45 + depth * 0.75,
			alpha: big ? 0.72 + rand() * 0.25 : 0.34 + rand() * 0.46,
			phase: rand() * Math.PI * 2,
			speed: 0.0007 + rand() * 0.0018,
			color: Math.floor(rand() * STAR_COLORS.length),
		});
	}
	const nebula: NebulaBlob[] = [];
	for (let index = 0; index < 4; index += 1) {
		nebula.push({
			x: 0.14 + rand() * 0.72,
			y: 0.16 + rand() * 0.68,
			radius: 0.32 + rand() * 0.3,
			rgb: NEBULA_RGB[index % NEBULA_RGB.length] ?? NEBULA_RGB[0],
			alpha: 0.075 + rand() * 0.05,
		});
	}
	return { seed, stars, nebula };
}

export function wrapSpan(value: number, span: number): number {
	if (!(span > 0)) return 0;
	const wrapped = value % span;
	return wrapped < 0 ? wrapped + span : wrapped;
}

/** Normalized parallax pointer offset in [-1, 1]. */
export function pointerParallax(
	clientX: number,
	clientY: number,
	width: number,
	height: number,
): [number, number] {
	if (!(width > 0) || !(height > 0)) return [0, 0];
	const x = Math.max(-1, Math.min(1, (clientX / width) * 2 - 1));
	const y = Math.max(-1, Math.min(1, (clientY / height) * 2 - 1));
	return [x, y];
}
