import { BOARD_SIZE } from "$lib/engine/board";
import { getCard } from "$lib/engine/cards";
import { MAX_PLAYERS, MIN_PLAYERS } from "$lib/engine/game";
import type {
	CardDeck,
	CardDraw,
	DeckState,
	GameLogEntry,
	GameState,
	PendingDebt,
	Player,
	PropertyOwnership,
	SpeedModifiers,
	TurnPhase,
} from "$lib/engine/types";

/** Bump whenever the persisted GameState shape changes incompatibly. */
export const SAVE_SCHEMA_VERSION = 1;
/** Explicit schema version key stored alongside the state payload. */
export const SAVE_STORAGE_KEY = "x-space.save";
export const SAVE_VERSION_KEY = "x-space.save.version";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface SavedGame {
	readonly schemaVersion: number;
	readonly savedAt: number;
	readonly state: GameState;
}

export type SaveIssue = "missing" | "corrupt" | "incompatible" | "invalid";

export type SaveReadResult =
	| { readonly ok: true; readonly save: SavedGame }
	| { readonly ok: false; readonly issue: SaveIssue };

const TURN_PHASES: readonly TurnPhase[] = [
	"awaiting-roll",
	"awaiting-purchase",
	"awaiting-takeover",
	"awaiting-upgrade",
	"awaiting-liquidation",
	"awaiting-end",
];

const DECKS: readonly CardDeck[] = ["cosmic-anomaly", "subspace-transmission"];

function getDefaultStorage(): StorageLike | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

/** Guard against corrupt card ids that would throw on the next draw. */
function isKnownCard(cardId: string, deck?: CardDeck): boolean {
	try {
		const card = getCard(cardId);
		return deck ? card.deck === deck : true;
	} catch {
		return false;
	}
}

function asString(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value : fallback;
}

function asStringArray(value: unknown): string[] | null {
	if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) return null;
	return [...(value as string[])];
}

function normalizeInteger(value: unknown, fallback: number, min: number, max: number): number {
	if (!isFiniteNumber(value)) return fallback;
	return Math.min(max, Math.max(min, Math.round(value)));
}

function parseOwnership(
	value: unknown,
	playerCount: number,
): Record<number, PropertyOwnership> | null {
	if (!isRecord(value)) return null;
	const ownership: Record<number, PropertyOwnership> = {};
	for (const [rawIndex, entry] of Object.entries(value)) {
		const index = Number(rawIndex);
		if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) return null;
		if (!isRecord(entry)) return null;
		const ownerId = entry.ownerId;
		if (!isFiniteNumber(ownerId) || ownerId < 0 || ownerId >= playerCount) return null;
		ownership[index] = {
			ownerId: Math.round(ownerId),
			upgrades: normalizeInteger(entry.upgrades, 0, 0, 4),
			mortgaged: entry.mortgaged === true,
		};
	}
	return ownership;
}

function parsePendingDebt(value: unknown, playerCount: number): PendingDebt | null | undefined {
	if (value === null || value === undefined) return null;
	if (!isRecord(value)) return undefined;
	const debtorId = value.debtorId;
	const creditorId = value.creditorId;
	const amount = value.amount;
	if (!isFiniteNumber(debtorId) || debtorId < 0 || debtorId >= playerCount) return undefined;
	if (
		creditorId !== null &&
		(!isFiniteNumber(creditorId) || creditorId < 0 || creditorId >= playerCount)
	) {
		return undefined;
	}
	if (!isFiniteNumber(amount) || amount < 0) return undefined;
	return {
		debtorId: Math.round(debtorId),
		creditorId: creditorId === null ? null : Math.round(creditorId),
		amount: Math.round(amount),
		reason: asString(value.reason, "outstanding fees"),
	};
}

function parsePlayer(value: unknown, id: number): Player | null {
	if (!isRecord(value)) return null;
	const heldCards = asStringArray(value.heldCards ?? []);
	if (!heldCards || heldCards.some((cardId) => !isKnownCard(cardId))) return null;
	if (!isFiniteNumber(value.credits) || value.credits < 0) return null;
	if (!isFiniteNumber(value.position)) return null;
	const color = asString(value.color, "cyan");
	if (!["cyan", "magenta", "amber", "lime"].includes(color)) return null;
	const icon = asString(value.icon, "rocket");
	if (!["rocket", "satellite", "ufo", "shuttle"].includes(icon)) return null;

	return {
		id,
		name: asString(value.name, `Pilot ${id + 1}`).slice(0, 24) || `Pilot ${id + 1}`,
		color: color as Player["color"],
		icon: icon as Player["icon"],
		credits: Math.round(value.credits),
		position: ((Math.round(value.position) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE,
		inBlackHole: value.inBlackHole === true,
		blackHoleTurns: normalizeInteger(value.blackHoleTurns, 0, 0, 99),
		bankrupt: value.bankrupt === true,
		heldCards,
	};
}

function parseDeck(value: unknown, deck: CardDeck): DeckState | null {
	if (!isRecord(value)) return null;
	const drawPile = asStringArray(value.drawPile);
	const discardPile = asStringArray(value.discardPile);
	if (!drawPile || !discardPile) return null;
	if (
		drawPile.some((cardId) => !isKnownCard(cardId, deck)) ||
		discardPile.some((cardId) => !isKnownCard(cardId, deck))
	) {
		return null;
	}
	return { drawPile, discardPile, shuffled: value.shuffled === true };
}

function parseDecks(value: unknown): Record<CardDeck, DeckState> | null {
	if (!isRecord(value)) return null;
	const decks = {} as Record<CardDeck, DeckState>;
	for (const deck of DECKS) {
		const parsed = parseDeck(value[deck], deck);
		if (!parsed) return null;
		decks[deck] = parsed;
	}
	return decks;
}

function parseModifiers(value: unknown): SpeedModifiers {
	const record = isRecord(value) ? value : {};
	return {
		quickStart: record.quickStart === true,
		turnLimit: record.turnLimit === true,
		hostileTakeover: record.hostileTakeover === true,
	};
}

function parseCardDraw(value: unknown, playerCount: number): CardDraw | null | undefined {
	if (value === null || value === undefined) return null;
	if (!isRecord(value)) return undefined;
	const deck = asString(value.deck);
	if (!DECKS.includes(deck as CardDeck)) return undefined;
	const cardId = asString(value.cardId);
	if (!isKnownCard(cardId, deck as CardDeck)) return undefined;
	const playerId = value.playerId;
	if (!isFiniteNumber(playerId) || playerId < 0 || playerId >= playerCount) return undefined;
	return {
		cardId,
		deck: deck as CardDeck,
		playerId: Math.round(playerId),
		summary: asString(value.summary, "No effect"),
		kept: value.kept === true,
	};
}

function parseLog(value: unknown): GameLogEntry[] | null {
	if (!Array.isArray(value)) return null;
	const log: GameLogEntry[] = [];
	for (const entry of value) {
		if (!isRecord(entry)) return null;
		if (!isFiniteNumber(entry.id) || !isFiniteNumber(entry.turn)) return null;
		const playerId = entry.playerId;
		if (playerId !== null && !isFiniteNumber(playerId)) return null;
		log.push({
			id: Math.round(entry.id),
			turn: Math.max(1, Math.round(entry.turn)),
			playerId: playerId === null ? null : Math.round(playerId),
			kind: asString(entry.kind, "system") as GameLogEntry["kind"],
			message: asString(entry.message, ""),
		});
	}
	return log;
}

/**
 * Validate an untrusted payload and rebuild a typed GameState. Returns null for
 * anything that is not a coherent, resumable match; the caller treats that as a
 * corrupt save and starts fresh instead of crashing.
 */
export function parseGameState(value: unknown): GameState | null {
	if (!isRecord(value)) return null;

	if (!Array.isArray(value.players)) return null;
	if (value.players.length < MIN_PLAYERS || value.players.length > MAX_PLAYERS) return null;

	const players: Player[] = [];
	for (const [index, rawPlayer] of value.players.entries()) {
		const player = parsePlayer(rawPlayer, index);
		if (!player) return null;
		players.push(player);
	}

	const ownership = parseOwnership(value.ownership, players.length);
	if (!ownership) return null;

	const pendingDebt = parsePendingDebt(value.pendingDebt, players.length);
	if (pendingDebt === undefined) return null;

	const decks = parseDecks(value.decks);
	if (!decks) return null;

	const activeCardDraw = parseCardDraw(value.activeCardDraw, players.length);
	if (activeCardDraw === undefined) return null;

	const log = parseLog(value.log);
	if (!log) return null;

	const currentPlayerIndex = value.currentPlayerIndex;
	if (
		!isFiniteNumber(currentPlayerIndex) ||
		currentPlayerIndex < 0 ||
		currentPlayerIndex >= players.length
	) {
		return null;
	}

	const phase = asString(value.phase, "awaiting-roll") as TurnPhase;
	if (!TURN_PHASES.includes(phase)) return null;

	const status = value.status === "finished" ? "finished" : "playing";
	const winnerId = value.winnerId;
	if (
		winnerId !== null &&
		(!isFiniteNumber(winnerId) || winnerId < 0 || winnerId >= players.length)
	) {
		return null;
	}

	const lastRoll = value.lastRoll;
	let parsedRoll: GameState["lastRoll"] = null;
	if (Array.isArray(lastRoll)) {
		if (lastRoll.length !== 2 || !lastRoll.every((die) => isFiniteNumber(die))) return null;
		parsedRoll = [normalizeInteger(lastRoll[0], 1, 1, 6), normalizeInteger(lastRoll[1], 1, 1, 6)];
	}

	const nextLogId = normalizeInteger(
		value.nextLogId,
		log.reduce((max, entry) => Math.max(max, entry.id), 0) + 1,
		1,
		Number.MAX_SAFE_INTEGER,
	);

	return {
		players,
		ownership,
		pendingDebt,
		winnerId: winnerId === null ? null : Math.round(winnerId),
		currentPlayerIndex: Math.round(currentPlayerIndex),
		turn: normalizeInteger(value.turn, 1, 1, 1_000_000),
		round: normalizeInteger(value.round, 1, 1, 1_000_000),
		phase,
		status,
		lastRoll: parsedRoll,
		modifiers: parseModifiers(value.modifiers),
		decks,
		activeCardDraw,
		log,
		nextLogId,
	};
}

/** Encode a game into the versioned localStorage payload. */
export function serializeGame(state: GameState, savedAt = Date.now()): string {
	const payload: SavedGame = {
		schemaVersion: SAVE_SCHEMA_VERSION,
		savedAt,
		state,
	};
	return JSON.stringify(payload);
}

/**
 * Decode a raw localStorage string. Version drift and malformed payloads are
 * reported distinctly so the UI can explain why a save was discarded.
 */
export function decodeGame(raw: string | null): SaveReadResult {
	if (raw === null || raw.trim() === "") return { ok: false, issue: "missing" };

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return { ok: false, issue: "corrupt" };
	}

	if (!isRecord(parsed)) return { ok: false, issue: "corrupt" };

	const schemaVersion = parsed.schemaVersion;
	if (!isFiniteNumber(schemaVersion)) return { ok: false, issue: "corrupt" };
	if (schemaVersion !== SAVE_SCHEMA_VERSION) return { ok: false, issue: "incompatible" };

	const state = parseGameState(parsed.state);
	if (!state) return { ok: false, issue: "invalid" };

	return {
		ok: true,
		save: {
			schemaVersion: SAVE_SCHEMA_VERSION,
			savedAt: isFiniteNumber(parsed.savedAt) ? parsed.savedAt : 0,
			state,
		},
	};
}

/** Persist the active match, stamping the schema version into a companion key. */
export function writeSave(
	state: GameState,
	storage: StorageLike | null = getDefaultStorage(),
	now = Date.now(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(SAVE_STORAGE_KEY, serializeGame(state, now));
		storage.setItem(SAVE_VERSION_KEY, String(SAVE_SCHEMA_VERSION));
		return true;
	} catch {
		// Quota or privacy-mode failures must never break gameplay.
		return false;
	}
}

/** Read and validate the stored match, clearing values we cannot resume. */
export function readSave(storage: StorageLike | null = getDefaultStorage()): SaveReadResult {
	if (!storage) return { ok: false, issue: "missing" };

	let raw: string | null = null;
	try {
		raw = storage.getItem(SAVE_STORAGE_KEY);
	} catch {
		return { ok: false, issue: "missing" };
	}

	const result = decodeGame(raw);
	if (!result.ok && result.issue !== "missing") {
		clearSave(storage);
	}
	return result;
}

export function clearSave(storage: StorageLike | null = getDefaultStorage()): void {
	if (!storage) return;
	try {
		storage.removeItem(SAVE_STORAGE_KEY);
		storage.removeItem(SAVE_VERSION_KEY);
	} catch {
		// Ignore storage failures: the in-memory session is still playable.
	}
}

export interface ResumeSummary {
	readonly savedAt: number;
	readonly playerCount: number;
	readonly round: number;
	readonly turn: number;
	readonly playerNames: readonly string[];
	readonly currentPlayerName: string;
	readonly activePlayerCount: number;
	readonly status: GameState["status"];
}

export function summarizeSave(save: SavedGame): ResumeSummary {
	const survivors = save.state.players.filter((player) => !player.bankrupt);
	return {
		savedAt: save.savedAt,
		playerCount: save.state.players.length,
		round: save.state.round,
		turn: save.state.turn,
		playerNames: save.state.players.map((player) => player.name),
		currentPlayerName: save.state.players[save.state.currentPlayerIndex]?.name ?? "Mission Control",
		activePlayerCount: survivors.length,
		status: save.state.status,
	};
}
