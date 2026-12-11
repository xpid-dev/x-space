/**
 * localStorage persistence for Space Monopoly game states.
 * Pure TypeScript — no Svelte imports — so it can be unit-tested headlessly
 * with an injected storage adapter.
 *
 * Saves are wrapped in an envelope carrying an explicit schema version so
 * future engine changes can gracefully discard incompatible payloads instead
 * of crashing or restoring a malformed game.
 */

import type { GameState } from "$lib/engine/types";

/** Storage key for the auto-saved match. */
export const SAVE_KEY = "space-monopoly:save";

/** Bump when the GameState shape changes in a breaking way. */
export const SAVE_SCHEMA_VERSION = 1;

/** The on-disk (localStorage) shape of an auto-save. */
export interface SaveEnvelope {
	readonly schema: number;
	/** ISO timestamp of when the save was written (display only). */
	readonly savedAt: string;
	readonly state: GameState;
}

/** Minimal storage adapter (satisfied by `window.localStorage`). */
export interface SaveStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** Result of a load attempt: the restored state, or why nothing was restored. */
export type LoadResult =
	| { status: "restored"; state: GameState }
	| { status: "empty" }
	| { status: "corrupt"; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): boolean {
	return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

/**
 * Structural validation of a deserialized GameState. Deliberately checks
 * every field the engine relies on so corrupt or hand-edited saves are
 * rejected instead of crashing mid-match.
 */
export function isValidGameState(value: unknown): value is GameState {
	if (!isRecord(value)) return false;
	if (value.playerCount !== 2 && value.playerCount !== 3 && value.playerCount !== 4) {
		return false;
	}
	if (!Array.isArray(value.players) || value.players.length !== value.playerCount) return false;
	for (const player of value.players) {
		if (!isRecord(player)) return false;
		if (
			!isFiniteNumber(player.id) ||
			typeof player.name !== "string" ||
			typeof player.color !== "string" ||
			typeof player.icon !== "string" ||
			!isFiniteNumber(player.position) ||
			!isFiniteNumber(player.credits) ||
			typeof player.inBlackHole !== "boolean" ||
			typeof player.bankrupt !== "boolean" ||
			!isStringArray(player.cards)
		) {
			return false;
		}
	}
	if (!isFiniteNumber(value.currentPlayerIndex)) return false;
	if (!isFiniteNumber(value.turnNumber)) return false;
	if (value.phase !== "roll" && value.phase !== "end") return false;
	if (!Array.isArray(value.log) || !value.log.every((entry) => typeof entry === "string")) {
		return false;
	}
	if (!isRecord(value.ownership)) return false;
	for (const record of Object.values(value.ownership)) {
		if (!isRecord(record)) return false;
		if (
			!isFiniteNumber(record.owner) ||
			typeof record.mortgaged !== "boolean" ||
			!isFiniteNumber(record.outposts) ||
			typeof record.starbase !== "boolean"
		) {
			return false;
		}
	}
	if (value.pending !== null) {
		if (!isRecord(value.pending) || typeof value.pending.kind !== "string") return false;
		if (!isFiniteNumber(value.pending.spaceIndex)) return false;
	}
	if (value.winner !== null && !isFiniteNumber(value.winner)) return false;
	if (!isRecord(value.speed)) return false;
	if (
		typeof value.speed.quickStart !== "boolean" ||
		typeof value.speed.turnLimit !== "boolean" ||
		typeof value.speed.hostileTakeover !== "boolean"
	) {
		return false;
	}
	if (!isRecord(value.decks)) return false;
	for (const deck of ["anomaly", "transmission"]) {
		const pile = (value.decks as Record<string, unknown>)[deck];
		if (!isRecord(pile) || !isStringArray(pile.drawPile) || !isStringArray(pile.discardPile)) {
			return false;
		}
	}
	return true;
}

/** Parse and validate a raw save payload; returns null when unusable. */
function parseEnvelope(raw: string): SaveEnvelope | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(parsed)) return null;
	if (parsed.schema !== SAVE_SCHEMA_VERSION) return null;
	if (!isValidGameState(parsed.state)) return null;
	return parsed as unknown as SaveEnvelope;
}

/**
 * Serialize and persist the current game state. Returns false (and never
 * throws) when storage is unavailable or full, so gameplay is unaffected.
 */
export function saveGame(storage: SaveStorage, state: GameState, savedAt?: string): boolean {
	try {
		const envelope: SaveEnvelope = {
			schema: SAVE_SCHEMA_VERSION,
			savedAt: savedAt ?? new Date().toISOString(),
			state,
		};
		storage.setItem(SAVE_KEY, JSON.stringify(envelope));
		return true;
	} catch {
		return false;
	}
}

/**
 * Load the auto-save. Never throws: corrupt JSON or a schema-version
 * mismatch removes the bad entry and reports `"corrupt"`, a missing entry
 * reports `"empty"`, and a valid payload reports `"restored"`.
 */
export function loadGame(storage: SaveStorage): LoadResult {
	let raw: string | null;
	try {
		raw = storage.getItem(SAVE_KEY);
	} catch {
		return { status: "empty" };
	}
	if (raw === null) return { status: "empty" };
	const envelope = parseEnvelope(raw);
	if (envelope === null) {
		try {
			storage.removeItem(SAVE_KEY);
		} catch {
			// Ignore removal failures; the next save will overwrite the entry.
		}
		return {
			status: "corrupt",
			reason: "Save payload is corrupt or from an incompatible version.",
		};
	}
	return { status: "restored", state: envelope.state };
}

/** Remove any stored save (used by "Start New Game" and after corruption UX). */
export function clearSave(storage: SaveStorage): void {
	try {
		storage.removeItem(SAVE_KEY);
	} catch {
		// Storage unavailable — nothing to clear.
	}
}
