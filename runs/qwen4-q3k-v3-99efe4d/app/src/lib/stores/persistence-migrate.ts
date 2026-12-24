import type { AiProfile, SeatController } from "$lib/engine/types";
import {
	LEGACY_SAVE_KEY,
	LEGACY_V2_KEY,
	SAVE_KEY,
	SAVE_VERSION,
	type SaveEnvelope,
	type StorageLike,
} from "./persistence-schema";
import { validateEnvelope } from "./persistence-validate";

/**
 * Milestone 4/6/7 persistence — the save lifecycle: load, migrate (v1→v3,
 * v2→v3), write, and clear. Split out of the persistence hub so the migration
 * and I/O logic stays a cohesive unit. Storage is injected as a `StorageLike`
 * and every access is try/catch'd (private-mode browsers throw on access).
 *
 * Dependency direction: schema ← validate ← this module ← `persistence.ts`
 * hub. Nothing here imports the hub, so the validate/migrate split cannot
 * form the circular import a naive extraction would create (RFC review M8).
 */

/**
 * Lossless v2 → v3 migration (Milestone 7). Validates the payload against the
 * v2 shape, re-stamps `v: 3`, and injects the negotiation fields — a v2 save
 * could never contain mid-auction or mid-trade state, so both default to
 * null. Everything else (seats, state, prompt, log) passes through untouched.
 * Returns null for anything corrupt, truncated, or from a future version.
 */
export function migrateSaveV2(raw: unknown): SaveEnvelope | null {
	const envelope = validateEnvelope(raw, 2);
	if (envelope === null) return null;
	return {
		...envelope,
		v: SAVE_VERSION,
		state: { ...envelope.state, auction: null, pendingTrade: null },
	};
}

/**
 * Lossless v1 → v3 migration (Milestone 7), chained through the v2 step:
 * validates the legacy v1 shape, injects seat metadata (every legacy seat
 * defaults to **Human**, Conservative profile carried as inert data), then
 * rides `migrateSaveV2` into v3. Match state, prompt, log, names, ships, and
 * modifiers pass through untouched. Returns null for anything corrupt,
 * truncated, or from a future version.
 */
export function migrateSaveV1(raw: unknown): SaveEnvelope | null {
	const envelope = validateEnvelope(raw, 1);
	if (envelope === null) return null;
	const count = envelope.playerCount;
	const controllers: SeatController[] = [];
	const aiProfiles: AiProfile[] = [];
	for (let i = 0; i < count; i++) {
		controllers.push("human");
		aiProfiles.push("conservative");
	}
	const startOptions =
		envelope.startOptions === null ? null : { ...envelope.startOptions, controllers, aiProfiles };
	// v1 → v2 (seat metadata), then v2 → v3 (negotiation fields).
	const asV2 = { ...envelope, v: 2, startOptions } as unknown as SaveEnvelope;
	return migrateSaveV2(asV2);
}

/** Reads + validates the save under `key`; corrupt payloads are dropped. */
function readValid(storage: StorageLike, key: string, version: number): SaveEnvelope | null {
	let text: string | null;
	try {
		text = storage.getItem(key);
	} catch {
		return null;
	}
	if (text === null) return null;
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		try {
			storage.removeItem(key);
		} catch {
			/* Best-effort cleanup. */
		}
		return null;
	}
	const envelope = validateEnvelope(raw, version);
	if (envelope === null) {
		try {
			storage.removeItem(key);
		} catch {
			/* Best-effort cleanup. */
		}
		return null;
	}
	return envelope;
}

/** Removes a legacy key without ever throwing (best-effort cleanup). */
function removeQuiet(storage: StorageLike, key: string): void {
	try {
		storage.removeItem(key);
	} catch {
		/* Best-effort cleanup. */
	}
}

/**
 * Migrates a legacy payload losslessly into v3, re-writes it under the v3
 * key, and removes the legacy key — so the keys never coexist and a corrupt
 * legacy payload cannot re-fail on every load. Null when nothing valid sat
 * under the key.
 */
function migrateLegacy(
	storage: StorageLike,
	legacyKey: string,
	migrate: (raw: unknown) => SaveEnvelope | null,
): SaveEnvelope | null {
	const migrated = migrate(readRaw(storage, legacyKey));
	if (migrated !== null) {
		writeSave(storage, migrated);
		removeQuiet(storage, legacyKey);
		return migrated;
	}
	// Corrupt/truncated/future legacy payload: drop it for good.
	removeQuiet(storage, legacyKey);
	return null;
}

/**
 * Loads the save: v3 first; on a miss (or a corrupt v3) the v2 key is
 * migrated losslessly into v3, then the v1 key the same way (chained through
 * the v2 step). A valid v3 save supersedes and clears both legacy keys.
 * Corrupt/truncated/future-version payloads still drop silently.
 */
export function loadSave(storage: StorageLike | null): SaveEnvelope | null {
	if (storage === null) return null;
	const current = readValid(storage, SAVE_KEY, SAVE_VERSION);
	if (current !== null) {
		// A valid v3 save supersedes any stale legacy keys.
		removeQuiet(storage, LEGACY_V2_KEY);
		removeQuiet(storage, LEGACY_SAVE_KEY);
		return current;
	}
	const fromV2 = migrateLegacy(storage, LEGACY_V2_KEY, migrateSaveV2);
	if (fromV2 !== null) {
		removeQuiet(storage, LEGACY_SAVE_KEY);
		return fromV2;
	}
	return migrateLegacy(storage, LEGACY_SAVE_KEY, migrateSaveV1);
}

/** Parses the raw JSON under `key` (null when absent or unparseable). */
function readRaw(storage: StorageLike, key: string): unknown {
	let text: string | null;
	try {
		text = storage.getItem(key);
	} catch {
		return null;
	}
	if (text === null) return null;
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/**
 * Persists an envelope after validating it — the store can never write a
 * shape a later resume would crash on (e.g. a `?setup=` seam seed gone bad).
 * Returns false when nothing was written.
 */
export function writeSave(storage: StorageLike | null, envelope: SaveEnvelope): boolean {
	if (storage === null) return false;
	if (validateEnvelope(envelope) === null) {
		clearSave(storage);
		return false;
	}
	try {
		storage.setItem(SAVE_KEY, JSON.stringify(envelope));
		return true;
	} catch {
		return false;
	}
}

/** Removes the save (victory, quit, Start New Game, corrupt payload). */
export function clearSave(storage: StorageLike | null): void {
	if (storage === null) return;
	try {
		storage.removeItem(SAVE_KEY);
	} catch {
		/* Nothing recoverable — a failed clear just means no resume offer. */
	}
}
