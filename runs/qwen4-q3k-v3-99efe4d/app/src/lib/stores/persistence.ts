import { LOG_LIMIT } from "./log";
import type { AiSpeed, GraphicsMode, StorageLike } from "./persistence-schema";

/**
 * Milestone 4 persistence — the public hub: storage-backed preferences
 * (mute, AI pacing, graphics), the bounded activity log, and the save
 * envelope's public API surface. The heavy units live in cohesive siblings:
 *   - `persistence-schema.ts`   — keys, envelope shape, browserStorage (leaf)
 *   - `persistence-validate.ts` — deep shape validation (validateEnvelope)
 *   - `persistence-migrate.ts`  — load / migrate (v1→v3, v2→v3) / write / clear
 * This module re-exports their public surface so consumers keep importing
 * from "$lib/stores/persistence" unchanged (M8 refactor — zero API churn).
 *
 * The envelope carries only serializable engine state plus the pending
 * landing prompt (a drawn card's id lives only there). Events are never
 * persisted — they are log-only. The RNG streams are not persisted either:
 * dice derive per-roll from the seam or Math.random, so resume needs no
 * stream state.
 */

export {
	clearSave,
	loadSave,
	migrateSaveV1,
	migrateSaveV2,
	writeSave,
} from "./persistence-migrate";
// ---- Public API facade — the split is invisible to callers. ----
export {
	type AiSpeed,
	browserStorage,
	type GraphicsMode,
	LEGACY_SAVE_KEY,
	LEGACY_V2_KEY,
	SAVE_KEY,
	SAVE_VERSION,
	type SaveEnvelope,
	type StorageLike,
} from "./persistence-schema";
export { validateEnvelope } from "./persistence-validate";

// ---- Storage-backed preferences (beside the envelope, never inside it). ----

/**
 * Milestone 6 AI pacing preference. Like the mute/graphics flags it lives
 * beside the save envelope (never inside it) — toggling speed mid-game must
 * never touch match state.
 */
export const AI_SPEED_KEY = "x-space/ai-speed/v1";

/** Parses a raw stored AI-speed value; anything unrecognized is null. */
export function parseAiSpeed(value: string | null): AiSpeed | null {
	return value === "normal" || value === "fast" ? value : null;
}

/** Reads the persistent AI-speed preference (null when unset or corrupt). */
export function loadAiSpeed(storage: StorageLike | null): AiSpeed | null {
	if (storage === null) return null;
	try {
		return parseAiSpeed(storage.getItem(AI_SPEED_KEY));
	} catch {
		return null;
	}
}

/** Writes the persistent AI-speed preference (best-effort, never throws). */
export function writeAiSpeed(storage: StorageLike | null, speed: AiSpeed): void {
	if (storage === null) return;
	try {
		storage.setItem(AI_SPEED_KEY, speed);
	} catch {
		/* AI speed is best-effort; gameplay never depends on it. */
	}
}

/**
 * Milestone 5 graphics preference. Like the mute flag it lives beside the
 * save envelope (never inside it) — toggling graphics mid-game must never
 * touch match state, and a fresh install simply has no key (capability
 * detection picks the default).
 */
export const GRAPHICS_KEY = "x-space/graphics/v1";

/** Parses a raw stored value; anything unrecognized is null (→ capability default). */
export function parseGraphicsMode(value: string | null): GraphicsMode | null {
	return value === "classic" || value === "enhanced" ? value : null;
}

/** Reads the persistent graphics preference (null when unset or corrupt). */
export function loadGraphics(storage: StorageLike | null): GraphicsMode | null {
	if (storage === null) return null;
	try {
		return parseGraphicsMode(storage.getItem(GRAPHICS_KEY));
	} catch {
		return null;
	}
}

/** Writes the persistent graphics preference (best-effort, never throws). */
export function writeGraphics(storage: StorageLike | null, mode: GraphicsMode): void {
	if (storage === null) return;
	try {
		storage.setItem(GRAPHICS_KEY, mode);
	} catch {
		/* Graphics is best-effort; gameplay never depends on it. */
	}
}

export const MUTE_KEY = "x-space/mute/v1";

/** Reads the persistent mute flag (default: unmuted). */
export function loadMuted(storage: StorageLike | null): boolean {
	if (storage === null) return false;
	try {
		return storage.getItem(MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

/** Writes the persistent mute flag. */
export function writeMuted(storage: StorageLike | null, muted: boolean): void {
	if (storage === null) return;
	try {
		storage.setItem(MUTE_KEY, muted ? "1" : "0");
	} catch {
		/* Mute is best-effort; gameplay never depends on it. */
	}
}

/** Trims a log to the bounded history before persisting. */
export function boundedLog(log: readonly string[]): readonly string[] {
	return log.slice(-LOG_LIMIT);
}
