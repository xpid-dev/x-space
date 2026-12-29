import { CARDS } from "$lib/engine/cards";
import { BLACK_HOLE_RELEASE_TURNS } from "$lib/engine/game";
import type {
	AuctionState,
	CardDeck,
	DiceRoll,
	GameState,
	LandingDecision,
	Ownership,
	PendingDebt,
	PlayerState,
	TradeOffer,
} from "$lib/engine/types";
import { BOARD_SIZE } from "$lib/engine/types";
import { migrateV1EnvelopeToV2, migrateV2EnvelopeToV3 } from "./save-migration";

/**
 * Save parsing & validation (extracted from persistence.ts in M7 so the
 * browser-I/O module stays lean): the strict, field-by-field envelope parser
 * — the single source of truth for what is lossless and resumable. Pure and
 * DOM-free (unit-tested without a browser); every failure returns null
 * (never throws) and the caller drops the key silently.
 *
 * Schema v3 (M7) adds the Orbital Auction state (`state.auction`) and the
 * envelope-level pending trade (`trade`). Legacy v1/v2 envelopes are
 * migrated in place (v1 → v2 → v3: seat defaults, then auction/trade nulls)
 * before the strict v3 validation; payloads missing or corrupting the new
 * fields are hand-edited corruption and rejected like any other.
 */

/** Envelope schema version — bump when the GameState shape changes incompatibly. */
export const SAVE_SCHEMA = 3;

/** What a save must carry to resume a match: engine state plus the pending view prompts. */
export interface SaveSnapshot {
	readonly state: GameState;
	/** Whether the active player already rolled this turn (End Turn stays gated). */
	readonly hasRolled: boolean;
	/** The landing prompt to re-present after resume (buy/upgrade/takeover), or null. */
	readonly decision: LandingDecision | null;
	/** The pending Direct Asset Trading offer to re-present after resume (M7), or null. */
	readonly trade: TradeOffer | null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInt(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

export function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

export function isCardId(value: unknown, deck?: CardDeck): boolean {
	if (typeof value !== "string") return false;
	const def = CARDS[value];
	return def !== undefined && (deck === undefined || def.deck === deck);
}

function parsePlayer(value: unknown): PlayerState | null {
	if (!isRecord(value)) return null;
	const {
		id,
		name,
		colorIndex,
		iconIndex,
		pos,
		credits,
		inBlackHole,
		blackHoleTurns,
		bankrupt,
		heldCards,
		controller,
		aiProfile,
	} = value;
	if (typeof id !== "string" || id === "") return null;
	if (typeof name !== "string" || name.length === 0 || name.length > 32) return null;
	if (!isInt(colorIndex, 0, 3) || !isInt(iconIndex, 0, 3)) return null;
	if (!isInt(pos, 0, BOARD_SIZE - 1)) return null;
	if (!isFiniteNumber(credits) || credits < 0) return null;
	if (!isBoolean(inBlackHole) || !isBoolean(bankrupt)) return null;
	if (!isInt(blackHoleTurns, 0, BLACK_HOLE_RELEASE_TURNS)) return null;
	if (!Array.isArray(heldCards) || !heldCards.every((card) => isCardId(card))) return null;
	// v2 seat fields are required (v1 migration injects them): a payload
	// missing or corrupting them is hand-edited corruption.
	if (controller !== "human" && controller !== "ai") return null;
	if (aiProfile !== "conservative" && aiProfile !== "aggressive") return null;
	return {
		id,
		name,
		colorIndex,
		iconIndex,
		pos,
		credits,
		inBlackHole,
		blackHoleTurns,
		bankrupt,
		heldCards: [...heldCards],
		controller,
		aiProfile,
	};
}

function parseDice(value: unknown): DiceRoll | null {
	if (value === null) return null;
	if (!Array.isArray(value) || value.length !== 2) return null;
	const [a, b] = value;
	if (!isFiniteNumber(a) || !isFiniteNumber(b)) return null;
	return [a, b];
}

function parseOwnership(
	value: unknown,
	ids: ReadonlySet<string>,
): Record<number, Ownership> | null {
	if (!isRecord(value)) return null;
	const ownership: Record<number, Ownership> = {};
	for (const [key, raw] of Object.entries(value)) {
		const index = Number(key);
		if (!/^\d+$/.test(key) || !isInt(index, 0, BOARD_SIZE - 1)) return null;
		if (!isRecord(raw)) return null;
		const { ownerId, outposts, starbase, mortgaged } = raw;
		if (typeof ownerId !== "string" || !ids.has(ownerId)) return null;
		if (!isInt(outposts, 0, 3) || !isBoolean(starbase) || !isBoolean(mortgaged)) return null;
		ownership[index] = {
			ownerId,
			outposts: outposts as Ownership["outposts"],
			starbase,
			mortgaged,
		};
	}
	return ownership;
}

function parsePendingDebt(value: unknown, ids: ReadonlySet<string>): PendingDebt | null {
	if (value === null) return null;
	if (!isRecord(value)) return null;
	const { playerId, creditorId, amount } = value;
	if (typeof playerId !== "string" || !ids.has(playerId)) return null;
	if (creditorId !== null && (typeof creditorId !== "string" || !ids.has(creditorId))) {
		return null;
	}
	if (!isFiniteNumber(amount) || amount <= 0) return null;
	return { playerId, creditorId, amount };
}

function parseAuction(value: unknown, ids: ReadonlySet<string>): AuctionState | null {
	if (value === null) return null;
	if (!isRecord(value)) return null;
	const { spaceIndex, currentBid, highBidderId, order, cursor, dropped } = value;
	if (!isInt(spaceIndex, 0, BOARD_SIZE - 1)) return null;
	if (!isInt(currentBid, 0, Number.MAX_SAFE_INTEGER)) return null;
	if (highBidderId !== null && (typeof highBidderId !== "string" || !ids.has(highBidderId))) {
		return null;
	}
	if (!Array.isArray(order) || order.length < 1 || order.length > 4) return null;
	if (!order.every((id) => typeof id === "string" && ids.has(id))) return null;
	if (new Set(order).size !== order.length) return null;
	if (!isInt(cursor, 0, order.length - 1)) return null;
	if (!Array.isArray(dropped)) return null;
	if (!dropped.every((id) => typeof id === "string" && ids.has(id))) return null;
	// Structural sanity: the rotation and the high bidder must still be live.
	for (const id of dropped) {
		if (!order.includes(id)) return null; // a dropper must be in the rotation
	}
	const cursorId = order[cursor];
	if (cursorId !== undefined && dropped.includes(cursorId)) return null;
	if (highBidderId !== null && dropped.includes(highBidderId)) return null;
	return {
		spaceIndex,
		currentBid,
		highBidderId,
		order: [...order],
		cursor,
		dropped: [...dropped],
	};
}

function parseTrade(value: unknown, ids: ReadonlySet<string>): TradeOffer | null {
	if (value === null) return null;
	if (!isRecord(value)) return null;
	const { fromId, toId, creditsFrom, creditsTo, spacesFrom, spacesTo, thrustersFrom, thrustersTo } =
		value;
	if (typeof fromId !== "string" || !ids.has(fromId)) return null;
	if (typeof toId !== "string" || !ids.has(toId)) return null;
	if (!isInt(creditsFrom, 0, Number.MAX_SAFE_INTEGER)) return null;
	if (!isInt(creditsTo, 0, Number.MAX_SAFE_INTEGER)) return null;
	if (!Array.isArray(spacesFrom) || !Array.isArray(spacesTo)) return null;
	if (
		!spacesFrom.every((i) => isInt(i, 0, BOARD_SIZE - 1)) ||
		!spacesTo.every((i) => isInt(i, 0, BOARD_SIZE - 1))
	) {
		return null;
	}
	if (!isInt(thrustersFrom, 0, 4) || !isInt(thrustersTo, 0, 4)) return null;
	return {
		fromId,
		toId,
		creditsFrom,
		creditsTo,
		spacesFrom: [...spacesFrom],
		spacesTo: [...spacesTo],
		thrustersFrom,
		thrustersTo,
	};
}

function parseDecision(value: unknown, ids: ReadonlySet<string>): LandingDecision | null {
	if (value === null) return null;
	if (!isRecord(value)) return null;
	const { kind, spaceIndex } = value;
	if (!isInt(spaceIndex, 0, BOARD_SIZE - 1)) return null;
	if (kind === "buy" || kind === "upgrade") return { kind, spaceIndex };
	if (kind === "takeover") {
		const { ownerId, price } = value;
		if (typeof ownerId !== "string" || !ids.has(ownerId)) return null;
		if (!isFiniteNumber(price) || price <= 0) return null;
		return { kind, spaceIndex, ownerId, price };
	}
	return null;
}

function parseDeckPiles(
	value: unknown,
	deck: CardDeck,
): { draw: string[]; discard: string[] } | null {
	if (!isRecord(value)) return null;
	const { draw, discard } = value;
	if (!Array.isArray(draw) || !Array.isArray(discard)) return null;
	if (!draw.every((id) => isCardId(id, deck)) || !discard.every((id) => isCardId(id, deck))) {
		return null;
	}
	return { draw: [...draw], discard: [...discard] };
}

/** Parse + validate a raw save payload. Returns null (never throws) for
 * truncation, wrong schema, corrupt fields, or terminal matches — the caller
 * treats null as "no resumable game" and drops the key. Legacy v1/v2
 * envelopes are migrated to v3 in place before validation. */
export function parseSave(raw: string): SaveSnapshot | null {
	return parseEnvelope(raw).snapshot;
}

export interface ParseResult {
	readonly snapshot: SaveSnapshot | null;
	/** True when the payload was a legacy v1/v2 envelope (loadSnapshot writes it back as v3). */
	readonly legacy: boolean;
}

export function parseEnvelope(raw: string): ParseResult {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return { snapshot: null, legacy: false };
	}
	if (!isRecord(data)) return { snapshot: null, legacy: false };
	// Legacy migrations run BEFORE the strict v3 validation: v1 → v2 → v3
	// (seat defaults, then auction/trade nulls); v2 → v3 directly.
	const legacy = data.schema === 1 || data.schema === 2;
	if (data.schema === 1) {
		const v2 = migrateV1EnvelopeToV2(data);
		data = v2 ? migrateV2EnvelopeToV3(v2) : null;
	} else if (data.schema === 2) {
		data = migrateV2EnvelopeToV3(data);
	}
	if (!isRecord(data) || data.schema !== SAVE_SCHEMA) {
		return { snapshot: null, legacy: false };
	}

	// The engine state lives in the envelope's `state` field; view flags sit beside it.
	const payload = data.state;
	if (!isRecord(payload)) return { snapshot: null, legacy };
	const {
		players,
		currentPlayerIndex,
		dice,
		turnCount,
		ownership,
		pendingDebt,
		auction,
		winnerId,
		endReason,
		modifiers,
		decks,
		round,
	} = payload;
	if (!Array.isArray(players) || players.length < 2 || players.length > 4)
		return { snapshot: null, legacy };
	const parsedPlayers: PlayerState[] = [];
	for (const player of players) {
		const parsed = parsePlayer(player);
		if (!parsed) return { snapshot: null, legacy };
		parsedPlayers.push(parsed);
	}
	const ids = new Set(parsedPlayers.map((p) => p.id));
	// Duplicate seat ids would dangle ownership references — corrupt by definition.
	if (ids.size !== parsedPlayers.length) return { snapshot: null, legacy };
	if (!isInt(currentPlayerIndex, 0, parsedPlayers.length - 1)) return { snapshot: null, legacy };
	const parsedDice = parseDice(dice);
	if (dice !== null && parsedDice === null) return { snapshot: null, legacy };
	if (!isInt(turnCount, 0, Number.MAX_SAFE_INTEGER)) return { snapshot: null, legacy };
	if (!isInt(round, 1, Number.MAX_SAFE_INTEGER)) return { snapshot: null, legacy };
	const parsedOwnership = parseOwnership(ownership, ids);
	if (!parsedOwnership) return { snapshot: null, legacy };
	const parsedDebt = parsePendingDebt(pendingDebt, ids);
	if (pendingDebt !== null && parsedDebt === null) return { snapshot: null, legacy };
	// v3 requires the auction field: the migration injects it, so a missing
	// (as opposed to null) value is hand-edited corruption.
	if (!("auction" in payload)) return { snapshot: null, legacy };
	const parsedAuction = parseAuction(auction, ids);
	if (auction !== null && parsedAuction === null) return { snapshot: null, legacy };

	// Finished matches are terminal and never resumable: the store clears the
	// save when the final transition lands, so any winner-bearing payload is
	// corrupt or stale — reject it outright.
	if (winnerId !== null) return { snapshot: null, legacy };
	if (endReason !== null && endReason !== "elimination" && endReason !== "turn-limit") {
		return { snapshot: null, legacy };
	}

	if (
		!isRecord(modifiers) ||
		!isBoolean(modifiers.quickStart) ||
		!isBoolean(modifiers.turnLimit) ||
		!isBoolean(modifiers.hostileTakeover)
	) {
		return { snapshot: null, legacy };
	}
	if (endReason === "turn-limit" && modifiers.turnLimit !== true) return { snapshot: null, legacy };

	if (!isRecord(decks)) return { snapshot: null, legacy };
	const anomaly = parseDeckPiles(decks.anomaly, "anomaly");
	const transmission = parseDeckPiles(decks.transmission, "transmission");
	if (!anomaly || !transmission) return { snapshot: null, legacy };

	if (!isBoolean(data.hasRolled)) return { snapshot: null, legacy };
	const decision = parseDecision(data.decision, ids);
	if (data.decision !== null && decision === null) return { snapshot: null, legacy };
	// v3 requires the envelope-level pending-trade field (same strictness as auction).
	if (!("trade" in data)) return { snapshot: null, legacy };
	const parsedTrade = parseTrade(data.trade, ids);
	if (data.trade !== null && parsedTrade === null) return { snapshot: null, legacy };

	const state: GameState = {
		players: parsedPlayers,
		currentPlayerIndex,
		dice: parsedDice,
		turnCount,
		ownership: parsedOwnership,
		pendingDebt: parsedDebt,
		auction: parsedAuction,
		winnerId: null,
		endReason: endReason === "elimination" || endReason === "turn-limit" ? endReason : null,
		modifiers: {
			quickStart: modifiers.quickStart,
			turnLimit: modifiers.turnLimit,
			hostileTakeover: modifiers.hostileTakeover,
		},
		decks: { anomaly, transmission },
		round,
	};
	return { snapshot: { state, hasRolled: data.hasRolled, decision, trade: parsedTrade }, legacy };
}
