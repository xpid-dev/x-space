/**
 * M4/M7 persistence — versioned `localStorage` save/load for the pure GameState.
 *
 * Contract (docs/5-milestone-polish.md §1, docs/7-milestone-ai-opponents.md §4,
 * docs/8-milestone-trading-auctions.md §4):
 *  - The store serializes after *every* state transition via `saveGame`.
 *  - `loadSave` validates the schema version and structural shape; anything
 *    corrupt, truncated, or from a future version is dropped (key removed) so
 *    the app degrades to a clean Setup screen instead of crashing.
 *  - **M7 schema v3**: the GameState gains the `auction` / `trade` pending-session
 *    fields. Both legacy keys (v1 M4–M5, v2 M6) migrate losslessly on read via
 *    the pure chain in ./migrate.ts: the migrated payload is re-written under the
 *    v3 key while the legacy key is removed (a surviving legacy key would
 *    resurrect a discarded match after START NEW GAME).
 *  - RNG snapshots are `number | null`: `null` means the match runs on
 *    `Math.random` (unseeded), which cannot be snapshotted — resume continues
 *    ambient. Null-state saves are NOT corrupt.
 *  - Every function is SSR-guarded and try/catch-wrapped: private mode, quota
 *    errors, or a missing storage never block play.
 *
 * This module stays free of runtime `$lib` imports (Playwright specs import the
 * storage keys straight from here); the migration machinery lives in ./migrate.ts.
 */
import type { AiSeatConfig } from "$lib/engine/ai";
import type { GameState } from "$lib/engine/types";
import { migrateSavePayload, SAVE_VERSION, type SavePayload } from "./migrate";

export type { SavePayload };
export { SAVE_VERSION };

export const SAVE_KEY = "x-space.save.v3";
/** Legacy save keys — read-through migrated to v3, then removed (never resurrect). */
export const LEGACY_SAVE_KEY_V1 = "x-space.save.v1";
export const LEGACY_SAVE_KEY_V2 = "x-space.save.v2";
/** All legacy keys, newest first (the migration read order). */
const LEGACY_SAVE_KEYS: readonly string[] = [LEGACY_SAVE_KEY_V2, LEGACY_SAVE_KEY_V1];
export const MUTE_KEY = "x-space.muted.v1";
export const GRAPHICS_KEY = "x-space.graphics.v1";
/** M6 AI pacing preference (independent preference like mute/graphics — no save coupling). */
export const AI_SPEED_KEY = "x-space.ai-speed.v1";

/** M6 AI turn pacing: Normal keeps 450–750ms readable beats, Fast compresses to ~0.4×. */
export type AiSpeed = "normal" | "fast";

function isAiSpeed(value: unknown): value is AiSpeed {
	return value === "normal" || value === "fast";
}

/** M5 graphics preference — persisted as-is; unknown values are dropped. */
export type GraphicsMode = "classic" | "enhanced";

function isGraphicsMode(value: unknown): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}

/** Most recent persistence failure reason — diagnostic seam (tests/debug only). */
let lastFailure: string | null = null;

/** Read back why the last write/remove failed (null when everything succeeded). */
export function lastPersistenceFailure(): string | null {
	return lastFailure;
}

function storage(): Storage | null {
	if (typeof window === "undefined") {
		return null;
	}
	try {
		// Access can throw in privacy modes even when `localStorage` exists.
		return window.localStorage;
	} catch {
		lastFailure = "storage-unavailable";
		return null;
	}
}

/** Persist a match snapshot (fires after every store transition). Never throws. */
export function saveGame(
	state: GameState,
	rngStates: { dice: number | null; deck: number | null; ai: number | null },
	victoryAcked: boolean,
	seats: readonly AiSeatConfig[],
): void {
	const store = storage();
	if (!store) {
		return;
	}
	try {
		const payload: SavePayload = {
			version: SAVE_VERSION,
			savedAt: Date.now(),
			victoryAcked,
			diceRngState: rngStates.dice,
			deckRngState: rngStates.deck,
			aiRngState: rngStates.ai,
			seats,
			state,
		};
		store.setItem(SAVE_KEY, JSON.stringify(payload));
		lastFailure = null;
	} catch {
		// Quota/private-mode failures degrade silently — play must never block.
		lastFailure = "save-failed";
	}
}

/**
 * Load + validate the saved match. The v3 key is authoritative; when absent, the
 * legacy v2/v1 keys migrate losslessly (./migrate.ts), re-write under v3, and are
 * REMOVED so a later START NEW GAME can never resurrect the discarded match.
 */
export function loadSave(): SavePayload | null {
	const store = storage();
	if (!store) {
		return null;
	}
	let raw: string | null;
	try {
		raw = store.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (raw !== null) {
		try {
			const migrated = migrateSavePayload(JSON.parse(raw));
			if (migrated === null || migrated.version !== SAVE_VERSION) {
				clearSave();
				return null;
			}
			return migrated;
		} catch {
			clearSave();
			return null;
		}
	}
	// Legacy path (newest key first): migrate losslessly, re-write under v3, remove.
	for (const legacyKey of LEGACY_SAVE_KEYS) {
		let legacyRaw: string | null;
		try {
			legacyRaw = store.getItem(legacyKey);
		} catch {
			continue;
		}
		if (legacyRaw === null) {
			continue;
		}
		try {
			const migrated = migrateSavePayload(JSON.parse(legacyRaw));
			if (migrated === null) {
				store.removeItem(legacyKey);
				continue;
			}
			store.setItem(SAVE_KEY, JSON.stringify(migrated));
			store.removeItem(legacyKey);
			lastFailure = null;
			return migrated;
		} catch {
			try {
				store.removeItem(legacyKey);
			} catch {
				// Silent degradation — record the failure for diagnostics.
				lastFailure = "legacy-clear-failed";
			}
		}
	}
	return null;
}

/** Remove every save key (New Game / corrupt-drop / start-new). Never throws. */
export function clearSave(): void {
	const store = storage();
	if (!store) {
		return;
	}
	try {
		store.removeItem(SAVE_KEY);
		for (const legacyKey of LEGACY_SAVE_KEYS) {
			store.removeItem(legacyKey);
		}
		lastFailure = null;
	} catch {
		// Silent degradation.
		lastFailure = "clear-failed";
	}
}

/** Persisted AI pacing preference (M6). Corrupt values drop the key → Normal. */
export function loadAiSpeed(): AiSpeed {
	const store = storage();
	if (!store) {
		return "normal";
	}
	let raw: string | null;
	try {
		raw = store.getItem(AI_SPEED_KEY);
	} catch {
		return "normal";
	}
	if (raw === null) {
		return "normal";
	}
	if (!isAiSpeed(raw)) {
		try {
			store.removeItem(AI_SPEED_KEY);
		} catch {
			lastFailure = "ai-speed-clear-failed";
		}
		return "normal";
	}
	return raw;
}

export function saveAiSpeed(speed: AiSpeed): void {
	const store = storage();
	if (!store) {
		return;
	}
	try {
		store.setItem(AI_SPEED_KEY, speed);
		lastFailure = null;
	} catch {
		lastFailure = "ai-speed-failed";
	}
}

/** Persisted mute preference (default: audible). */
export function loadMuted(): boolean {
	const store = storage();
	if (!store) {
		return false;
	}
	try {
		return store.getItem(MUTE_KEY) === "true";
	} catch {
		return false;
	}
}

export function saveMuted(muted: boolean): void {
	const store = storage();
	if (!store) {
		return;
	}
	try {
		store.setItem(MUTE_KEY, muted ? "true" : "false");
		lastFailure = null;
	} catch {
		// Silent degradation.
		lastFailure = "mute-failed";
	}
}

/**
 * Persisted graphics preference (M5). Unlike the match save this is an
 * independent preference (like mute): no save-version coupling. Corrupt or
 * unknown values drop the key (parity with save-drop semantics) so the app
 * falls back to capability detection instead of crashing.
 */
export function loadGraphics(): GraphicsMode | null {
	const store = storage();
	if (!store) {
		return null;
	}
	try {
		const raw = store.getItem(GRAPHICS_KEY);
		if (raw === null) {
			return null;
		}
		if (!isGraphicsMode(raw)) {
			store.removeItem(GRAPHICS_KEY);
			return null;
		}
		return raw;
	} catch {
		// Silent degradation.
		lastFailure = "graphics-clear-failed";
		return null;
	}
}

export function saveGraphics(mode: GraphicsMode): void {
	const store = storage();
	if (!store) {
		return;
	}
	try {
		store.setItem(GRAPHICS_KEY, mode);
		lastFailure = null;
	} catch {
		// Silent degradation.
		lastFailure = "graphics-failed";
	}
}
