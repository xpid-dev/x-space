/**
 * Typed E2E test seam. Registered on `window.__xspace` from a browser-guarded
 * `$effect` in `+page.svelte` (never at module init — the app is prerendered).
 * Playwright specs import the interface via relative path so it resolves both
 * under Vite and under Playwright's own TS loader.
 */
import type { GameState } from "../engine/types";

export interface XSpaceSeam {
	/** Queue deterministic 2d6 rolls; each `roll()` consumes one pair. */
	setDiceQueue(rolls: readonly (readonly [number, number])[]): void;
	/** Deep clone of the settled engine state. */
	snapshot(): GameState;
	/** Resolves when the current choreography sequence has drained. */
	settled(): Promise<void>;
	/** Start a match programmatically (2–4 players). */
	startGame(playerCount: 2 | 3 | 4): void;
}

declare global {
	interface Window {
		__xspace?: XSpaceSeam;
	}
}
