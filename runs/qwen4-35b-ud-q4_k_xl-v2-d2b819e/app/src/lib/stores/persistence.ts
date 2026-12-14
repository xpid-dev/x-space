/**
 * localStorage persistence for `GameState` (Milestone 4).
 *
 * Every engine transition is mirrored to storage behind an explicit schema
 * version key. Saves are validated structurally on load: a corrupt, truncated,
 * or version-incompatible payload is discarded gracefully (the app falls back
 * to a fresh Setup screen) instead of crashing the match.
 *
 * This module is view-layer infrastructure — the engine stays pure. All
 * localStorage access is guarded so the module is safe to import anywhere.
 */
import type { GameState } from "$lib/engine/types";

/** Bump when the serialized shape changes; older saves are discarded. */
export const SAVE_SCHEMA_VERSION = 1;

const SAVE_KEY = `xspace:save:v${SAVE_SCHEMA_VERSION}`;

interface SaveEnvelope {
	readonly version: number;
	readonly savedAt: number;
	readonly state: unknown;
}

function storage(): Storage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null; // Privacy modes can throw on access itself.
	}
}

/** Mirror a settled state to storage. Failures (quota, private mode) are silent. */
export function saveGame(state: GameState): void {
	const store = storage();
	if (!store) return;
	try {
		const envelope: SaveEnvelope = {
			version: SAVE_SCHEMA_VERSION,
			savedAt: Date.now(),
			state,
		};
		store.setItem(SAVE_KEY, JSON.stringify(envelope));
	} catch {
		// A failed mirror must never break the match.
	}
}

/** Drop the persisted match (new game, victory cleanup, corrupt payload). */
export function clearSavedGame(): void {
	try {
		storage()?.removeItem(SAVE_KEY);
	} catch {
		// Nothing sensible to do — the next save simply overwrites.
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumberArray(value: unknown, length?: number): boolean {
	return (
		Array.isArray(value) &&
		value.every((entry) => typeof entry === "number" && Number.isFinite(entry)) &&
		(length === undefined || value.length === length)
	);
}

/** Ownership array: every entry is a player id or `null` (unowned). */
function isOwnerArray(value: unknown, length?: number): boolean {
	return (
		Array.isArray(value) &&
		value.every(
			(entry) => entry === null || (typeof entry === "number" && Number.isInteger(entry)),
		) &&
		(length === undefined || value.length === length)
	);
}

/**
 * Structural validation of an untrusted payload. Deliberately checks every
 * field the view layer and engine touch on resume — one wrong shape and the
 * save is treated as corrupt rather than risking a mid-match crash.
 */
export function validateGameState(value: unknown): GameState | null {
	if (!isRecord(value)) return null;

	const { players, currentPlayerIndex, phase, turn, ownership, modifiers, decks } = value;

	if (!Array.isArray(players) || players.length < 2 || players.length > 4) return null;
	for (const player of players) {
		if (!isRecord(player)) return null;
		if (typeof player.id !== "number" || typeof player.name !== "string") return null;
		if (typeof player.position !== "number" || typeof player.credits !== "number") return null;
		if (typeof player.inBlackHole !== "boolean" || typeof player.bankrupt !== "boolean")
			return null;
		if (typeof player.blackHoleTurns !== "number" || !Array.isArray(player.keptCards)) return null;
	}

	if (
		typeof currentPlayerIndex !== "number" ||
		currentPlayerIndex < 0 ||
		currentPlayerIndex >= players.length
	) {
		return null;
	}
	if (phase !== "roll" && phase !== "end-turn" && phase !== "victory") return null;
	if (typeof turn !== "number" || !Number.isInteger(turn) || turn < 1) return null;

	if (!isRecord(ownership)) return null;
	if (!isOwnerArray(ownership.owner, 28)) return null;
	if (!isNumberArray(ownership.buildings, 28)) return null;
	if (
		!Array.isArray(ownership.mortgaged) ||
		ownership.mortgaged.length !== 28 ||
		!ownership.mortgaged.every((entry) => typeof entry === "boolean")
	) {
		return null;
	}

	if (!isRecord(modifiers)) return null;
	if (
		typeof modifiers.quickStart !== "boolean" ||
		typeof modifiers.turnLimit !== "boolean" ||
		typeof modifiers.hostileTakeover !== "boolean"
	) {
		return null;
	}

	if (!isRecord(decks)) return null;
	for (const deck of ["cosmic-anomaly", "subspace-transmission"]) {
		const pile = decks[deck];
		if (!isRecord(pile) || !isNumberArray(pile.draw) || !isNumberArray(pile.discard)) return null;
	}

	if (typeof value.rngState !== "number" || !Number.isFinite(value.rngState)) return null;
	if (typeof value.logSeq !== "number" || !Number.isFinite(value.logSeq)) return null;
	if (!Array.isArray(value.log)) return null;
	if (value.winner !== null && typeof value.winner !== "number") return null;
	if (
		value.victoryBy !== null &&
		value.victoryBy !== "elimination" &&
		value.victoryBy !== "net-worth"
	) {
		return null;
	}

	// Pending decisions: either null or a well-formed discriminated union.
	const pending = value.pending;
	if (pending !== null) {
		if (!isRecord(pending) || typeof pending.kind !== "string") return null;
		switch (pending.kind) {
			case "buy":
			case "upgrade":
			case "takeover":
				if (typeof pending.space !== "number") return null;
				if (pending.kind === "buy" && typeof pending.price !== "number") return null;
				if (pending.kind === "takeover" && typeof pending.price !== "number") return null;
				break;
			case "card":
				if (pending.deck !== "cosmic-anomaly" && pending.deck !== "subspace-transmission")
					return null;
				if (!isRecord(pending.card) || typeof pending.card.id !== "number") return null;
				break;
			case "liquidate":
				if (typeof pending.debt !== "number") return null;
				if (pending.creditor !== null && typeof pending.creditor !== "number") return null;
				if (pending.reason !== "rent" && pending.reason !== "card") return null;
				break;
			default:
				return null;
		}
	}

	return value as unknown as GameState;
}

/**
 * Load and validate the persisted match. Returns `null` — after clearing the
 * corrupt payload — when there is nothing resumable.
 */
export function loadSavedGame(): GameState | null {
	const store = storage();
	if (!store) return null;
	let raw: string | null = null;
	try {
		raw = store.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;

	let envelope: unknown;
	try {
		envelope = JSON.parse(raw);
	} catch {
		clearSavedGame(); // Corrupt JSON — discard and fall through to a fresh setup.
		return null;
	}

	if (!isRecord(envelope) || envelope.version !== SAVE_SCHEMA_VERSION) {
		clearSavedGame(); // Incompatible schema — gracefully reset.
		return null;
	}

	const state = validateGameState(envelope.state);
	if (state === null) {
		clearSavedGame();
		return null;
	}
	return state;
}
