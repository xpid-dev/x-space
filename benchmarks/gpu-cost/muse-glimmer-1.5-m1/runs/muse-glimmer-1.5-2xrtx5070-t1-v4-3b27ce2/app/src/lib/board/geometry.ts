/**
 * Pure view-layer geometry for the perimeter board.
 *
 * The ring has 8 tiles per side with corners 7 steps apart, so a one-tile-
 * per-cell grid is necessarily 8x8. Adaptivity comes from stretching the
 * 8x8 grid to fill the viewport: cell width/height follow the container
 * aspect, and the Command Deck occupies the 6x6 interior (grid rows/cols
 * 2..7), never overlapping tiles.
 */

export interface GridPosition {
	/** 1-based CSS grid column (1..8). */
	col: number;
	/** 1-based CSS grid row (1..8). */
	row: number;
}

/** Maps a ring index (0..27) to its 1-based CSS grid cell, clockwise from Earth. */
export function positionForIndex(index: number): GridPosition {
	if (index < 0 || index > 27) throw new RangeError(`Space index out of range: ${index}`);
	if (index === 0) return { col: 8, row: 8 };
	if (index < 7) return { col: 8 - index, row: 8 };
	if (index === 7) return { col: 1, row: 8 };
	if (index < 14) return { col: 1, row: 15 - index };
	if (index === 14) return { col: 1, row: 1 };
	if (index < 21) return { col: index - 13, row: 1 };
	if (index === 21) return { col: 8, row: 1 };
	return { col: 8, row: index - 20 };
}

/** Cell and interior dimensions for a board container of the given size. */
export function computeBoardGeometry(
	width: number,
	height: number,
): {
	tileWidth: number;
	tileHeight: number;
	interiorWidth: number;
	interiorHeight: number;
} {
	const tileWidth = width / 8;
	const tileHeight = height / 8;
	return {
		tileWidth,
		tileHeight,
		interiorWidth: tileWidth * 6,
		interiorHeight: tileHeight * 6,
	};
}
