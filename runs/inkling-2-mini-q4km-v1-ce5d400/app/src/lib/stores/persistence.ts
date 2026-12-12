/**
 * localStorage persistence for Space Monopoly.
 *
 * The headless GameState is serialized on every transition under an explicit
 * schema-version key. Loads are strictly validated — corrupt JSON, wrong
 * shapes or incompatible versions are discarded instead of crashing the app.
 *
 * All functions are fail-silent so the game never dies because of storage.
 */

import { getSpace } from "$lib/engine/board";
import type { GameState } from "$lib/engine/types";
import { isGalaxy, isProperty } from "$lib/engine/types";

export const SAVE_VERSION = 1;
export const SAVE_KEY = "space-monopoly-save";

export interface GameSavePayload {
	version: number;
	savedAt: string;
	state: GameState;
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min?: number, max?: number): value is number {
	if (typeof value !== "number" || !Number.isInteger(value)) return false;
	if (min !== undefined && value < min) return false;
	if (max !== undefined && value > max) return false;
	return true;
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isValidPlayer(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (!isInt(value.id, 1, 4)) return false;
	if (!isString(value.name)) return false;
	if (!isString(value.color)) return false;
	if (!isString(value.icon)) return false;
	if (!isInt(value.position, 0, 27)) return false;
	if (typeof value.credits !== "number" || !Number.isFinite(value.credits)) return false;
	if (!isBoolean(value.inBlackHole)) return false;
	if (!isInt(value.blackHoleTurns, 0)) return false;
	if (!Array.isArray(value.keptCards) || !value.keptCards.every(isString)) return false;
	if (!isBoolean(value.eliminated)) return false;
	return true;
}

const VALID_KINDS = new Set(["buy", "upgrade", "liquidate", "hostile-takeover", "card"]);

function isValidPending(value: unknown): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (!isString(value.kind) || !VALID_KINDS.has(value.kind)) return false;
	switch (value.kind) {
		case "buy":
		case "upgrade":
			return isInt(value.spaceIndex, 0, 27);
		case "liquidate":
			return (
				isInt(value.spaceIndex, 0, 27) &&
				isInt(value.creditorId, 1, 4) &&
				typeof value.rent === "number" &&
				value.rent >= 0
			);
		case "hostile-takeover":
			return (
				isInt(value.spaceIndex, 0, 27) &&
				isInt(value.sellerId, 1, 4) &&
				typeof value.amount === "number" &&
				value.amount >= 0 &&
				typeof value.rent === "number" &&
				value.rent >= 0
			);
		case "card":
			return (
				isString(value.cardId) && Array.isArray(value.outcome) && value.outcome.every(isString)
			);
		default:
			return false;
	}
}

function isValidProperties(
	value: unknown,
): value is Record<number, { ownerId: number; upgrades: number; mortgaged: boolean }> {
	if (!isRecord(value)) return false;
	for (const [key, own] of Object.entries(value)) {
		if (!/^\d+$/.test(key)) return false;
		const index = Number(key);
		if (index < 0 || index > 27) return false;
		if (!isRecord(own)) return false;
		if (!isInt(own.ownerId, 1, 4)) return false;
		if (!isInt(own.upgrades, 0, 4)) return false;
		if (!isBoolean(own.mortgaged)) return false;
		const space = getSpaceSafe(index);
		if (space && !isProperty(space) && !isGalaxy(space)) return false;
	}
	return true;
}

function getSpaceSafe(index: number) {
	try {
		return getSpace(index);
	} catch {
		return null;
	}
}

function isValidDeck(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (!Array.isArray(value.drawPile) || !value.drawPile.every(isString)) return false;
	if (!Array.isArray(value.discardPile) || !value.discardPile.every(isString)) return false;
	return true;
}

function isValidGameState(value: unknown): value is GameState {
	if (!isRecord(value)) return false;

	// Players & turn pointer
	if (!Array.isArray(value.players)) return false;
	const players = value.players;
	if (players.length < 2 || players.length > 4) return false;
	if (!players.every(isValidPlayer)) return false;
	const playerIds = new Set(players.map((p) => (p as { id: number }).id));
	if (playerIds.size !== players.length) return false;

	if (!isInt(value.currentPlayerIndex, 0, players.length - 1)) return false;
	if (!isInt(value.turn, 1)) return false;

	// Last roll
	if (value.lastRoll !== null) {
		if (!isRecord(value.lastRoll)) return false;
		if (!isInt(value.lastRoll.d1, 1, 6) || !isInt(value.lastRoll.d2, 1, 6)) return false;
	}

	// Log
	if (!Array.isArray(value.log)) return false;
	let maxId = 0;
	for (const entry of value.log) {
		if (!isRecord(entry)) return false;
		if (!isInt(entry.id, 1) || !isString(entry.text)) return false;
		if (entry.id > maxId) maxId = entry.id;
	}
	if (!isInt(value.logSeq, maxId)) return false;

	// Properties (ownership records)
	if (!isValidProperties(value.properties)) return false;
	for (const own of Object.values(value.properties as Record<string, { ownerId: number }>)) {
		if (!playerIds.has(own.ownerId)) return false;
	}

	// Pending interaction
	if (!isValidPending(value.pendingInteraction)) return false;

	// Decks
	if (!isRecord(value.decks)) return false;
	if (!isValidDeck(value.decks["cosmic-anomaly"])) return false;
	if (!isValidDeck(value.decks["subspace-transmission"])) return false;

	// Speed modifiers
	if (!isRecord(value.speedModifiers)) return false;
	if (!isBoolean(value.speedModifiers.quickStart)) return false;
	if (!isBoolean(value.speedModifiers.turnLimit)) return false;
	if (!isBoolean(value.speedModifiers.hostileTakeover)) return false;

	return true;
}

/** Structural guard used by the loader; exported for tests. */
export function validateGameState(value: unknown): value is GameState {
	return isValidGameState(value);
}

/* ------------------------------------------------------------------ */
/* IO                                                                   */
/* ------------------------------------------------------------------ */

export function loadGameSave(): GameState | null {
	if (typeof localStorage === "undefined") return null;
	try {
		const raw = localStorage.getItem(SAVE_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) return null;
		if (parsed.version !== SAVE_VERSION) return null;
		if (!isValidGameState(parsed.state)) return null;
		return parsed.state;
	} catch {
		return null;
	}
}

export function saveGame(state: GameState): void {
	if (typeof localStorage === "undefined") return;
	try {
		const payload: GameSavePayload = {
			version: SAVE_VERSION,
			savedAt: new Date().toISOString(),
			state,
		};
		localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
	} catch {
		// Quota exceeded or serialization failure — never crash the game.
	}
}

export function clearGameSave(): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.removeItem(SAVE_KEY);
	} catch {
		// Ignore — clearing the save is best-effort.
	}
}
