/**
 * Versioned localStorage persistence for the engine GameState
 * (docs/ENGINEERING.md §5). Schema v4 adds the M7 Orbital Auction block
 * (`auction`) and the `awaitingAuction` phase; v1–v3 envelopes migrate
 * losslessly on load (legacy seats default to Human / null profile; legacy
 * states default to `auction: null`). The view layer rebuilds its own
 * choreography state on restore. Corrupt, partial, or foreign saves are
 * discarded gracefully — the app always boots to Setup.
 */

import { isAiProfileId } from "$lib/engine/ai";
import { isAuctionState } from "$lib/engine/auction";
import { createDecks, isCardId } from "$lib/engine/cards";
import type { CardDeck, GameState, Holding, Phase, Player } from "$lib/engine/types";
import { type GraphicsMode, isGraphicsMode } from "$lib/motion/capabilities";

export const SAVE_KEY = "xspace.save";
export const SAVE_VERSION = 4;
/** View preference (never game state): persists across saves and reloads. */
export const MUTE_KEY = "xspace.mute";
/** M5 view preference: graphics mode ("classic" | "enhanced"). */
export const GRAPHICS_KEY = "xspace.graphics";
/** M6 view preference: AI turn pacing ("normal" | "fast"). */
export const AI_SPEED_KEY = "xspace.aiSpeed";

/** AI turn pacing preference (the beats themselves live in ai.svelte.ts). */
export type AiSpeed = "normal" | "fast";

/** Type guard for persisted AI-speed values. */
export function isAiSpeed(value: unknown): value is AiSpeed {
	return value === "normal" || value === "fast";
}

/** Phases legal in v1–v3 saves (no auctions yet). */
const PHASES_V3: readonly Phase[] = [
	"rolling",
	"awaitingBlackHoleChoice",
	"awaitingLandingAction",
	"awaitingCard",
	"awaitingLiquidation",
	"gameOver",
];
/** v4 adds the Orbital Auction phase. */
const PHASES_V4: readonly Phase[] = [...PHASES_V3, "awaitingAuction"];

const DECK_KEYS: readonly CardDeck[] = ["anomaly", "transmission"];

function isNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isIntegerIn(value: unknown, min: number, max: number): value is number {
	return isNumber(value) && Number.isInteger(value) && value >= min && value <= max;
}

/** v1 player shape (no escapeThrusters). */
function isPlayerV1(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const p = value as Record<string, unknown>;
	return (
		isNumber(p.id) &&
		typeof p.name === "string" &&
		typeof p.hull === "string" &&
		typeof p.livery === "string" &&
		isNumber(p.pos) &&
		Number.isInteger(p.pos) &&
		isNumber(p.credits) &&
		typeof p.inBlackHole === "boolean" &&
		isNumber(p.blackHoleTurns) &&
		typeof p.bankrupt === "boolean"
	);
}

/** v2 player shape (v1 + escape thrusters). */
function isPlayerV2(value: unknown): value is Player {
	if (!isPlayerV1(value)) return false;
	const p = value as Record<string, unknown>;
	return isIntegerIn(p.escapeThrusters, 0, 99);
}

/**
 * v3 player shape (v2 + seat control). The cross-field rule is strict:
 * `aiProfile` is non-null exactly when `controller === "ai"`, so a forged
 * or half-migrated seat can never boot.
 */
function isPlayerV3(value: unknown): value is Player {
	if (!isPlayerV2(value)) return false;
	// Runtime fields may still be forged garbage despite the v2 narrowing;
	// read them as unknown and re-check strictly.
	const controller: unknown = value.controller;
	const profile: unknown = value.aiProfile;
	if (controller !== "human" && controller !== "ai") return false;
	if (!(profile === null || isAiProfileId(profile))) return false;
	return (controller === "ai") === (profile !== null);
}

function isHolding(value: unknown): value is Holding {
	if (typeof value !== "object" || value === null) return false;
	const h = value as Record<string, unknown>;
	return (
		isNumber(h.ownerId) &&
		isNumber(h.outposts) &&
		h.outposts >= 0 &&
		h.outposts <= 3 &&
		typeof h.starbase === "boolean" &&
		typeof h.mortgaged === "boolean"
	);
}

/**
 * M8 hardening: an ownership entry must reference a seat in the LOADED
 * roster — a forged holding for a missing seat can never boot or half-load
 * (the engine's own invariant; the sim harness asserts it per step).
 */
function isHoldingForSeats(value: unknown, playerCount: number): boolean {
	if (typeof value !== "object" || value === null) return false;
	const h = value as Record<string, unknown>;
	return isHolding(h) && isIntegerIn(h.ownerId, 0, playerCount - 1);
}

function isDeckState(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const deck = value as Record<string, unknown>;
	const piles = [deck.draw, deck.discard];
	return piles.every((pile) => Array.isArray(pile) && pile.every((id) => isCardId(id)));
}

function isModifiers(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const mods = value as Record<string, unknown>;
	return (
		typeof mods.quickStart === "boolean" &&
		typeof mods.turnLimit === "boolean" &&
		typeof mods.hostileTakeover === "boolean"
	);
}

/** Shared core validation (players shape + legal phases differ per version). */
function isCoreGame(
	value: unknown,
	playerCheck: (value: unknown) => boolean,
	phases: readonly Phase[],
): boolean {
	if (typeof value !== "object" || value === null) return false;
	const g = value as Record<string, unknown>;
	if (!Array.isArray(g.players) || g.players.length < 2 || g.players.length > 4) return false;
	if (!g.players.every(playerCheck)) return false;
	if (
		!isNumber(g.currentPlayerIndex) ||
		g.currentPlayerIndex < 0 ||
		g.currentPlayerIndex >= g.players.length
	) {
		return false;
	}
	if (typeof g.phase !== "string" || !phases.includes(g.phase as Phase)) return false;
	if (!isNumber(g.round) || g.round < 1) return false;
	if (!Array.isArray(g.log) || !g.log.every((line) => typeof line === "string")) return false;
	if (typeof g.ownership !== "object" || g.ownership === null || Array.isArray(g.ownership)) {
		return false;
	}
	// Hoisted out of the callback: property narrowing does not cross closures.
	const playerCount = g.players.length;
	if (!Object.values(g.ownership).every((holding) => isHoldingForSeats(holding, playerCount))) {
		return false;
	}
	if (!(g.debt === null || isNumber(g.debt))) return false;
	if (!(g.creditorId === null || isNumber(g.creditorId))) return false;
	if (!(g.winnerId === null || isNumber(g.winnerId))) return false;
	const lastRoll: unknown = g.lastRoll;
	if (lastRoll === null) {
		// Valid: no pending roll.
	} else if (typeof lastRoll === "object") {
		const roll = lastRoll as Record<string, unknown>;
		if (!isNumber(roll.d1) || !isNumber(roll.d2)) return false;
	} else {
		return false;
	}
	return true;
}

/** Shared tail validation for the v2/v3 payloads (decks onward). */
function isGameStateTail(value: unknown): boolean {
	const g = value as Record<string, unknown>;
	if (typeof g.decks !== "object" || g.decks === null) return false;
	const decks = g.decks as Record<string, unknown>;
	if (!DECK_KEYS.every((key) => isDeckState(decks[key]))) return false;
	if (!isModifiers(g.modifiers)) return false;
	if (!(g.pendingCard === null || isCardId(g.pendingCard))) return false;
	if (
		!(
			g.victoryReason === null ||
			g.victoryReason === "lastStanding" ||
			g.victoryReason === "turnLimit"
		)
	) {
		return false;
	}
	return true;
}

/**
 * v4 auction block: engine structure + seat existence against the loaded
 * roster (the engine guard documents seat checks as the caller's duty).
 */
function isAuctionForPlayers(value: unknown, playerCount: number): boolean {
	if (!isAuctionState(value)) return false;
	// isAuctionState narrowed `value` to AuctionState — read the seats directly.
	const seatOk = (id: number): boolean => isIntegerIn(id, 0, playerCount - 1);
	if (!value.order.every(seatOk)) return false;
	if (value.highBidderId !== null && !seatOk(value.highBidderId)) return false;
	return true;
}

/** Narrowing validation for the serialized v4 GameState (never trust storage). */
export function isGameState(value: unknown): value is GameState {
	if (!isCoreGame(value, isPlayerV3, PHASES_V4)) return false;
	if (!isGameStateTail(value)) return false;
	const g = value as Record<string, unknown>;
	// Cross-field invariant: the auction block exists exactly during the
	// awaitingAuction phase — a forged half-state can never boot or stall.
	if ((g.phase === "awaitingAuction") !== (g.auction !== null)) return false;
	const playerCount = (g.players as unknown[]).length;
	if (!(g.auction === null || isAuctionForPlayers(g.auction, playerCount))) return false;
	return true;
}

function isGameStateV1(value: unknown): boolean {
	return isCoreGame(value, isPlayerV1, PHASES_V3);
}

/** v2 validation, used only by the migration path (never for direct boots). */
function isGameStateV2(value: unknown): boolean {
	return isCoreGame(value, isPlayerV2, PHASES_V3) && isGameStateTail(value);
}

/** v3 validation, used only by the migration path (never for direct boots). */
function isGameStateV3(value: unknown): boolean {
	return isCoreGame(value, isPlayerV3, PHASES_V3) && isGameStateTail(value);
}

/** Upgrades a validated v1 payload to v2 (fresh decks, modifiers off). */
function upgradeV1toV2(v1: unknown): GameState {
	const legacy = v1 as Record<string, unknown>;
	return {
		players: (legacy.players as Record<string, unknown>[]).map((p) => ({
			...p,
			escapeThrusters: 0,
		})) as Player[],
		currentPlayerIndex: legacy.currentPlayerIndex as number,
		phase: legacy.phase as Phase,
		lastRoll: (legacy.lastRoll as GameState["lastRoll"]) ?? null,
		round: legacy.round as number,
		log: legacy.log as string[],
		ownership: legacy.ownership as GameState["ownership"],
		debt: (legacy.debt as number | null) ?? null,
		creditorId: (legacy.creditorId as number | null) ?? null,
		winnerId: (legacy.winnerId as number | null) ?? null,
		decks: createDecks(Math.random),
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		pendingCard: null,
		victoryReason: legacy.phase === "gameOver" ? "lastStanding" : null,
		auction: null,
	};
}

/**
 * Upgrades a validated v2 payload to v3: every legacy seat becomes a Human
 * commander with a null profile — the lossless default that reproduces
 * pre-M6 behaviour exactly. Re-validated as v3 before it can boot.
 */
function upgradeV2toV3(v2: GameState): GameState | null {
	const migrated: GameState = {
		...v2,
		players: v2.players.map((p) => ({ ...p, controller: "human", aiProfile: null })),
	};
	return isGameStateV3(migrated) ? migrated : null;
}

/**
 * Upgrades a validated v3 payload to v4: pre-M7 states never held an
 * auction, so `auction: null` is the lossless default. Re-validated as v4
 * before it can boot.
 */
function upgradeV3toV4(v3: GameState): GameState | null {
	const migrated: GameState = { ...v3, auction: null };
	return isGameState(migrated) ? migrated : null;
}

/** v1 → v2 → v3 → v4 chained migration (the review-mandated ordering). */
function migrateV1(v1: unknown): GameState | null {
	if (!isGameStateV1(v1)) return null;
	const v3 = upgradeV2toV3(upgradeV1toV2(v1));
	return v3 === null ? null : upgradeV3toV4(v3);
}

export function encodeSave(game: GameState): string {
	return JSON.stringify({ v: SAVE_VERSION, game });
}

/** Decodes a save payload; returns null for anything corrupt or foreign. */
export function decodeSave(raw: string | null): GameState | null {
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null) return null;
		const envelope = parsed as Record<string, unknown>;
		if (envelope.v === 1) return migrateV1(envelope.game);
		if (envelope.v === 2) {
			// Direct v2 → v4: validate the shipped v2 shape, seat defaults, auction.
			const v3 = isGameStateV2(envelope.game) ? upgradeV2toV3(envelope.game as GameState) : null;
			return v3 === null ? null : upgradeV3toV4(v3);
		}
		if (envelope.v === 3) {
			// Direct v3 → v4: validate the shipped v3 shape, then the auction default.
			const v4 = isGameStateV3(envelope.game) ? upgradeV3toV4(envelope.game as GameState) : null;
			return v4;
		}
		if (envelope.v !== SAVE_VERSION) return null;
		return isGameState(envelope.game) ? envelope.game : null;
	} catch {
		return null;
	}
}

function storage(): Storage | null {
	return typeof localStorage === "undefined" ? null : localStorage;
}

export function saveGame(game: GameState): void {
	const store = storage();
	if (!store) return;
	try {
		store.setItem(SAVE_KEY, encodeSave(game));
	} catch (error) {
		// Quota/private-mode failures must never break play.
		void error;
	}
}

export function loadGame(): GameState | null {
	const store = storage();
	if (!store) return null;
	try {
		return decodeSave(store.getItem(SAVE_KEY));
	} catch (error) {
		void error;
		return null;
	}
}

export function clearSave(): void {
	const store = storage();
	if (!store) return;
	try {
		store.removeItem(SAVE_KEY);
	} catch (error) {
		// Ignore removal failures.
		void error;
	}
}

/** Reads the persistent mute preference ("1" = muted); absent = unmuted. */
export function loadMutePref(): boolean {
	const store = storage();
	if (!store) return false;
	try {
		return store.getItem(MUTE_KEY) === "1";
	} catch (error) {
		void error;
		return false;
	}
}

/** Persists the mute preference; quota/private-mode failures degrade silently. */
export function storeMutePref(muted: boolean): void {
	const store = storage();
	if (!store) return;
	try {
		store.setItem(MUTE_KEY, muted ? "1" : "0");
	} catch (error) {
		void error;
	}
}

/**
 * Reads the persisted graphics preference. Returns null when absent,
 * corrupt, or foreign — the caller falls back to the detected default.
 */
export function loadGraphicsPref(): GraphicsMode | null {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(GRAPHICS_KEY);
		return isGraphicsMode(raw) ? raw : null;
	} catch (error) {
		void error;
		return null;
	}
}

/** Persists the graphics preference; quota/private-mode failures degrade silently. */
export function storeGraphicsPref(mode: GraphicsMode): void {
	const store = storage();
	if (!store) return;
	try {
		store.setItem(GRAPHICS_KEY, mode);
	} catch (error) {
		void error;
	}
}

/**
 * Reads the persisted AI pacing preference. Returns null when absent,
 * corrupt, or foreign — the caller falls back to Normal.
 */
export function loadAiSpeedPref(): AiSpeed | null {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(AI_SPEED_KEY);
		return isAiSpeed(raw) ? raw : null;
	} catch (error) {
		void error;
		return null;
	}
}

/** Persists the AI pacing preference; quota/private-mode failures degrade silently. */
export function storeAiSpeedPref(speed: AiSpeed): void {
	const store = storage();
	if (!store) return;
	try {
		store.setItem(AI_SPEED_KEY, speed);
	} catch (error) {
		void error;
	}
}
