/**
 * localStorage persistence (M4, schema v3 from M7) — versioned save envelopes,
 * lossless legacy migration, graceful decay.
 *
 * Sits in the stores layer (the engine never sees storage). Every state
 * transition persists a `SaveEnvelope`; on boot the app offers Resume/Game
 * only when a VALID envelope exists. Anything corrupt, quota-truncated, or
 * schema-incompatible is discarded silently — a broken save must never crash
 * boot or leave the board reading out-of-range state.
 *
 * M7 schema migration (v1/v2 → v3): v3 adds the live-auction slot on GameState
 * (`game.auction`) and the pending-trade slot on the envelope (`pendingTrade`).
 * Legacy saves are validated against their own shape, migrated (v1 seats also
 * default to Human/Conservative), re-validated as v3, and normalized in
 * storage — the migrated envelope is written under the v3 key and BOTH legacy
 * keys are removed, so a discarded or reset match can never resurrect from a
 * stale legacy copy. `savedAt` survives migration untouched. The key constants
 * live in save-keys.ts (zero imports) so the E2E suite imports the exact same
 * strings the app writes.
 *
 * Storage access is injectable (KeyValueStorage) so unit tests run headless;
 * the browser default degrades to no-ops when localStorage is unavailable
 * (SSR, privacy mode, quota exceeded).
 */

import { BOARD_SIZE } from "$lib/engine/board";
import { CARDS_BY_ID } from "$lib/engine/cards";
import type { LandingDecision } from "$lib/engine/economy";
import type { AiController, AiProfile, DrawnCard, GameState, TradeOffer } from "$lib/engine/types";
import type { TurnPhase } from "./game.svelte";
import { type GraphicsMode, isGraphicsMode } from "./graphics";
import {
	AI_SPEED_KEY,
	GRAPHICS_KEY,
	LEGACY_SAVE_KEY_V1,
	LEGACY_SAVE_KEY_V2,
	MUTE_KEY,
	SAVE_KEY,
	SAVE_VERSION,
} from "./save-keys";

// Re-exported so app-internal imports keep their home (and the E2E suite can
// import the same constants from save-keys.ts without the $lib alias).
export {
	AI_SPEED_KEY,
	GRAPHICS_KEY,
	LEGACY_SAVE_KEY_V1,
	LEGACY_SAVE_KEY_V2,
	MUTE_KEY,
	SAVE_KEY,
	SAVE_VERSION,
};

/** AI turn pacing: readable "normal" beats vs. snappy "fast" beats. */
export type AiSpeed = "normal" | "fast";

const AI_SPEEDS: readonly string[] = ["normal", "fast"];
const CONTROLLERS: readonly string[] = ["human", "ai"];
const AI_PROFILES: readonly string[] = ["conservative", "aggressive"];

/** Everything needed to resume a match exactly where it left off. */
export interface SaveEnvelope {
	readonly v: number;
	/** Epoch millis of the write (resume prompt shows "saved … ago"). */
	readonly savedAt: number;
	readonly game: GameState;
	readonly phase: TurnPhase;
	/** The phase an open liquidation resumes into (payFuel can await a roll). */
	readonly resumePhase: TurnPhase;
	readonly pendingDecision: LandingDecision | null;
	readonly pendingCard: DrawnCard | null;
	/**
	 * The pending Direct Asset Trade offer (M7), or null. One offer exists at
	 * a time; it survives reloads and turns, and is RE-VALIDATED against the
	 * live state at accept time (trade.ts) — a stale offer is declined, never
	 * executed.
	 */
	readonly pendingTrade: TradeOffer | null;
	readonly message: string;
}

/** Minimal storage contract (localStorage satisfies it; tests fake it). */
export interface KeyValueStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** The browser's localStorage, or null when unavailable (SSR/privacy mode). */
export function browserStorage(): KeyValueStorage | null {
	try {
		if (typeof localStorage === "undefined") return null;
		return localStorage;
	} catch {
		return null;
	}
}

// ---------- structural validation ----------

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isBool(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isCardId(value: unknown): boolean {
	return isString(value) && value in CARDS_BY_ID;
}

const PHASES: readonly string[] = ["awaitingRoll", "resolving", "awaitingEndTurn"];
const DECISION_KINDS: readonly string[] = ["none", "buy", "rent", "takeover", "upgrade"];
const DEBTS: readonly string[] = ["rent", "fuel", "card"];

function isValidPlayer(value: unknown): boolean {
	if (!isRecord(value)) return false;
	return (
		isInt(value.id, 0, 3) &&
		isString(value.name) &&
		isFiniteNumber(value.credits) &&
		isInt(value.position, 0, BOARD_SIZE - 1) &&
		isBool(value.inBlackHole) &&
		isInt(value.blackHoleTurns, 0, 10) &&
		isBool(value.isEliminated) &&
		isString(value.color) &&
		isString(value.icon) &&
		Array.isArray(value.heldCards) &&
		value.heldCards.every(isString)
	);
}

/** v2 players additionally carry enum-checked seat metadata (M6). */
function isValidV2Player(value: unknown): boolean {
	return (
		isValidPlayer(value) &&
		isRecord(value) &&
		isString(value.controller) &&
		CONTROLLERS.includes(value.controller) &&
		isString(value.aiProfile) &&
		AI_PROFILES.includes(value.aiProfile)
	);
}

/** An index-keyed record: every key a valid ring index, every value passes `check`. */
function isValidIndexMap(value: unknown, check: (entry: unknown) => boolean): boolean {
	if (!isRecord(value)) return false;
	return Object.entries(value).every(([key, entry]) => {
		const index = Number(key);
		return Number.isInteger(index) && index >= 0 && index < BOARD_SIZE && check(entry);
	});
}

function isValidDice(value: unknown): boolean {
	return (
		Array.isArray(value) && value.length === 2 && isInt(value[0], 1, 6) && isInt(value[1], 1, 6)
	);
}

function isValidDrawn(value: unknown): boolean {
	return (
		isRecord(value) &&
		(value.deck === "cosmicAnomaly" || value.deck === "subspaceTransmission") &&
		isCardId(value.cardId) &&
		isInt(value.playerId, 0, 3)
	);
}

function isValidRollOutcome(value: unknown): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	return (
		isValidDice(value.dice) &&
		isInt(value.from, 0, BOARD_SIZE - 1) &&
		Array.isArray(value.path) &&
		value.path.every((step) => isInt(step, 0, BOARD_SIZE - 1)) &&
		isInt(value.landed, 0, BOARD_SIZE - 1) &&
		(value.warpedTo === null || isInt(value.warpedTo, 0, BOARD_SIZE - 1)) &&
		isFiniteNumber(value.grant) &&
		isBool(value.trapped) &&
		(value.drawn === null || isValidDrawn(value.drawn)) &&
		(value.cardFrom === null || isInt(value.cardFrom, 0, BOARD_SIZE - 1)) &&
		(value.cardTo === null || isInt(value.cardTo, 0, BOARD_SIZE - 1)) &&
		isBool(value.cardTrap) &&
		isFiniteNumber(value.cardGrant)
	);
}

function isValidLiquidation(value: unknown): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	return (
		isFiniteNumber(value.owed) &&
		(value.creditorId === null || isInt(value.creditorId, 0, 3)) &&
		isString(value.source) &&
		DEBTS.includes(value.source)
	);
}

function isValidDecision(value: unknown): boolean {
	if (value === null) return true;
	if (!isRecord(value) || !isString(value.kind) || !DECISION_KINDS.includes(value.kind)) {
		return false;
	}
	if (value.kind === "none") return true;
	if (!isInt(value.index, 0, BOARD_SIZE - 1)) return false;
	if (value.kind === "buy") return isFiniteNumber(value.price);
	if (value.kind === "rent") {
		return isFiniteNumber(value.amount) && isInt(value.creditor, 0, 3);
	}
	if (value.kind === "takeover") {
		return isFiniteNumber(value.price) && isInt(value.owner, 0, 3);
	}
	return isInt(value.level, 0, 4) && isBool(value.canStarbase);
}

/** Envelope-level checks shared by EVERY schema version (the resume-critical fields). */
function validateEnvelopeCore(data: Record<string, unknown>): boolean {
	if (!isFiniteNumber(data.savedAt)) return false;
	if (!isString(data.message)) return false;
	if (!isString(data.phase) || !PHASES.includes(data.phase)) return false;
	if (!isString(data.resumePhase) || !PHASES.includes(data.resumePhase)) return false;
	if (!isValidDecision(data.pendingDecision)) return false;
	return data.pendingCard === null || isValidDrawn(data.pendingCard);
}

/**
 * Game-level checks shared by EVERY schema version (players → lastRoll). The
 * seat-player check is parameterized: v1 seats carry no controller/aiProfile,
 * v2/v3 seats must enum-check both. Kept structurally identical across the
 * version validators so a migrated save can never sneak past the strict v3 one.
 */
function validateGameStateCore(game: unknown, playersCheck: (value: unknown) => boolean): boolean {
	if (!isRecord(game)) return false;
	const players = game.players;
	if (!Array.isArray(players) || players.length < 2 || players.length > 4) return false;
	if (!players.every(playersCheck)) return false;
	const count = players.length;
	if (!isInt(game.currentPlayerIndex, 0, count - 1)) return false;
	if (!(game.dice === null || isValidDice(game.dice))) return false;
	if (!isInt(game.turnCount, 0, Number.MAX_SAFE_INTEGER)) return false;
	if (!isInt(game.round, 0, Number.MAX_SAFE_INTEGER)) return false;
	if (!isValidIndexMap(game.owners, (owner) => isInt(owner, 0, count - 1))) return false;
	if (!isValidIndexMap(game.upgrades, (level) => isInt(level, 0, 4))) return false;
	if (!isValidIndexMap(game.mortgaged, isBool)) return false;
	if (!Array.isArray(game.log)) return false;
	if (!isValidLiquidation(game.liquidation)) return false;
	if (!(game.winner === null || isInt(game.winner, 0, count - 1))) return false;
	const decks = game.decks;
	if (
		!isRecord(decks) ||
		!(decks.cosmicAnomaly !== undefined && isValidDeckState(decks.cosmicAnomaly)) ||
		!(decks.subspaceTransmission !== undefined && isValidDeckState(decks.subspaceTransmission))
	) {
		return false;
	}
	const modifiers = game.modifiers;
	if (
		!isRecord(modifiers) ||
		!isBool(modifiers.quickStart) ||
		!isBool(modifiers.turnLimit) ||
		!isBool(modifiers.hostileTakeover)
	) {
		return false;
	}
	return isValidRollOutcome(game.lastRoll);
}

/** M7: the live-auction slot on `game` (null = no gavel raised). */
function isValidAuction(value: unknown, count: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (!isInt(value.index, 0, BOARD_SIZE - 1)) return false;
	if (!isFiniteNumber(value.listPrice) || value.listPrice <= 0) return false;
	if (!isInt(value.startBid, 1, Number.MAX_SAFE_INTEGER)) return false;
	if (!isInt(value.currentBid, 0, Number.MAX_SAFE_INTEGER)) return false;
	const bidders = value.activeBidders;
	if (!Array.isArray(bidders) || bidders.length < 1) return false;
	const seen = new Set<number>();
	for (const id of bidders) {
		if (!isInt(id, 0, count - 1)) return false;
		if (seen.has(id)) return false; // no duplicate seats in a roster
		seen.add(id);
	}
	const turn = value.turnPlayerId;
	if (!isInt(turn, 0, count - 1)) return false;
	return seen.has(turn); // the actor is always an active bidder
}

/** M7: one side of a trade offer (assets the handing-over pilot must own). */
function isValidTradeAssets(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (!isInt(value.credits, 0, Number.MAX_SAFE_INTEGER)) return false;
	if (!isInt(value.thrusters, 0, Number.MAX_SAFE_INTEGER)) return false;
	if (
		!Array.isArray(value.planetIndexes) ||
		!value.planetIndexes.every((index) => isInt(index, 0, BOARD_SIZE - 1))
	) {
		return false;
	}
	if (
		!Array.isArray(value.galaxyIndexes) ||
		!value.galaxyIndexes.every((index) => isInt(index, 0, BOARD_SIZE - 1))
	) {
		return false;
	}
	return true;
}

/** M7: the pending-trade slot on the envelope (null = no offer waiting). */
function isValidTradeOffer(value: unknown, count: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (!isInt(value.fromId, 0, count - 1) || !isInt(value.toId, 0, count - 1)) return false;
	if (value.fromId === value.toId) return false;
	if (!isValidTradeAssets(value.from) || !isValidTradeAssets(value.to)) return false;
	return isInt(value.proposedTurn, 0, Number.MAX_SAFE_INTEGER);
}

/**
 * Full structural validation of a parsed v3 save. Rejects anything that could
 * crash the board (out-of-range positions, unknown card ids, stale player
 * ids, unknown seat controllers/profiles, malformed auctions/offers, wrong
 * schema version) — the resume prompt simply never appears.
 */
export function validateSave(data: unknown): SaveEnvelope | null {
	if (!isRecord(data)) return null;
	if (data.v !== SAVE_VERSION) return null;
	if (!validateEnvelopeCore(data)) return null;
	const game = data.game;
	if (!isRecord(game) || !Array.isArray(game.players)) return null;
	const count = game.players.length;
	if (count < 2 || count > 4) return null;
	if (!isValidAuction(game.auction, count)) return null;
	if (!isValidTradeOffer(data.pendingTrade, count)) return null;
	if (!validateGameStateCore(game, isValidV2Player)) return null;
	// Every field above was validated field-by-field; the double cast only
	// re-attaches the declared envelope type to the already-checked record.
	return data as unknown as SaveEnvelope;
}

/** The v2 shape (M6): everything v3 checks except the auction/trade slots. */
function validateV2Shape(data: Record<string, unknown>): boolean {
	if (data.v !== 2) return false;
	if (!validateEnvelopeCore(data)) return false;
	return validateGameStateCore(data.game, isValidV2Player);
}

function isValidDeckState(value: unknown): boolean {
	if (!isRecord(value)) return false;
	return [value.drawPile, value.discardPile].every(
		(pile) => Array.isArray(pile) && pile.every(isCardId),
	);
}

/**
 * Lossless v2 → v3 migration (M7). v3 adds the live-auction slot on GameState
 * and the pending-trade slot on the envelope; v2 saves carried neither, so the
 * migration injects the nulls, stamps v3, and re-runs the strict v3 validator
 * so the migrated output provably passes. `savedAt` is preserved verbatim —
 * the resume prompt's "saved … ago" stays honest. Returns null for anything
 * that is not a structurally valid v2 save (corrupt, truncated, or foreign).
 */
export function migrateSaveV2toV3(data: unknown): SaveEnvelope | null {
	if (!isRecord(data)) return null;
	if (!validateV2Shape(data)) return null;
	const game = data.game as Record<string, unknown>;
	const migrated: unknown = {
		...data,
		v: SAVE_VERSION,
		game: { ...game, auction: null },
		pendingTrade: null,
	};
	return validateSave(migrated);
}

/**
 * Lossless v1 → v3 migration (M7): the M6 seat-defaulting chain in one pass —
 * every seat defaults to Human/Conservative, the v3 slots inject null, and
 * the strict v3 validator has the final say.
 */
export function migrateSaveV1toV3(data: unknown): SaveEnvelope | null {
	if (!isRecord(data)) return null;
	if (!validateLegacyShape(data)) return null;
	const game = data.game as Record<string, unknown>;
	const players = (game.players as Record<string, unknown>[]).map((player) => ({
		...player,
		controller: "human" satisfies AiController,
		aiProfile: "conservative" satisfies AiProfile,
	}));
	const migrated: unknown = {
		...data,
		v: SAVE_VERSION,
		game: { ...game, players, auction: null },
		pendingTrade: null,
	};
	return validateSave(migrated);
}

/**
 * The v1 validator (M4/M5 shape): everything the shared cores check except
 * the seat metadata v2 added (v1 seats never carried it). Kept structurally
 * identical so a migrated save can never sneak past the strict v3 validator.
 */
function validateLegacyShape(data: Record<string, unknown>): boolean {
	if (data.v !== 1) return false;
	if (!validateEnvelopeCore(data)) return false;
	return validateGameStateCore(data.game, isValidPlayer);
}

// ---------- storage API (all failures degrade to no-ops) ----------

/** Serializes an envelope for storage. */
export function serializeSave(envelope: SaveEnvelope): string {
	return JSON.stringify(envelope);
}

/** Parses + validates stored JSON; null for anything unusable. */
export function parseSave(raw: string | null): SaveEnvelope | null {
	if (raw === null) return null;
	try {
		return validateSave(JSON.parse(raw));
	} catch {
		return null;
	}
}

/** Persists the envelope; false when storage is missing or the write failed. */
export function persistSave(
	envelope: SaveEnvelope,
	storage: KeyValueStorage | null = browserStorage(),
): boolean {
	if (storage === null) return false;
	try {
		storage.setItem(SAVE_KEY, serializeSave(envelope));
		return true;
	} catch {
		return false; // quota exceeded / private mode — the match continues in memory
	}
}

/**
 * Loads + validates the match save, or null (no save, corrupt, incompatible).
 * Deterministic preference order: the current v3 key first; then the legacy
 * chain — v2, then v1 (the newest era wins when several coexist). Each
 * migrated save is normalized in storage (written under v3, BOTH legacy keys
 * removed), so a discarded match can never resurrect from a stale copy.
 */
export function loadSave(storage: KeyValueStorage | null = browserStorage()): SaveEnvelope | null {
	if (storage === null) return null;
	try {
		const current = parseSave(storage.getItem(SAVE_KEY));
		if (current !== null) return current;
		const v2Raw = storage.getItem(LEGACY_SAVE_KEY_V2);
		if (v2Raw !== null) {
			const migrated = normalizeLegacy(storage, v2Raw, migrateSaveV2toV3);
			if (migrated !== null) return migrated;
		}
		const v1Raw = storage.getItem(LEGACY_SAVE_KEY_V1);
		if (v1Raw !== null) {
			const migrated = normalizeLegacy(storage, v1Raw, migrateSaveV1toV3);
			if (migrated !== null) return migrated;
		}
		return null;
	} catch {
		return null;
	}
}

/** Parses + migrates one legacy payload and normalizes storage in place. */
function normalizeLegacy(
	storage: KeyValueStorage,
	raw: string,
	migrate: (data: unknown) => SaveEnvelope | null,
): SaveEnvelope | null {
	let legacy: unknown;
	try {
		legacy = JSON.parse(raw);
	} catch {
		return null;
	}
	const migrated = migrate(legacy);
	if (migrated === null) return null;
	// Normalize: the v3 key now holds the migrated save and every legacy key
	// is gone — clearSave/discard semantics stay airtight from here on.
	persistSave(migrated, storage);
	for (const key of [LEGACY_SAVE_KEY_V2, LEGACY_SAVE_KEY_V1]) {
		try {
			storage.removeItem(key);
		} catch {
			// best-effort: a stale legacy copy still loses to the v3 key at boot
		}
	}
	return migrated;
}

/**
 * Discards the match save — the current key AND both legacy keys (never
 * touches the mute/graphics/AI-speed preferences).
 */
export function clearSave(storage: KeyValueStorage | null = browserStorage()): void {
	try {
		storage?.removeItem(SAVE_KEY);
		storage?.removeItem(LEGACY_SAVE_KEY_V2);
		storage?.removeItem(LEGACY_SAVE_KEY_V1);
	} catch {
		// nothing we can do — a stale save simply fails validation next boot
	}
}

/** The persisted mute preference (default: sound on). */
export function loadMuted(storage: KeyValueStorage | null = browserStorage()): boolean {
	try {
		return storage?.getItem(MUTE_KEY) === "true";
	} catch {
		return false;
	}
}

/** Persists the mute preference independently of the match save. */
export function persistMuted(
	muted: boolean,
	storage: KeyValueStorage | null = browserStorage(),
): void {
	try {
		storage?.setItem(MUTE_KEY, muted ? "true" : "false");
	} catch {
		// preference is best-effort
	}
}

/**
 * The persisted graphics preference (M5), or null when unset/corrupt — a
 * null here means "fall back to the capability default", never a crash.
 */
export function loadGraphicsMode(
	storage: KeyValueStorage | null = browserStorage(),
): GraphicsMode | null {
	try {
		const raw = storage?.getItem(GRAPHICS_KEY);
		return isGraphicsMode(raw) ? raw : null;
	} catch {
		return null;
	}
}

/** Persists the graphics preference independently of the match save. */
export function persistGraphicsMode(
	mode: GraphicsMode,
	storage: KeyValueStorage | null = browserStorage(),
): void {
	try {
		storage?.setItem(GRAPHICS_KEY, mode);
	} catch {
		// preference is best-effort
	}
}

/** Type guard for the persisted AI pacing values (enum-checked, never a cast). */
export function isAiSpeed(value: unknown): value is AiSpeed {
	return typeof value === "string" && AI_SPEEDS.includes(value);
}

/**
 * The persisted AI turn pacing preference (M6); "normal" when unset/corrupt.
 * Independent of the match envelope — like mute and graphics.
 */
export function loadAiSpeed(storage: KeyValueStorage | null = browserStorage()): AiSpeed {
	try {
		const raw = storage?.getItem(AI_SPEED_KEY);
		return isAiSpeed(raw) ? raw : "normal";
	} catch {
		return "normal";
	}
}

/** Persists the AI pacing preference independently of the match save. */
export function persistAiSpeed(
	speed: AiSpeed,
	storage: KeyValueStorage | null = browserStorage(),
): void {
	try {
		storage?.setItem(AI_SPEED_KEY, speed);
	} catch {
		// preference is best-effort
	}
}
