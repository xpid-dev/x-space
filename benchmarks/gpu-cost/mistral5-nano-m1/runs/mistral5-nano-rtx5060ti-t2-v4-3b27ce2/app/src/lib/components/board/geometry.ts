import type { SpaceIndex, WarpReceipt } from "$lib/engine/types";

export interface BoardCoordinate {
	column: number;
	row: number;
}

/**
 * Canonical clockwise perimeter coordinates on the reference 8×8 board.
 * The ring has 28 cells; the center six-by-six region is reserved for the HUD.
 */
export function boardCoordinate(index: SpaceIndex): BoardCoordinate {
	if (index === 0) return { column: 8, row: 8 };
	if (index <= 7) return { column: 8 - index, row: 8 };
	if (index <= 14) return { column: 1, row: 15 - index };
	if (index <= 21) return { column: index - 13, row: 1 };
	return { column: 8, row: index - 20 };
}

/** A 4×12 hollow perimeter gives phone tiles enough width for full labels. */
export function mobileBoardCoordinate(index: SpaceIndex): BoardCoordinate {
	if (index <= 3) return { column: 4 - index, row: 12 };
	if (index <= 14) return { column: 1, row: 15 - index };
	if (index <= 17) return { column: index - 13, row: 1 };
	return { column: 4, row: index - 16 };
}

export interface WarpVector {
	from: { x: number; y: number };
	to: { x: number; y: number };
}

export interface WarpGeometry extends WarpVector {
	viewBox: string;
}

/** Keep warp endpoints and their SVG viewport in the same layout coordinate system. */
export function warpGeometryFor(
	warp: Pick<WarpReceipt, "from" | "to">,
	mobile = false,
): WarpGeometry {
	const coordinateFor = mobile ? mobileBoardCoordinate : boardCoordinate;
	const columns = mobile ? 4 : 8;
	const rows = mobile ? 12 : 8;
	const width = columns * 100;
	const height = rows * 100;
	const point = (index: SpaceIndex) => {
		const coordinate = coordinateFor(index);
		return {
			x: ((coordinate.column - 0.5) / columns) * width,
			y: ((coordinate.row - 0.5) / rows) * height,
		};
	};
	return {
		from: point(warp.from),
		to: point(warp.to),
		viewBox: `0 0 ${width} ${height}`,
	};
}
