/**
 * Storage keys & the save schema version (M7) — a ZERO-IMPORT module on
 * purpose: the Playwright specs cannot resolve the `$lib` alias, so they
 * import these exact constants relatively instead of hardcoding key strings
 * (the M7 RFC review's blast-radius fix). persistence.ts re-exports them, so
 * app-internal imports keep their home.
 */

/** Save schema version — bump on ANY envelope shape change. */
export const SAVE_VERSION = 3;

/** Current match save key (versioned so incompatible saves are discarded by name). */
export const SAVE_KEY = "x-space.save.v3";

/**
 * Legacy M6 match key (v2 envelope: seats carry controller/aiProfile, no
 * auction/pendingTrade). Only ever READ (and migrated) at boot; writes and
 * deletes never target it — `clearSave` removes every key so a discarded
 * match can never resurrect from a stale legacy copy.
 */
export const LEGACY_SAVE_KEY_V2 = "x-space.save.v2";

/** Legacy M4/M5 match key (v1 envelope: no seat metadata at all). Same rules. */
export const LEGACY_SAVE_KEY_V1 = "x-space.save.v1";

/** Mute preference key — independent of the match save; survives resets. */
export const MUTE_KEY = "x-space.mute";

/**
 * Graphics preference key (M5) — independent of the match save, like mute.
 * The match envelope version is NEVER bumped for it: a graphics preference
 * must not invalidate older saves.
 */
export const GRAPHICS_KEY = "x-space.graphics.v1";

/** AI turn pacing preference (M6) — independent of the match save, like mute. */
export const AI_SPEED_KEY = "x-space.ai-speed.v1";
