/**
 * Bounded activity log — the single source for appending log entries.
 * Pure TypeScript: no Svelte, no DOM.
 */

import type { GameState } from "./types";

/** Maximum entries kept in the bounded HUD feed (oldest entries dropped). */
export const MAX_LOG_ENTRIES = 12;

/** Append a log entry, capped at MAX_LOG_ENTRIES (most recent kept). */
export function withLog(next: GameState, entry: string): GameState {
	const base =
		next.log.length >= MAX_LOG_ENTRIES ? next.log.slice(-(MAX_LOG_ENTRIES - 1)) : [...next.log];
	base.push({ id: next.logSeq, text: entry });
	return { ...next, log: base, logSeq: next.logSeq + 1 };
}
