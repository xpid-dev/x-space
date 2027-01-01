export interface GridGeometry {
	W: number;
	H: number;
}

/** 2W + 2H - 4 = 28 ring spaces, so W + H = 16. */
export function pickGeometry(width: number, height: number): GridGeometry {
	if (width <= 0 || height <= 0) return { W: 8, H: 8 };
	const aspect = width / height;
	if (aspect >= 1.25) return { W: 10, H: 6 };
	if (aspect >= 0.95) return { W: 8, H: 8 };
	return { W: 6, H: 10 };
}

/**
 * Ring walk: index 0 at the bottom-right corner, left along the bottom edge,
 * up the left edge, right along the top edge, then down the right edge.
 * Corner indices 0/7/14/21 land on grid corners only for 8x8; other
 * geometries place them mid-edge (view-layer geometry only).
 */
export function ringPosition(index: number, W: number, H: number): { x: number; y: number } {
	if (index < W) return { x: W - 1 - index, y: H - 1 };
	if (index < W + H - 1) return { x: 0, y: H - 2 - (index - W) };
	if (index < 2 * W + H - 2) return { x: index - (W + H - 2), y: 0 };
	return { x: W - 1, y: index - (2 * W + H - 3) };
}

/** Choreography budgets (ms). Worst case: 700 + 200 + 12*160 + 300 = 3120 <= 3200. */
export const CHOREO = {
	diceMs: 700,
	diceSettleMs: 200,
	stepMs: 160,
	arrivalMs: 200,
	warpMs: 300,
} as const;

/** Parse `?dice=3,4,2,...` — invalid/empty entries are dropped deterministically. */
export function parseDiceQueue(search: string): number[] {
	const params = new URLSearchParams(search);
	const raw = params.get("dice");
	if (!raw) return [];
	return raw
		.split(",")
		.map((part) => Number(part.trim()))
		.filter((value) => Number.isInteger(value) && value >= 1 && value <= 6);
}

/** Consumes queued faces in order (mapped to rng floats), then falls back to Math.random. */
export function makeDiceRng(queue: number[]): () => number {
	let cursor = 0;
	return () => {
		if (cursor < queue.length) {
			const face = queue[cursor] as number;
			cursor++;
			return (face - 0.5) / 6;
		}
		return Math.random();
	};
}
