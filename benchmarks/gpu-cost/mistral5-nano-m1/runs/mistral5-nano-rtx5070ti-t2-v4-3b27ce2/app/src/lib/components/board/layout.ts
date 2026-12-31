export const BOARD_LAYOUT = [
	[0, 8, 8],
	[1, 7, 8],
	[2, 6, 8],
	[3, 5, 8],
	[4, 4, 8],
	[5, 3, 8],
	[6, 2, 8],
	[7, 1, 8],
	[8, 1, 7],
	[9, 1, 6],
	[10, 1, 5],
	[11, 1, 4],
	[12, 1, 3],
	[13, 1, 2],
	[14, 1, 1],
	[15, 2, 1],
	[16, 3, 1],
	[17, 4, 1],
	[18, 5, 1],
	[19, 6, 1],
	[20, 7, 1],
	[21, 8, 1],
	[22, 8, 2],
	[23, 8, 3],
	[24, 8, 4],
	[25, 8, 5],
	[26, 8, 6],
	[27, 8, 7],
] as const;

export function flightOffset(index: number): { x: number; y: number } {
	const entry = BOARD_LAYOUT[index];
	if (!entry) throw new RangeError(`Unknown board space: ${index}`);
	const [, column, row] = entry;
	return { x: (column - 1) * 100, y: (row - 1) * 100 };
}

export function isFlightPhase(phase: string): boolean {
	return phase === "flight" || phase === "warp" || phase === "capture" || phase === "arrival";
}

export function isFlightPresentationPhase(phase: string): boolean {
	return isFlightPhase(phase) || phase === "tumble" || phase === "dice-settle";
}
