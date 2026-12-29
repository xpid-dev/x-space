import { parseEnvelope, SAVE_SCHEMA, type SaveSnapshot } from "./save-parse";

/**
 * localStorage persistence (docs/5-milestone-polish.md §1): auto-save the
 * GameState after every transition and offer it back on reload.
 *
 * Contract:
 * - The save is an envelope with an explicit `schema` version; a missing,
 *   malformed, or schema-incompatible payload is deleted and never surfaces
 *   (no throw, no console noise — E2E asserts zero console errors).
 * - Schema v3 (M7) carries the Orbital Auction state (`state.auction`) and
 *   the envelope-level pending trade (`trade`). Legacy v1/v2 envelopes are
 *   migrated losslessly (see save-parse.ts + save-migration.ts) and written
 *   back as v3; v3 payloads missing or corrupting the M7 fields are rejected
 *   like any other hand-edited corruption.
 * - Validation lives in save-parse.ts (field-by-field, strict); this module
 *   owns browser I/O, the shared prefs record, and the public re-exports so
 *   consumers keep importing from here.
 * - `ownership` numeric keys are normalized back to numbers on load.
 * - A finished match (winnerId set) is terminal: the store clears the save
 *   instead of writing it, and a winner-bearing payload is rejected there.
 * - Every browser access is typeof-guarded so Node (prerender/vitest) is
 *   safe; the pure parsers are unit-tested without a DOM.
 */

/** Schema-agnostic keys: the envelope's `schema` field owns versioning. */
export const SAVE_KEY = "xspace-save";
export const PREFS_KEY = "xspace-prefs";
const PREFS_SCHEMA = 1;

export type { SaveSnapshot } from "./save-parse";
// Public API stays reachable from persistence.ts (persistence.test.ts and the
// stores import from here); the parse machinery lives in save-parse.ts.
export { parseSave, SAVE_SCHEMA } from "./save-parse";

/** AI turn pacing (M6): persisted in the shared prefs record. */
export type AiSpeedId = "normal" | "fast";

/* ── Browser I/O (typeof-guarded: Node/vitest and prerender never touch it) ── */

function localStore(): Storage | null {
	if (typeof window === "undefined" || typeof window.localStorage === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		return null; // storage blocked (private mode / policy): autosave is best-effort
	}
}

/** Read the save; corrupt/incompatible payloads are deleted so reload stays clean. */
export function loadSnapshot(): SaveSnapshot | null {
	const store = localStore();
	if (!store) return null;
	let raw: string | null;
	try {
		raw = store.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	const { snapshot, legacy } = parseEnvelope(raw);
	if (!snapshot) {
		clearSave();
		return null;
	}
	// Deliberate legacy write-back: the migrated match is persisted in its new
	// schema right away (state/hasRolled/decision/trade pass through verbatim),
	// so a resumed match never re-migrates on the next load.
	if (legacy) writeSnapshot(snapshot);
	return snapshot;
}

export function writeSnapshot(snapshot: SaveSnapshot): void {
	const store = localStore();
	if (!store) return;
	try {
		store.setItem(
			SAVE_KEY,
			JSON.stringify({ schema: SAVE_SCHEMA, savedAt: Date.now(), ...snapshot }),
		);
	} catch {
		// Quota exceeded or storage disabled: gameplay continues unsaved.
	}
}

export function clearSave(): void {
	try {
		localStore()?.removeItem(SAVE_KEY);
	} catch {
		// Nothing to clean up.
	}
}

/** Graphics presentation mode (docs/6-milestone-graphics.md). Additive prefs field. */
export type GraphicsMode = "classic" | "enhanced";

/**
 * Prefs are a single JSON record (`xspace-prefs`) shared by the mute,
 * graphics, and AI-speed toggles. Every writer is a read-modify-write through
 * `readPrefs` / `patchPrefs` so no toggle can clobber another's field (the M4
 * wholesale-rewrite trap). Corrupt or legacy payloads degrade to defaults —
 * never throw, never console noise. `aiSpeed` (M6) is an additive field: the
 * prefs schema stays 1 and missing/invalid values leniently read "normal".
 */
interface PrefsRecord {
	readonly muted: boolean;
	/** null when unset (legacy pre-M5 payload) or unreadable: fall back to detection. */
	readonly graphics: GraphicsMode | null;
	/** AI turn pacing (M6); defaults to "normal" when unset or unreadable. */
	readonly aiSpeed: AiSpeedId;
}

function defaultPrefs(): PrefsRecord {
	return { muted: false, graphics: null, aiSpeed: "normal" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function readPrefs(): PrefsRecord {
	const store = localStore();
	if (!store) return defaultPrefs();
	try {
		const raw = store.getItem(PREFS_KEY);
		if (raw === null) return defaultPrefs();
		const data: unknown = JSON.parse(raw);
		if (!isRecord(data) || data.schema !== PREFS_SCHEMA) {
			return defaultPrefs();
		}
		return {
			muted: isBoolean(data.muted) ? data.muted : false,
			graphics: data.graphics === "classic" || data.graphics === "enhanced" ? data.graphics : null,
			aiSpeed: data.aiSpeed === "fast" ? "fast" : "normal",
		};
	} catch {
		// Corrupt prefs fall back to the defaults (sound on, detected graphics).
		return defaultPrefs();
	}
}

function patchPrefs(patch: {
	muted?: boolean;
	graphics?: GraphicsMode;
	aiSpeed?: AiSpeedId;
}): void {
	try {
		const current = readPrefs();
		const next = {
			schema: PREFS_SCHEMA,
			muted: patch.muted ?? current.muted,
			graphics: patch.graphics ?? current.graphics,
			aiSpeed: patch.aiSpeed ?? current.aiSpeed,
		};
		localStore()?.setItem(PREFS_KEY, JSON.stringify(next));
	} catch {
		// Best-effort: the toggle still works for this session.
	}
}

export function loadMuted(): boolean {
	return readPrefs().muted;
}

export function writeMuted(muted: boolean): void {
	patchPrefs({ muted });
}

export function loadGraphicsMode(): GraphicsMode | null {
	return readPrefs().graphics;
}

export function writeGraphicsMode(mode: GraphicsMode): void {
	patchPrefs({ graphics: mode });
}

export function loadAiSpeed(): AiSpeedId {
	return readPrefs().aiSpeed;
}

export function writeAiSpeed(speed: AiSpeedId): void {
	patchPrefs({ aiSpeed: speed });
}
