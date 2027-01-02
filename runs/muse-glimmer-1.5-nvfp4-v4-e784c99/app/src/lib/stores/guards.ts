import { BOARD_SIZE } from "$lib/engine/types";

/** Shared unknown-value guards for save validation (single source). */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInt(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value);
}

/** Board-range guard: callers must check `isInt(idx)` first, then this,
 *  before any `spaceAt(idx)` — spaceAt throws RangeError off-board and
 *  loadGame must reject corrupt saves, never throw. */
export function inBoardRange(idx: number): boolean {
	return idx >= 0 && idx < BOARD_SIZE;
}
