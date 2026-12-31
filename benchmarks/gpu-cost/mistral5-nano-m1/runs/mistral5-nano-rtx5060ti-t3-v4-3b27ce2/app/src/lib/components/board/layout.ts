export interface GridPosition {
	readonly column: number;
	readonly row: number;
}

/**
 * Canonical clockwise perimeter. The same induced cycle is used at every
 * viewport; only tile presentation changes on narrow screens.
 */
export function ringGridPosition(index: number): GridPosition {
	if (!Number.isInteger(index) || index < 0 || index >= 28) {
		throw new Error(`Missing grid position for sector ${index}.`);
	}
	if (index <= 7) return { column: 8 - index, row: 8 };
	if (index <= 14) return { column: 1, row: 15 - index };
	if (index <= 21) return { column: index - 13, row: 1 };
	return { column: 8, row: index - 20 };
}
