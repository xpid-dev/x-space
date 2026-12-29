import type { GameState } from "$lib/engine/types";
import { migrateV1State, migrateV2State } from "./migration";
import { defaultStorage, type FullStorage } from "./storage";
import { validateSavedState } from "./validate-state";
import { isRecord } from "./validation-helpers";

export { validateSavedState } from "./validate-state";

/** Explicit schema version: incompatible saves are discarded, never migrated silently. */
export const SAVE_VERSION = 3;
export const SAVE_KEY = "xspace.save.v3";
export const V2_SAVE_VERSION = 2;
export const V2_SAVE_KEY = "xspace.save.v2";
export const LEGACY_SAVE_VERSION = 1;
export const LEGACY_SAVE_KEY = "xspace.save.v1";

export type SaveLoadResult =
	| { status: "none" }
	| { status: "corrupt" }
	| { status: "ok"; state: GameState };

type StorageLike = FullStorage;

function writeSave(storage: StorageLike, state: GameState): boolean {
	try {
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }),
		);
		return true;
	} catch {
		return false;
	}
}

export function saveGame(
	state: GameState,
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage || !writeSave(storage, state)) return false;
	// Every successful v3 save supersedes any legacy v1/v2 save.
	discardLegacy(storage);
	return true;
}

export function loadSavedGame(storage: StorageLike | null = defaultStorage()): SaveLoadResult {
	if (!storage) return { status: "none" };
	let raw: string | null;
	try {
		raw = storage.getItem(SAVE_KEY);
	} catch {
		return { status: "none" };
	}
	if (raw !== null) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch {
			discard(storage);
			return { status: "corrupt" };
		}
		if (!isRecord(parsed) || parsed.version !== SAVE_VERSION) {
			// A corrupt/future v3 save discards ALL keys: falling back to
			// a stale v1/v2 save would resurrect a superseded match.
			discard(storage);
			return { status: "corrupt" };
		}
		const state = validateSafely(parsed.state);
		if (!state) {
			discard(storage);
			return { status: "corrupt" };
		}
		discardLegacy(storage);
		return { status: "ok", state };
	}
	// No v3 save: try a v2 save and migrate it losslessly to v3.
	const v2 = readEnvelope(storage, V2_SAVE_KEY);
	if (v2.status === "present") {
		if (v2.version !== V2_SAVE_VERSION) {
			discard(storage);
			return { status: "corrupt" };
		}
		const migrated = migrateV2State(v2.state);
		const state = migrated ? validateSafely(migrated) : null;
		if (!state) {
			discard(storage);
			return { status: "corrupt" };
		}
		writeSave(storage, state);
		discardLegacy(storage);
		return { status: "ok", state };
	}
	if (v2.status === "corrupt") {
		discard(storage);
		return { status: "corrupt" };
	}
	// No v2 save: try a legacy v1 save and migrate it losslessly (v1 → v2 → v3).
	const legacy = readEnvelope(storage, LEGACY_SAVE_KEY);
	if (legacy.status === "absent") return { status: "none" };
	if (legacy.status === "corrupt" || legacy.version !== LEGACY_SAVE_VERSION) {
		discard(storage);
		return { status: "corrupt" };
	}
	const migrated = migrateV2State(migrateV1State(legacy.state));
	const state = migrated ? validateSafely(migrated) : null;
	if (!state) {
		discard(storage);
		return { status: "corrupt" };
	}
	// Best effort: persist the migrated v3 form and drop the legacy keys.
	// A hostile storage must not turn a successful migration into a failure.
	writeSave(storage, state);
	discardLegacy(storage);
	return { status: "ok", state };
}

type Envelope =
	| { status: "absent" }
	| { status: "corrupt" }
	| { status: "present"; version: unknown; state: unknown };

function readEnvelope(storage: StorageLike, key: string): Envelope {
	let raw: string | null;
	try {
		raw = storage.getItem(key);
	} catch {
		return { status: "absent" };
	}
	if (raw === null) return { status: "absent" };
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return { status: "corrupt" };
	}
	if (!isRecord(parsed)) return { status: "corrupt" };
	return { status: "present", version: parsed.version, state: parsed.state };
}

/**
 * Validation is a boundary parser over untrusted storage: a malformed save
 * must be discarded as corrupt, never crash boot with an uncaught throw.
 */
function validateSafely(value: unknown): GameState | null {
	try {
		return validateSavedState(value);
	} catch {
		return null;
	}
}

export function clearSavedGame(storage: StorageLike | null = defaultStorage()): void {
	if (!storage) return;
	discard(storage);
}

function discard(storage: StorageLike): void {
	discardLegacy(storage);
	try {
		storage.removeItem(SAVE_KEY);
	} catch {
		// Best effort: a stuck corrupt key must never crash the app.
	}
}

function discardLegacy(storage: StorageLike): void {
	for (const key of [LEGACY_SAVE_KEY, V2_SAVE_KEY]) {
		try {
			storage.removeItem(key);
		} catch {
			// Best effort: a stuck legacy key must never crash the app.
		}
	}
}
