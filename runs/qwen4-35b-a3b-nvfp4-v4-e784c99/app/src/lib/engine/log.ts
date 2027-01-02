/**
 * Mission Dispatch Log helpers — append-only, engine-capped.
 * Split from game.ts so economy modules and the card deck engine can log
 * without creating import cycles (docs/ENGINEERING.md §1).
 */

export const LOG_CAP = 80;

export function appendLog(log: readonly string[], entry: string): readonly string[] {
	const next = [...log, entry];
	return next.length > LOG_CAP ? next.slice(next.length - LOG_CAP) : next;
}
