import type { SpaceIndex } from "$lib/engine/types";

export const MOBILE_COLUMNS = 2;
export const MOBILE_ROWS = 14;

export interface Coordinate {
	col: number;
	row: number;
}

export function desktopCoordinate(index: SpaceIndex): Coordinate {
	if (index <= 7) return { col: 7 - index, row: 7 };
	if (index <= 14) return { col: 0, row: 14 - index };
	if (index <= 21) return { col: index - 14, row: 0 };
	return { col: 7, row: index - 21 };
}

export function mobileCoordinate(index: SpaceIndex): Coordinate {
	// A 2 × 14 ring gives every sector a wider, readable touch plate while
	// preserving the same clockwise order and all four corner landmarks.
	if (index === 0) return { col: 1, row: 13 };
	if (index === 1) return { col: 0, row: 13 };
	if (index <= 14) return { col: 0, row: 14 - index };
	if (index === 15) return { col: 1, row: 0 };
	return { col: 1, row: index - 15 };
}

export function desktopCenter(index: SpaceIndex): { x: number; y: number } {
	const coordinate = desktopCoordinate(index);
	return { x: (coordinate.col + 0.5) * 12.5, y: (coordinate.row + 0.5) * 12.5 };
}

export function mobileCenter(index: SpaceIndex): { x: number; y: number } {
	const coordinate = mobileCoordinate(index);
	return {
		x: (coordinate.col + 0.5) * (100 / MOBILE_COLUMNS),
		y: (coordinate.row + 0.5) * (100 / MOBILE_ROWS),
	};
}

export function coordinateStyle(index: SpaceIndex): string {
	const desktop = desktopCenter(index);
	const mobile = mobileCenter(index);
	return `--effect-x: ${desktop.x}%;--effect-y: ${desktop.y}%;--mobile-effect-x: ${mobile.x}%;--mobile-effect-y: ${mobile.y}%`;
}
