export interface TileCoordinate {
	column: number;
	row: number;
}

export type BoardLayout = "perimeter" | "serpentine";

export const BOARD_LAYOUT_BREAKPOINT = 600;

export function boardLayoutForWidth(width: number): BoardLayout {
	return width <= BOARD_LAYOUT_BREAKPOINT ? "serpentine" : "perimeter";
}

/** Reference perimeter coordinates; the phone layout uses the same ring in a snake. */
export function tileCoordinate(index: number, layout: BoardLayout = "perimeter"): TileCoordinate {
	if (layout === "serpentine") {
		const order = snakeOrder(index);
		return { column: order % 4, row: Math.floor(order / 4) };
	}
	if (index <= 7) return { column: 7 - index, row: 7 };
	if (index <= 14) return { column: 0, row: 14 - index };
	if (index <= 21) return { column: index - 14, row: 0 };
	return { column: 7, row: index - 21 };
}

export function snakeOrder(index: number): number {
	const row = Math.floor(index / 4);
	const column = index % 4;
	return row * 4 + (row % 2 === 0 ? column : 3 - column);
}

export function tileStyle(index: number, layout: BoardLayout = "perimeter"): string {
	const coordinate = tileCoordinate(index, layout);
	return `--col:${coordinate.column + 1};--row:${coordinate.row + 1};--order:${snakeOrder(index)}`;
}

/**
 * Return the origin offset relative to the destination tile. The token is
 * rendered in the destination dock and starts at this offset, then settles at
 * zero. Using origin - destination keeps the heading correct in both layouts.
 */
export function hopStyle(from: number, to: number, layout: BoardLayout = "perimeter"): string {
	const origin = tileCoordinate(from, layout);
	const destination = tileCoordinate(to, layout);
	const x = Math.sign(origin.column - destination.column) * 18;
	const y = Math.sign(origin.row - destination.row) * 18 || (x === 0 ? -14 : 0);
	return `--hop-x:${x}px;--hop-y:${y}px;`;
}

/** Entry-to-exit warp travel offset for a token kept in the entry dock. */
export function warpStyle(from: number, to: number, layout: BoardLayout = "perimeter"): string {
	const origin = tileCoordinate(from, layout);
	const destination = tileCoordinate(to, layout);
	const x = (destination.column - origin.column) * (layout === "serpentine" ? 25 : 12.5);
	const y = (destination.row - origin.row) * (layout === "serpentine" ? 132 : 12.5);
	const yUnit = layout === "serpentine" ? "px" : "vh";
	return `--warp-x:${x}vw;--warp-y:${y}${yUnit};`;
}
