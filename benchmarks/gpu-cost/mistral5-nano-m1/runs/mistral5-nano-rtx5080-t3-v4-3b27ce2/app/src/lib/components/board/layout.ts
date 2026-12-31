export interface Coordinate {
	readonly column: number;
	readonly row: number;
}

/** Desktop clockwise perimeter: bottom-right → bottom-left → top-right → bottom-right. */
export function perimeterCoordinates(): Coordinate[] {
	const coordinates: Coordinate[] = [];
	for (let column = 8; column >= 1; column -= 1) coordinates.push({ column, row: 8 });
	for (let row = 7; row >= 1; row -= 1) coordinates.push({ column: 1, row });
	for (let column = 2; column <= 8; column += 1) coordinates.push({ column, row: 1 });
	for (let row = 2; row <= 7; row += 1) coordinates.push({ column: 8, row });
	return coordinates;
}

/**
 * Compact phone ring. Four symmetrical inward detours turn a 5×7 perimeter
 * into 28 cells without row-major jumps; every consecutive pair, including
 * 27→00, remains one orthogonal grid step apart.
 */
export function mobileCoordinates(): Coordinate[] {
	const base: Coordinate[] = [
		...[1, 2, 3, 4, 5].map((column) => ({ column, row: 1 })),
		...[2, 3, 4, 5, 6, 7].map((row) => ({ column: 5, row })),
		...[4, 3, 2, 1].map((column) => ({ column, row: 7 })),
		...[6, 5, 4, 3, 2].map((row) => ({ column: 1, row })),
	];
	const detours = new Map<string, Coordinate[]>([
		[
			"2,1",
			[
				{ column: 2, row: 2 },
				{ column: 3, row: 2 },
			],
		],
		[
			"5,4",
			[
				{ column: 4, row: 4 },
				{ column: 4, row: 5 },
			],
		],
		[
			"3,7",
			[
				{ column: 3, row: 6 },
				{ column: 2, row: 6 },
			],
		],
		[
			"1,4",
			[
				{ column: 2, row: 4 },
				{ column: 2, row: 3 },
			],
		],
	]);
	return base.flatMap((coordinate) => [
		coordinate,
		...(detours.get(`${coordinate.column},${coordinate.row}`) ?? []),
	]);
}
