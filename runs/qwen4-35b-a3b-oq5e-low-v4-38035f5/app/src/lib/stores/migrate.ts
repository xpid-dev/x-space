/**
 * M7 persistence migration chain — pure, storage-free save validation and upgrade
 * (docs/8-milestone-trading-auctions.md §4).
 *
 * Schema history:
 *  - v1 (M4): envelope + state only.
 *  - v2 (M6): + per-seat AI configuration (`seats`, index-aligned) and the AI
 *    decision-stream snapshot (`aiRngState`).
 *  - v3 (M7): the GameState gains `auction` / `trade` pending-session fields.
 *
 * `migrateSavePayload` accepts any supported version and always returns a v3
 * payload (or null when corrupt/incompatible). v1 → v3 defaults every seat to
 * Human and nulls the AI stream; v2 → v3 and v1 → v3 inject `auction: null` /
 * `trade: null` into the state. RNG snapshots stay `number | null` (null ⇒
 * unseeded match resumes ambient). This module must stay free of runtime `$lib`
 * imports — Playwright specs import the storage keys straight from ./persistence.
 */
import type { AiSeatConfig } from "$lib/engine/ai";
import type { GameState } from "$lib/engine/types";

/** Current persisted schema version. */
export const SAVE_VERSION = 3;

export interface SavePayload {
	readonly version: number;
	/** Epoch ms of the last persisted transition (Setup "saved mission" readout). */
	readonly savedAt: number;
	/** Whether the victory debrief was already acknowledged (resume stays quiet). */
	readonly victoryAcked: boolean;
	/** Dice-stream snapshot; null ⇒ unseeded match resumes on Math.random. */
	readonly diceRngState: number | null;
	/** Deck-stream snapshot; null ⇒ unseeded match resumes on Math.random. */
	readonly deckRngState: number | null;
	/** M6: AI decision-stream snapshot; null ⇒ ambient AI tie-breaks on resume. */
	readonly aiRngState: number | null;
	/** M6: per-seat controller/profile config, index-aligned to `state.players`.
	 * v1 migrations default every seat to Human. */
	readonly seats: readonly AiSeatConfig[];
	readonly state: GameState;
}

/** Migration default for v1 seats (inlined so this module stays $lib-import-free). */
const DEFAULT_SEAT: AiSeatConfig = { controller: "human", profile: "conservative" };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSeatController(value: unknown): boolean {
	return value === "human" || value === "ai";
}

function isAiProfile(value: unknown): boolean {
	return value === "conservative" || value === "aggressive";
}

/** RNG snapshot: null (unseeded match) or a finite number — nothing else. */
function isRngSnapshot(value: unknown): value is number | null {
	return value === null || (typeof value === "number" && Number.isFinite(value));
}

/** Structural validation of the `seats` array (index-aligned to players). */
function isValidSeats(value: unknown, playerCount: number): value is AiSeatConfig[] {
	if (!Array.isArray(value) || value.length !== playerCount) {
		return false;
	}
	return value.every(
		(entry) => isRecord(entry) && isSeatController(entry.controller) && isAiProfile(entry.profile),
	);
}

/**
 * Structural validation of a deserialized GameState — shape-level, cheap. Covers the
 * v1-compatible core; v3-only fields (`auction`/`trade`) are checked separately by
 * isValidState so legacy states can be normalized before the strict pass.
 */
function isValidStateCore(value: unknown): value is GameState {
	if (!isRecord(value)) {
		return false;
	}
	if (!Array.isArray(value.players) || value.players.length < 2 || value.players.length > 4) {
		return false;
	}
	for (const player of value.players) {
		if (!isRecord(player)) {
			return false;
		}
		if (
			typeof player.id !== "number" ||
			typeof player.position !== "number" ||
			typeof player.credits !== "number" ||
			typeof player.bankrupt !== "boolean" ||
			!Array.isArray(player.hand)
		) {
			return false;
		}
	}
	if (
		typeof value.currentPlayerIndex !== "number" ||
		typeof value.round !== "number" ||
		!isRecord(value.ownership) ||
		!isRecord(value.decks)
	) {
		return false;
	}
	const decks = value.decks;
	for (const pile of [decks.anomaly, decks.subspace]) {
		if (!isRecord(pile) || !Array.isArray(pile.draw) || !Array.isArray(pile.discard)) {
			return false;
		}
	}
	if (!isRecord(value.modifiers)) {
		return false;
	}
	return Array.isArray(value.log);
}

/** v3 session fields: null or a well-formed record — never anything else. */
function isValidSessionFields(value: object): boolean {
	const record = value as Record<string, unknown>;
	const auctionOk =
		record.auction === null || record.auction === undefined || isRecord(record.auction);
	const tradeOk = record.trade === null || record.trade === undefined || isRecord(record.trade);
	return auctionOk && tradeOk;
}

/** Shared envelope fields validated for every supported version. */
interface SaveEnvelope {
	savedAt: number;
	victoryAcked: boolean;
	diceRngState: number | null;
	deckRngState: number | null;
	state: GameState;
}

function readEnvelope(parsed: unknown): SaveEnvelope | null {
	if (!isRecord(parsed)) {
		return null;
	}
	const { state, victoryAcked, savedAt, diceRngState, deckRngState } = parsed;
	if (!isValidStateCore(state)) {
		return null;
	}
	if (
		typeof victoryAcked !== "boolean" ||
		typeof savedAt !== "number" ||
		!Number.isFinite(savedAt)
	) {
		return null;
	}
	if (!isRngSnapshot(diceRngState) || !isRngSnapshot(deckRngState)) {
		return null;
	}
	return { savedAt, victoryAcked, diceRngState, deckRngState, state };
}

/**
 * Migrate any supported save (v1/v2/v3) into the v3 payload, or null when the
 * payload is corrupt, from a future version, or structurally invalid. Lossless by
 * construction: progress is never dropped, only defaulted (v1 seats/AI stream) or
 * normalized (v1/v2 missing the v3 session fields).
 */
export function migrateSavePayload(parsed: unknown): SavePayload | null {
	if (!isRecord(parsed)) {
		return null;
	}
	const version = parsed.version;
	if (version !== 1 && version !== 2 && version !== 3) {
		return null;
	}
	const envelope = readEnvelope(parsed);
	if (envelope === null) {
		return null;
	}
	const playerCount = envelope.state.players.length;

	// Seats: required from v2 on; v1 defaults every seat to Human.
	let seats: readonly AiSeatConfig[];
	if (version === 1) {
		seats = Array.from({ length: playerCount }, () => ({ ...DEFAULT_SEAT }));
	} else {
		if (!isValidSeats(parsed.seats, playerCount)) {
			return null;
		}
		seats = parsed.seats;
	}

	// AI decision stream: present from v2 on; v1 nulls it (ambient resume).
	const aiRngState = version === 1 ? null : parsed.aiRngState;
	if (!isRngSnapshot(aiRngState)) {
		return null;
	}

	// Normalize the v3 session fields into the state (legacy saves lack them).
	const state: GameState = {
		...envelope.state,
		auction: envelope.state.auction ?? null,
		trade: envelope.state.trade ?? null,
	};
	if (!isValidSessionFields(state)) {
		return null;
	}
	return {
		version: SAVE_VERSION,
		savedAt: envelope.savedAt,
		victoryAcked: envelope.victoryAcked,
		diceRngState: envelope.diceRngState,
		deckRngState: envelope.deckRngState,
		aiRngState,
		seats,
		state,
	};
}
