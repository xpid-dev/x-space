/** Clockwise ring geometry for the 28-space perimeter on an 8×8 cell grid.
 *  Earth (0) is bottom-right, then the ring runs left along the bottom,
 *  up the left side, right along the top, and down the right side, so
 *  corners always land at indices 0, 7, 14 and 21. View-only: the engine
 *  stays geometry-agnostic. */
export const RING_GRID_SIZE = 8;
export const RING_COUNT = 28;

export interface RingCell {
	x: number;
	y: number;
}

export function ringXY(index: number): RingCell {
	if (!Number.isInteger(index) || index < 0 || index >= RING_COUNT) {
		throw new RangeError(`ring index out of range 0..${RING_COUNT - 1}: ${index}`);
	}
	if (index <= 7) return { x: 7 - index, y: 7 };
	if (index <= 13) return { x: 0, y: 14 - index };
	if (index <= 21) return { x: index - 14, y: 0 };
	return { x: 7, y: index - 21 };
}
