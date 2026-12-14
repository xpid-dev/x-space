import { BOARD_SIZE } from "$lib/engine/board";
import { isCardId } from "$lib/engine/cards";
import {
	type CardDeckId,
	type CardId,
	type DiceRoll,
	type GameModifiers,
	type GameState,
	type MoveSummary,
	type PendingAction,
	type GameState as PersistedState,
	type PlayerSetup,
	SHIP_ICON_IDS,
	type ShipIconId,
} from "$lib/engine/types";

/** Storage key includes the schema version so incompatible payloads never collide. */
export const SAVE_STORAGE_KEY = "space-monopoly:save:v1";
export const SAVE_VERSION = 1;

export type SaveTone = "info" | "grant" | "warp" | "danger" | "success" | "rent" | "purchase";

export interface SavedLogEntry {
	readonly id: number;
	readonly text: string;
	readonly tone: SaveTone;
}

export interface SavedConfig {
	readonly playerCount: 2 | 3 | 4;
	readonly players?: readonly PlayerSetup[];
	readonly modifiers?: Partial<GameModifiers>;
}

export interface PersistedGame {
	readonly version: typeof SAVE_VERSION;
	readonly savedAt: number;
	readonly config: SavedConfig;
	readonly state: PersistedState;
	readonly entries: readonly SavedLogEntry[];
	readonly headline: string;
	readonly headlineTone: SaveTone;
	readonly logId: number;
}

export interface SaveStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

const TONES: readonly SaveTone[] = [
	"info",
	"grant",
	"warp",
	"danger",
	"success",
	"rent",
	"purchase",
];
const DECK_IDS: readonly CardDeckId[] = ["cosmic-anomaly", "subspace-transmission"];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isFiniteNumber(value: unknown, min = 0): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= min;
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isTone(value: unknown): value is SaveTone {
	return typeof value === "string" && (TONES as readonly string[]).includes(value);
}

function isShipIcon(value: unknown): value is ShipIconId {
	return typeof value === "string" && (SHIP_ICON_IDS as readonly string[]).includes(value);
}

function isCardIdValue(value: unknown): value is CardId {
	return typeof value === "string" && isCardId(value);
}

function isPlayerId(value: unknown, playerCount: number): value is number {
	return isInt(value, 0, playerCount - 1);
}

function isSpaceIndex(value: unknown): value is number {
	return isInt(value, 0, BOARD_SIZE - 1);
}

function isDiceRoll(value: unknown): value is DiceRoll {
	return (
		Array.isArray(value) && value.length === 2 && isInt(value[0], 1, 6) && isInt(value[1], 1, 6)
	);
}

function isGameModifiers(value: unknown): value is GameModifiers {
	return (
		isRecord(value) &&
		isBoolean(value.quickStart) &&
		isBoolean(value.turnLimit) &&
		isBoolean(value.hostileTakeover)
	);
}

function isCardArray(value: unknown): value is CardId[] {
	return Array.isArray(value) && value.every(isCardIdValue);
}

function validatePlayer(value: unknown, index: number): boolean {
	if (!isRecord(value)) return false;
	return (
		value.id === index &&
		isString(value.name) &&
		value.name.trim().length > 0 &&
		isInt(value.colorIndex, 0, 3) &&
		isShipIcon(value.shipIcon) &&
		isFiniteNumber(value.credits) &&
		isSpaceIndex(value.position) &&
		isBoolean(value.inBlackHole) &&
		isInt(value.blackHoleTurns, 0) &&
		isCardArray(value.keptCards) &&
		isBoolean(value.bankrupt)
	);
}

function validateHolding(value: unknown, playerCount: number): boolean {
	if (!isRecord(value)) return false;
	const ownerOk =
		value.ownerId === null ||
		(typeof value.ownerId === "number" && isPlayerId(value.ownerId, playerCount));
	return ownerOk && isInt(value.upgrades, 0, 4) && isBoolean(value.mortgaged);
}

function validateRent(value: unknown, playerCount: number): boolean {
	if (!isRecord(value)) return false;
	return (
		isSpaceIndex(value.spaceIndex) &&
		isPlayerId(value.ownerId, playerCount) &&
		isFiniteNumber(value.amount) &&
		isBoolean(value.paid) &&
		isBoolean(value.systemBonus) &&
		(value.galaxyCount === null || isInt(value.galaxyCount, 1, 4)) &&
		isBoolean(value.skippedMortgaged) &&
		isFiniteNumber(value.escalationMultiplier, 1)
	);
}

function validateMove(value: unknown, playerCount: number): value is MoveSummary {
	if (!isRecord(value)) return false;
	return (
		isInt(value.serial, 0) &&
		isPlayerId(value.playerIndex, playerCount) &&
		isSpaceIndex(value.from) &&
		isSpaceIndex(value.to) &&
		isDiceRoll(value.dice) &&
		isInt(value.total, 2, 12) &&
		Array.isArray(value.path) &&
		value.path.every(isSpaceIndex) &&
		(value.warp === null || value.warp === "alpha" || value.warp === "beta") &&
		isFiniteNumber(value.earthGrant) &&
		isBoolean(value.enteredBlackHole) &&
		isBoolean(value.escaped) &&
		isBoolean(value.stayedTrapped) &&
		isFiniteNumber(value.fuelPaid) &&
		isBoolean(value.autoFuel) &&
		(value.rent === null || validateRent(value.rent, playerCount))
	);
}

function validatePending(value: unknown, playerCount: number): value is PendingAction {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (value.kind === "buy") {
		return (
			isPlayerId(value.playerId, playerCount) &&
			isSpaceIndex(value.spaceIndex) &&
			isFiniteNumber(value.price)
		);
	}
	if (value.kind === "upgrade") {
		return (
			isPlayerId(value.playerId, playerCount) &&
			isSpaceIndex(value.spaceIndex) &&
			isInt(value.currentTier, 0, 4) &&
			isInt(value.nextTier, 0, 4) &&
			isFiniteNumber(value.cost)
		);
	}
	if (value.kind === "takeover") {
		return (
			isPlayerId(value.playerId, playerCount) &&
			isSpaceIndex(value.spaceIndex) &&
			isPlayerId(value.ownerId, playerCount) &&
			isFiniteNumber(value.price)
		);
	}
	if (value.kind === "debt") {
		return (
			isPlayerId(value.playerId, playerCount) &&
			(value.creditorId === null || isPlayerId(value.creditorId, playerCount)) &&
			isFiniteNumber(value.amount) &&
			(value.reason === "rent" || value.reason === "fee") &&
			(value.spaceIndex === null || isSpaceIndex(value.spaceIndex))
		);
	}
	return false;
}

function validatePendingCard(value: unknown, playerCount: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	const movementOk =
		value.movement === null ||
		(isRecord(value.movement) &&
			isSpaceIndex(value.movement.from) &&
			isSpaceIndex(value.movement.to) &&
			Array.isArray(value.movement.path) &&
			value.movement.path.every(isSpaceIndex) &&
			(value.movement.mode === "advance" || value.movement.mode === "teleport"));
	return (
		isInt(value.serial, 0) &&
		isPlayerId(value.playerId, playerCount) &&
		typeof value.deck === "string" &&
		(DECK_IDS as readonly string[]).includes(value.deck) &&
		isCardIdValue(value.cardId) &&
		isString(value.outcome) &&
		typeof value.creditsDelta === "number" &&
		Number.isFinite(value.creditsDelta) &&
		isBoolean(value.kept) &&
		isBoolean(value.reshuffled) &&
		isInt(value.deckRemaining, 0) &&
		movementOk
	);
}

function validateDecks(value: unknown): boolean {
	if (!isRecord(value)) return false;
	return DECK_IDS.every((deckId) => {
		const deck = value[deckId];
		return isRecord(deck) && isCardArray(deck.draw) && isCardArray(deck.discard);
	});
}

function validateState(value: unknown): value is GameState {
	if (!isRecord(value)) return false;
	if (!Array.isArray(value.players) || value.players.length < 2 || value.players.length > 4) {
		return false;
	}
	const playerCount = value.players.length;
	if (!value.players.every((player, index) => validatePlayer(player, index))) return false;
	if (!Array.isArray(value.holdings) || value.holdings.length !== BOARD_SIZE) return false;
	if (!value.holdings.every((holding) => validateHolding(holding, playerCount))) return false;
	if (!isPlayerId(value.currentPlayerIndex, playerCount)) return false;
	if (value.turnPhase !== "roll" && value.turnPhase !== "end") return false;
	if (!isInt(value.round, 1)) return false;
	if (value.lastRoll !== null && !isDiceRoll(value.lastRoll)) return false;
	if (value.lastMove !== null && !validateMove(value.lastMove, playerCount)) return false;
	if (!isInt(value.moveCounter, 0)) return false;
	if (!validatePending(value.pending, playerCount)) return false;
	if (value.winnerId !== null && !isPlayerId(value.winnerId, playerCount)) return false;
	if (
		value.victoryReason !== null &&
		value.victoryReason !== "elimination" &&
		value.victoryReason !== "turn-limit"
	) {
		return false;
	}
	if ((value.winnerId === null) !== (value.victoryReason === null)) return false;
	if (!isGameModifiers(value.modifiers)) return false;
	if (!validateDecks(value.decks)) return false;
	if (!validatePendingCard(value.pendingCard, playerCount)) return false;
	if (!isInt(value.cardCounter, 0)) return false;
	return true;
}

function validatePlayerSetup(value: unknown): boolean {
	if (!isRecord(value)) return false;
	return isString(value.name) && isInt(value.colorIndex, 0, 3) && isShipIcon(value.shipIcon);
}

function validateConfig(value: unknown): value is SavedConfig {
	if (!isRecord(value)) return false;
	if (!isInt(value.playerCount, 2, 4)) return false;
	if (value.players !== undefined) {
		if (
			!Array.isArray(value.players) ||
			value.players.length > 4 ||
			!value.players.every(validatePlayerSetup)
		) {
			return false;
		}
	}
	if (value.modifiers !== undefined) {
		if (!isRecord(value.modifiers)) return false;
		for (const key of ["quickStart", "turnLimit", "hostileTakeover"] as const) {
			const entry = value.modifiers[key];
			if (entry !== undefined && !isBoolean(entry)) return false;
		}
	}
	return true;
}

function validateEntries(value: unknown): value is SavedLogEntry[] {
	if (!Array.isArray(value) || value.length > 500) return false;
	return value.every(
		(entry) => isRecord(entry) && isInt(entry.id, 0) && isString(entry.text) && isTone(entry.tone),
	);
}

/** Strict schema validation for a persisted payload; anything malformed returns false. */
export function isPersistedGame(value: unknown): value is PersistedGame {
	if (!isRecord(value)) return false;
	if (value.version !== SAVE_VERSION) return false;
	if (!isFiniteNumber(value.savedAt)) return false;
	if (!validateState(value.state)) return false;
	if (!validateEntries(value.entries)) return false;
	if (!isString(value.headline)) return false;
	if (!isTone(value.headlineTone)) return false;
	if (!isInt(value.logId, 0)) return false;
	if (!validateConfig(value.config)) return false;
	return true;
}

export function serializePersistedGame(save: PersistedGame): string {
	return JSON.stringify(save);
}

/** Parses and validates a payload, returning null for corrupt or incompatible saves. */
export function parsePersistedGame(raw: string | null): PersistedGame | null {
	if (raw === null) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	return isPersistedGame(parsed) ? parsed : null;
}

function defaultStorage(): SaveStorage | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Loads the current save, deleting corrupt or incompatible payloads without throwing. */
export function readPersistedGame(
	storage: SaveStorage | null = defaultStorage(),
): PersistedGame | null {
	if (!storage) return null;
	let raw: string | null = null;
	try {
		raw = storage.getItem(SAVE_STORAGE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	const parsed = parsePersistedGame(raw);
	if (!parsed) {
		try {
			storage.removeItem(SAVE_STORAGE_KEY);
		} catch {
			// Storage unavailable; nothing to clean up.
		}
	}
	return parsed;
}

export function writePersistedGame(
	save: PersistedGame,
	storage: SaveStorage | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(SAVE_STORAGE_KEY, serializePersistedGame(save));
		return true;
	} catch {
		return false;
	}
}

export function clearPersistedGame(storage: SaveStorage | null = defaultStorage()): void {
	if (!storage) return;
	try {
		storage.removeItem(SAVE_STORAGE_KEY);
	} catch {
		// Storage unavailable; ignore.
	}
}
