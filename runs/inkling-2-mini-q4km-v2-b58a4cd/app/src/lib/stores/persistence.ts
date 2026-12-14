/**
 * Space Monopoly — localStorage persistence for in-progress matches.
 *
 * Every engine transition (and its UI-driven settle state) is serialized to
 * localStorage so a refresh or closed browser can resume the exact match.
 * Saves carry an explicit schema version; corrupt, unparseable, or
 * incompatible saves are discarded silently — the app never crashes on a
 * stale or hand-edited payload.
 */

import { SPACE_BY_INDEX } from "$lib/engine/board";
import type { GameState, PlayerState, PropertyState } from "$lib/engine/types";
import { BOARD_SIZE, DEFAULT_PLAYER_COLORS, DEFAULT_SHIP_ICON } from "$lib/engine/types";

/** Namespaced key — bumped by future schema changes rather than overwritten. */
export const SAVE_KEY = "space-monopoly:save";

/** Schema version of the persisted envelope. Incompatible versions are discarded. */
export const SAVE_VERSION = 1;

interface SaveEnvelope {
	version: number;
	savedAt: string;
	state: unknown;
}

const finiteNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function isPropertyState(value: unknown): value is PropertyState {
	if (typeof value !== "object" || value === null) return false;
	const rec = value as Record<string, unknown>;
	const { ownerId, outposts, starbase } = rec;
	return (
		(ownerId === null || finiteNumber(ownerId)) &&
		finiteNumber(outposts) &&
		(outposts as number) >= 0 &&
		(outposts as number) <= 3 &&
		typeof starbase === "boolean"
	);
}

function isValidPlayer(value: unknown): value is PlayerState {
	if (typeof value !== "object" || value === null) return false;
	const p = value as Record<string, unknown>;
	return (
		finiteNumber(p.id) &&
		typeof p.name === "string" &&
		typeof p.color === "string" &&
		typeof p.icon === "string" &&
		finiteNumber(p.position) &&
		(p.position as number) >= 0 &&
		(p.position as number) < BOARD_SIZE &&
		finiteNumber(p.credits) &&
		typeof p.inBlackHole === "boolean" &&
		typeof p.blackHoleTurns === "number" &&
		typeof p.bankrupt === "boolean" &&
		Array.isArray(p.keepCards) &&
		(p.keepCards as unknown[]).every((c) => typeof c === "string")
	);
}

function isValidGameState(value: unknown): value is GameState {
	if (typeof value !== "object" || value === null) return false;
	const s = value as Record<string, unknown>;
	const playerCount = s.playerCount;
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) return false;
	if (!Array.isArray(s.players) || s.players.length !== playerCount) return false;
	if (!s.players.every(isValidPlayer)) return false;
	// Players must be in id order (player index in the array === id).
	for (let i = 0; i < s.players.length; i++) {
		if ((s.players[i] as PlayerState).id !== i) return false;
	}
	if (
		!finiteNumber(s.currentPlayerIndex) ||
		(s.currentPlayerIndex as number) < 0 ||
		(s.currentPlayerIndex as number) >= playerCount
	)
		return false;
	if (!finiteNumber(s.turnNumber) || !finiteNumber(s.roundNumber)) return false;
	if (typeof s.rolledThisTurn !== "boolean") return false;
	// Properties — every purchasable space must have a well-formed record;
	// unknown entries are ignored (forward-compatible).
	if (typeof s.properties !== "object" || s.properties === null) return false;
	const props = s.properties as Record<string, unknown>;
	for (const space of SPACE_BY_INDEX) {
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		const rec = props[String(space.id)];
		if (!isPropertyState(rec)) return false;
	}
	// Decks must have present-but-possibly-empty arrays (never trusted to be valid cards).
	if (typeof s.decks !== "object" || s.decks === null) return false;
	const decks = s.decks as Record<string, unknown>;
	for (const deckName of ["cosmic-anomaly", "subspace-transmission"]) {
		const d = decks[deckName] as Record<string, unknown> | undefined;
		if (!d || !Array.isArray(d.deck) || !Array.isArray(d.discard)) return false;
	}
	if (!Array.isArray(s.log)) return false;
	// Arrays of pending decisions must be null or well-formed plain objects.
	for (const key of [
		"pendingPurchase",
		"pendingUpgrade",
		"pendingLiquidation",
		"pendingTakeover",
		"pendingCard",
	]) {
		const v = s[key];
		if (v !== null && (typeof v !== "object" || v === null)) return false;
	}
	if (s.victory !== null && (typeof s.victory !== "object" || s.victory === null)) return false;
	return true;
}

/** Pure parse/validate — safe to call from anywhere (including tests). */
export function parseSave(json: string | null): GameState | null {
	if (!json) return null;
	let envelope: unknown;
	try {
		envelope = JSON.parse(json);
	} catch {
		return null;
	}
	if (typeof envelope !== "object" || envelope === null) return null;
	const env = envelope as Record<string, unknown>;
	if (env.version !== SAVE_VERSION) return null;
	if (typeof env.savedAt !== "string") return null;
	if (!isValidGameState(env.state)) return null;
	// Normalize player fields that might carry legacy values.
	const state = env.state as GameState;
	state.players = state.players.map((p) => ({
		...p,
		color: p.color || DEFAULT_PLAYER_COLORS[p.id % DEFAULT_PLAYER_COLORS.length],
		icon: p.icon || DEFAULT_SHIP_ICON,
	}));
	return state;
}

function storage(): Storage | null {
	try {
		if (typeof window === "undefined" || !window.localStorage) return null;
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Persist the current in-progress match. Overwrites any older save. */
export function saveGame(state: GameState): void {
	const store = storage();
	if (!store) return;
	try {
		const envelope: SaveEnvelope = {
			version: SAVE_VERSION,
			savedAt: new Date().toISOString(),
			state: structuredClone(state),
		};
		store.setItem(SAVE_KEY, JSON.stringify(envelope));
	} catch {
		// Quota / serialization failures are non-fatal — the game keeps running.
	}
}

/** Load and validate the saved match, or null when there is no valid save. */
export function loadGame(): GameState | null {
	const store = storage();
	if (!store) return null;
	let raw: string | null = null;
	try {
		raw = store.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	const state = parseSave(raw);
	if (raw && !state) {
		// Corrupt / incompatible payload — drop it so the app starts clean.
		clearSave();
	}
	return state;
}

/** Remove any saved match (new game, discard, victory). */
export function clearSave(): void {
	const store = storage();
	if (!store) return;
	try {
		store.removeItem(SAVE_KEY);
	} catch {
		// Ignore — nothing to do.
	}
}
