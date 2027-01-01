/** One mission-dispatch-log line. `id` is unique per entry (see +page). */
export interface DispatchLogEntry {
	readonly id: number;
	readonly text: string;
}

export const MAX_LOG_ENTRIES = 30;

/**
 * Prepend an entry, newest first, capped at MAX_LOG_ENTRIES.
 *
 * Log lines are generated from repeatable templates (e.g. "LANDED ON SECTOR
 * 05", "HANDOFF -> Cassini-2"), so the text alone is NOT a unique key.
 * Callers must supply a monotonically increasing `id` and key the rendered
 * each-block by it — keying by the string corrupts Svelte reconciliation
 * as soon as the same line appears twice.
 */
export function prependLogEntry(
	log: readonly DispatchLogEntry[],
	text: string,
	id: number,
): DispatchLogEntry[] {
	return [{ id, text }, ...log].slice(0, MAX_LOG_ENTRIES);
}
