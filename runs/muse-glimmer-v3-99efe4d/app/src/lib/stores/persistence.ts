/**
 * Auto-save / resume persistence for Space Monopoly.
 *
 * Pure and injectable: `StorageLike` is a minimal localStorage-shaped
 * interface so unit tests can drive it with a fake. The view layer owns
 * the save lifecycle (gated `$effect` + explicit clears); this module
 * only serializes, validates, and restores.
 *
 * Safety rules (from the M4 review):
 * - Validation, not cast: `parseSave` rebuilds a fresh `GameState` and
 *   rejects anything structurally unsafe for resume.
 * - `pendingAction` is discriminated to the kinds LandingDialog can
 *   resolve (buy / upgrade / upgrade-locked / takeover) — restoring a
 *   `rent` or `card` pending would strand Roll / End Turn forever.
 * - `pendingDebt` must agree with the saved ownership and the rent the
 *   engine computes for it.
 * - Finished matches are never offered for resume.
 * - Every storage touch is wrapped: corrupt data, quota errors, or a
 *   throwing storage backend return `null` instead of crashing.
 */

import type { AuctionState } from "$lib/engine/auction";
import { cardById } from "$lib/engine/cards";
import { turnLimitWinner, winnerId } from "$lib/engine/economy";
import type { TradeOffer } from "$lib/engine/trading";
import type { GameState } from "$lib/engine/types";
import { isRecord } from "./guards";
import {
	type PendingAction,
	type PendingDebt,
	parseGame,
	parsePendingAction,
	parsePendingDebt,
	type SaveEnvelope,
} from "./parse";
import { parsePendingAuction, parsePendingTrade } from "./pendingMarket";

export type { PendingDebt, SaveEnvelope } from "./parse";

export const SAVE_VERSION = 3;
export const SAVE_KEY = `x-space:save:v${SAVE_VERSION}`;
/** Pre-v3 key; still read for lossless migration, removed once migrated. */
export const PREVIOUS_SAVE_KEY = "x-space:save:v2";
/** Pre-v2 key; still read for lossless migration, removed once migrated. */
export const LEGACY_SAVE_KEY = "x-space:save:v1";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export function parseSave(raw: string | null): SaveEnvelope | null {
	if (raw === null) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (
		!isRecord(parsed) ||
		(parsed.version !== 1 && parsed.version !== 2 && parsed.version !== SAVE_VERSION)
	)
		return null;
	const game = parseGame(parsed.game, parsed.version as number);
	if (!game) return null;
	if (winnerId(game) !== null || turnLimitWinner(game) !== null) return null;
	const pendingAction = parsePendingAction(parsed.pendingAction);
	if (pendingAction === undefined) return null;
	const pendingDebt = parsePendingDebt(parsed.pendingDebt, game);
	if (pendingDebt === undefined) return null;
	let pendingCardId: string | null = null;
	if (parsed.pendingCardId !== null) {
		if (typeof parsed.pendingCardId !== "string") return null;
		try {
			cardById(parsed.pendingCardId);
			pendingCardId = parsed.pendingCardId;
		} catch {
			// Unknown card id: drop only the pending card, keep the match.
			pendingCardId = null;
		}
	}
	// Untrusted pending market state must never throw out of the
	// restore path: a throwing parser rejects the save (loadSave then
	// falls back to an older key) instead of crashing Resume.
	let pendingAuction: ReturnType<typeof parsePendingAuction>;
	let pendingTrade: ReturnType<typeof parsePendingTrade>;
	try {
		pendingAuction = parsePendingAuction(parsed.pendingAuction, game);
		pendingTrade = parsePendingTrade(parsed.pendingTrade, game);
	} catch {
		return null;
	}
	if (pendingAuction === undefined || pendingTrade === undefined) return null;
	// Pending states are mutually exclusive: an auction/trade replaces
	// any landing/debt/card offer, so co-presence is a corrupt save.
	if ((pendingAuction || pendingTrade) && (pendingAction || pendingDebt || pendingCardId))
		return null;
	if (pendingAuction && pendingTrade) return null;
	return {
		version: SAVE_VERSION,
		game,
		pendingAction,
		pendingDebt,
		pendingCardId,
		pendingAuction,
		pendingTrade,
	};
}

export function serializeSave(
	game: GameState,
	pendingAction: PendingAction,
	pendingDebt: PendingDebt | null,
	pendingCardId: string | null,
	pendingAuction: AuctionState | null = null,
	pendingTrade: TradeOffer | null = null,
): string {
	return JSON.stringify({
		version: SAVE_VERSION,
		game,
		pendingAction,
		pendingDebt,
		pendingCardId,
		pendingAuction,
		pendingTrade,
	});
}

function safeGet(storage: StorageLike, key: string): string | null {
	try {
		return storage.getItem(key);
	} catch {
		return null;
	}
}

function safeRemove(storage: StorageLike, key: string): void {
	try {
		storage.removeItem(key);
	} catch {
		// Storage is already broken; nothing more to do.
	}
}

/**
 * Read newest first (v3, then v2, then legacy v1). A corrupt newer
 * save never blocks a valid older one; a successfully migrated older
 * save removes the older key(s) so they cannot be orphaned.
 */
export function loadSave(storage: StorageLike): SaveEnvelope | null {
	const keys = [SAVE_KEY, PREVIOUS_SAVE_KEY, LEGACY_SAVE_KEY];
	const raws = keys.map((key) => safeGet(storage, key));
	for (const [index, raw] of raws.entries()) {
		if (raw === null) continue;
		const envelope = parseSave(raw);
		if (envelope) {
			// Drop older saves, and the source itself when it is the
			// oldest key (migrated v1 must not be orphaned).
			for (let other = index + 1; other < keys.length; other++) {
				safeRemove(storage, keys[other] as string);
			}
			if (index === keys.length - 1) safeRemove(storage, keys[index] as string);
			for (let newer = 0; newer < index; newer++) {
				if (raws[newer] !== null) safeRemove(storage, keys[newer] as string);
			}
			return envelope;
		}
	}
	for (const [index, raw] of raws.entries()) {
		if (raw !== null) safeRemove(storage, keys[index] as string);
	}
	return null;
}

export function saveSave(
	storage: StorageLike,
	game: GameState,
	pendingAction: PendingAction,
	pendingDebt: PendingDebt | null,
	pendingCardId: string | null,
	pendingAuction: AuctionState | null = null,
	pendingTrade: TradeOffer | null = null,
): void {
	try {
		storage.setItem(
			SAVE_KEY,
			serializeSave(game, pendingAction, pendingDebt, pendingCardId, pendingAuction, pendingTrade),
		);
		storage.removeItem(PREVIOUS_SAVE_KEY);
		storage.removeItem(LEGACY_SAVE_KEY);
	} catch {
		// Quota / private-mode failures must never break a turn.
	}
}

export function clearSave(storage: StorageLike): void {
	safeRemove(storage, SAVE_KEY);
	safeRemove(storage, PREVIOUS_SAVE_KEY);
	safeRemove(storage, LEGACY_SAVE_KEY);
}

export function defaultStorage(): StorageLike | null {
	try {
		return typeof localStorage !== "undefined" ? localStorage : null;
	} catch {
		return null;
	}
}
