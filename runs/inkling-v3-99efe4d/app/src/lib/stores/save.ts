/**
 * Save / resume — localStorage persistence for the active match.
 *
 * The store writes a SavePayload after every transition; on reload the
 * payload is validated (lightweight but total) and either restored or
 * discarded — never partially applied, never crashes gameplay.
 *
 * Pure/store-boundary module: never touches the DOM directly; a `storage`
 * argument is accepted for tests. All failures are swallowed — persistence
 * can never crash the game.
 */

import type { SeatConfig } from "$lib/engine/ai";
import { isValidSeats } from "$lib/engine/ai";
import type {
	GameState,
	LastCard,
	MoveRecord,
	PlayerState,
	SpaceOwnership,
} from "$lib/engine/types";

export const SAVE_KEY = "space-monopoly:game-save";
export const SAVE_VERSION = 2;

/**
 * A v1 payload — Milestone 4's schema. Legacy saves are migrated losslessly
 * in memory (all seats default to Human) rather than discarded.
 */
export interface V1SavePayload {
	saveVersion: 1;
	savedAt: number;
	seed: number;
	rngState: RngState;
	state: GameState;
	playerColors: string[];
	playerIcons: string[];
}

export interface RngState {
	/** Divergence-safe uint32 counters (mulberry32 `a`) for the three streams. */
	dice: number;
	cards: number;
	quickStart: number;
}

export interface SavePayload {
	saveVersion: 2;
	/** Wall-clock timestamp of the write — telemetry/UI copy only, never engine input. */
	savedAt: number;
	/** Effective match seed used at match start (replay seam). */
	seed: number;
	rngState: RngState;
	state: GameState;
	playerColors: string[];
	playerIcons: string[];
	/** Seat controller meta (Human / AI Pilot) — view-layer, never engine state. */
	seats: SeatConfig[];
}

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function defaultStorage(): StorageLike | undefined {
	try {
		const storage = globalThis.localStorage;
		return storage ?? undefined;
	} catch {
		return undefined;
	}
}

/** Write the payload. Never throws (quota/private-mode/unavailable → silent). */
export function writeSave(payload: SavePayload, storage?: StorageLike): void {
	const target = storage ?? defaultStorage();
	if (!target) return;
	try {
		target.setItem(SAVE_KEY, JSON.stringify(payload));
	} catch {
		// Swallow — persistence is best-effort.
	}
}

/** Validate + clear. Returns null when the payload is unusable. */
export function clearSave(storage?: StorageLike): void {
	const target = storage ?? defaultStorage();
	if (!target) return;
	try {
		target.removeItem(SAVE_KEY);
	} catch {
		// Swallow.
	}
}

/** Read + validate. Clears the key on any failure — never partially restores. */
export function loadSave(storage?: StorageLike): SavePayload | null {
	const target = storage ?? defaultStorage();
	if (!target) return null;
	let raw: string | null;
	try {
		raw = target.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (!raw) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		// Malformed JSON — fall through to the clear.
		parsed = undefined;
	}
	if (isRecord(parsed) && parsed.saveVersion === SAVE_VERSION && isValidPayload(parsed)) {
		return parsed as SavePayload;
	}
	// v1 legacy saves — migrate losslessly (seats default to Human).
	if (isRecord(parsed) && parsed.saveVersion === 1) {
		if (isValidV1Payload(parsed)) return migrateV1Payload(parsed);
	}
	try {
		target.removeItem(SAVE_KEY);
	} catch {
		// Swallow.
	}
	return null;
}

/**
 * Migrate a v1 save (M4 schema, no seat fields) into the current v2 payload.
 * Every player defaults to a Human seat — no ownership or progress is lost.
 */
export function migrateV1Payload(payload: V1SavePayload): SavePayload {
	const players = payload.state.players.length;
	return {
		saveVersion: SAVE_VERSION,
		savedAt: payload.savedAt,
		seed: payload.seed,
		rngState: { ...payload.rngState },
		state: payload.state,
		playerColors: [...payload.playerColors],
		playerIcons: [...payload.playerIcons],
		seats: Array.from({ length: players }, () => ({ kind: "human" as const })),
	};
}

/* ── Validation ── */

function isIntIn(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlayer(value: unknown): value is PlayerState {
	if (!isRecord(value)) return false;
	return (
		isIntIn(value.id, 0, 3) &&
		typeof value.name === "string" &&
		value.name.length <= 32 &&
		isIntIn(value.position, 0, 27) &&
		typeof value.credits === "number" &&
		Number.isFinite(value.credits) &&
		value.credits >= 0 &&
		typeof value.inBlackHole === "boolean" &&
		isIntIn(value.blackHoleTurns, 0, 99) &&
		typeof value.bankrupt === "boolean" &&
		isIntIn(value.escapeThrusters, 0, 99)
	);
}

function isMoveRecord(value: unknown): value is MoveRecord {
	if (!isRecord(value)) return false;
	if (!isIntIn(value.player, 0, 3)) return false;
	if (!isIntIn(value.from, 0, 27) || !isIntIn(value.to, 0, 27)) return false;
	if (!isIntIn(value.landedOn, 0, 27)) return false;
	if (!Array.isArray(value.path)) return false;
	if (value.path.some((p) => !isIntIn(p, 0, 27))) return false;
	if (!isIntIn(value.earthCredits, 0, 1_000_000)) return false;
	if (!isIntIn(value.roll, 0, 12)) return false;
	if (
		value.dice !== null &&
		!(
			Array.isArray(value.dice) &&
			value.dice.length === 2 &&
			value.dice.every((d) => isIntIn(d, 1, 6))
		)
	)
		return false;
	if (typeof value.warped !== "boolean" || typeof value.trapped !== "boolean") return false;
	return true;
}

function isOwnership(value: unknown, players: number): value is Record<number, SpaceOwnership> {
	if (!isRecord(value)) return false;
	for (const [key, record] of Object.entries(value)) {
		const index = Number(key);
		if (!Number.isInteger(index) || index < 0 || index > 27) return false;
		if (!isRecord(record)) return false;
		if (!isIntIn(record.ownerId, 0, players - 1)) return false;
		if (!isIntIn(record.outposts, 0, 3)) return false;
		if (typeof record.starbase !== "boolean") return false;
	}
	return true;
}

function isLogEntry(value: unknown): boolean {
	return isRecord(value) && Number.isInteger(value.id) && typeof value.text === "string";
}

function isDeckState(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (!Array.isArray(value.deck) || !Array.isArray(value.discard)) return false;
	if (!value.deck.every((i) => Number.isInteger(i) && i >= 0 && i < 14)) return false;
	if (!value.discard.every((i) => Number.isInteger(i) && i >= 0 && i < 14)) return false;
	return typeof value.shuffled === "boolean";
}

function isCardsState(value: unknown): boolean {
	if (!isRecord(value)) return false;
	return isDeckState(value.anomaly) && isDeckState(value.transmission);
}

function isLastCard(value: unknown, players: number): value is LastCard {
	if (!isRecord(value)) return false;
	if (!isIntIn(value.player, 0, players - 1)) return false;
	const card = value.card;
	if (!isRecord(card)) return false;
	if (typeof card.id !== "string" || card.id.length === 0) return false;
	if (card.deck !== "anomaly" && card.deck !== "transmission") return false;
	return isRecord(card.effect) && typeof card.effect.kind === "string";
}

function isGameState(value: unknown): value is GameState {
	if (!isRecord(value)) return false;
	if (value.version !== 3) return false;
	if (!Array.isArray(value.players) || value.players.length < 2 || value.players.length > 4)
		return false;
	const players = value.players;
	for (let i = 0; i < players.length; i++) {
		if (!isPlayer(players[i])) return false;
		if (players[i].id !== i) return false;
	}
	const playerCount = players.length;
	if (!isIntIn(value.currentPlayerIndex, 0, playerCount - 1)) return false;
	if (
		value.dice !== null &&
		!(
			isRecord(value.dice) &&
			Number.isInteger(value.dice.first) &&
			Number.isInteger(value.dice.second) &&
			Number.isInteger(value.dice.total)
		)
	)
		return false;
	if (value.lastMove !== null && !isMoveRecord(value.lastMove)) return false;
	if (!isOwnership(value.ownership, playerCount)) return false;
	if (value.winnerIndex !== null && !isIntIn(value.winnerIndex, 0, playerCount - 1)) return false;
	if (!Array.isArray(value.log) || value.log.length > 12) return false;
	let lastId = -1;
	for (const entry of value.log) {
		if (!isLogEntry(entry)) return false;
		if (entry.id <= lastId) return false;
		lastId = entry.id;
	}
	if (!isIntIn(value.logSeq, 1, 1_000_000)) return false;
	if (value.log.length > 0 && value.logSeq < lastId + 1) return false;
	if (!isCardsState(value.cards)) return false;
	if (!isIntIn(value.round, 1, 1_000_000)) return false;
	const modifiers = value.modifiers;
	if (!isRecord(modifiers)) return false;
	if (typeof modifiers.quickStart !== "boolean") return false;
	if (typeof modifiers.turnLimit !== "boolean") return false;
	if (typeof modifiers.hostileTakeover !== "boolean") return false;
	if (value.lastCard !== null && !isLastCard(value.lastCard, playerCount)) return false;
	return true;
}

function isRngState(value: unknown): value is RngState {
	if (!isRecord(value)) return false;
	return (
		isIntIn(value.dice, 0, 0xffffffff) &&
		isIntIn(value.cards, 0, 0xffffffff) &&
		isIntIn(value.quickStart, 0, 0xffffffff)
	);
}

function isMetaMeta(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		(value.length === 0 || (value.length >= 2 && value.length <= 4)) &&
		value.every((v) => typeof v === "string" && v.length <= 64)
	);
}

/** Shared shape check used by both the v1 and v2 paths (version checked separately). */
function isCoreMeta(value: Record<string, unknown>): value is Record<string, unknown> & {
	savedAt: number;
	seed: number;
	rngState: RngState;
	state: GameState;
	playerColors: string[];
	playerIcons: string[];
} {
	if (typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt)) return false;
	if (!isIntIn(value.seed, 0, 0xffffffff)) return false;
	if (!isRngState(value.rngState)) return false;
	if (!isGameState(value.state)) return false;
	if (!isMetaMeta(value.playerColors)) return false;
	if (!isMetaMeta(value.playerIcons)) return false;
	// Meta arrays must cover the players, when present.
	const players = (value.state as GameState).players.length;
	if (value.playerColors.length !== 0 && value.playerColors.length !== players) return false;
	if (value.playerIcons.length !== 0 && value.playerIcons.length !== players) return false;
	return true;
}

/** v2 validation — total: every field present and well-shaped. */
export function isValidPayload(value: unknown): value is SavePayload {
	if (!isRecord(value)) return false;
	if (value.saveVersion !== SAVE_VERSION) return false;
	if (!isCoreMeta(value)) return false;
	return isValidSeats(value.seats, value.state.players.length);
}

/** v1 validation — legacy shape (no seat fields), version checked separately. */
function isValidV1Payload(value: unknown): value is V1SavePayload {
	if (!isRecord(value)) return false;
	if (value.saveVersion !== 1) return false;
	return isCoreMeta(value);
}
