/**
 * Save-envelope parsers. Pure and injectable-free: rebuild a fresh
 * `GameState` from untrusted JSON and reject anything structurally
 * unsafe for resume (see `persistence.ts` for the safety rules).
 * Serialization and storage I/O live in `persistence.ts`.
 */

import type { AuctionState } from "$lib/engine/auction";
import { SPACES } from "$lib/engine/board";
import { CARD_DECKS, type DeckId } from "$lib/engine/cards";
import { calculateRent } from "$lib/engine/economy";
import {
	AI_PROFILES,
	type AiProfileId,
	type ControllerType,
	SHIP_COLORS,
	SHIP_ICONS,
	type ShipIcon,
} from "$lib/engine/setup";
import type { TradeOffer } from "$lib/engine/trading";
import type { GameState, LandingInfo, Player, PropertyState } from "$lib/engine/types";
import { BOARD_SIZE } from "$lib/engine/types";
import { isBool, isInt, isRecord } from "./guards";

export interface PendingDebt {
	spaceIndex: number;
	ownerId: number;
	amount: number;
}

export interface SaveEnvelope {
	version: number;
	game: GameState;
	pendingAction: Exclude<
		LandingInfo,
		{ kind: "none" } | { kind: "rent" } | { kind: "card" }
	> | null;
	pendingDebt: PendingDebt | null;
	/** Card id of the pending CardDialog, rehydrated via `cardById` on resume. */
	pendingCardId: string | null;
	pendingAuction: AuctionState | null;
	pendingTrade: TradeOffer | null;
}

export type PendingAction = SaveEnvelope["pendingAction"];

/**
 * Parse seat identity. v1 saves predate controller/profile fields:
 * missing (or invalid) values default to Human/null so legacy matches
 * migrate losslessly. v2 is strict — an unknown controller, a missing
 * profile on an AI seat, or a profile on a Human seat rejects the save.
 */
function parseController(
	raw: Record<string, unknown>,
	version: number,
): { controller: ControllerType; aiProfile: AiProfileId | null } | null {
	if (version === 1) {
		const controller: ControllerType = raw.controller === "ai" ? "ai" : "human";
		const aiProfile: AiProfileId | null =
			controller === "ai"
				? AI_PROFILES.some((p) => p.id === raw.aiProfile)
					? (raw.aiProfile as AiProfileId)
					: "conservative"
				: null;
		return { controller, aiProfile };
	}
	if (raw.controller !== "human" && raw.controller !== "ai") return null;
	if (raw.controller === "ai") {
		return AI_PROFILES.some((p) => p.id === raw.aiProfile)
			? { controller: "ai", aiProfile: raw.aiProfile as AiProfileId }
			: null;
	}
	return raw.aiProfile === null || raw.aiProfile === undefined
		? { controller: "human", aiProfile: null }
		: null;
}

function parsePlayer(raw: unknown, id: number, version: number): Player | null {
	if (!isRecord(raw) || raw.id !== id) return null;
	if (typeof raw.name !== "string" || raw.name.trim().length === 0) return null;
	if (typeof raw.color !== "string" || !SHIP_COLORS.some((c) => c.hex === raw.color)) return null;
	if (typeof raw.icon !== "string" || !SHIP_ICONS.some((i) => i.id === raw.icon)) return null;
	const seat = parseController(raw, version);
	if (!seat) return null;
	if (!isInt(raw.position, 0, BOARD_SIZE - 1)) return null;
	if (!isInt(raw.credits, 0)) return null;
	if (!isBool(raw.inBlackHole) || !isInt(raw.blackHoleTurns, 0, 99) || !isBool(raw.bankrupt)) {
		return null;
	}
	if (!Array.isArray(raw.heldCards)) return null;
	const held: string[] = [];
	for (const heldId of raw.heldCards) {
		if (typeof heldId !== "string" || !isKnownCardId(heldId) || held.includes(heldId)) return null;
		held.push(heldId);
	}
	return {
		id,
		name: raw.name,
		color: raw.color,
		icon: raw.icon as ShipIcon,
		controller: seat.controller,
		aiProfile: seat.aiProfile,
		position: raw.position,
		credits: raw.credits,
		inBlackHole: raw.inBlackHole,
		blackHoleTurns: raw.blackHoleTurns,
		bankrupt: raw.bankrupt,
		heldCards: held,
	};
}

function isKnownCardId(id: string): boolean {
	return Object.values(CARD_DECKS)
		.flat()
		.some((c) => c.id === id);
}

function parseDeck(raw: unknown, deck: DeckId): GameState["decks"][DeckId] | null {
	if (!isRecord(raw) || !Array.isArray(raw.draw) || !Array.isArray(raw.discard)) return null;
	const seen = new Set<string>();
	for (const pile of [raw.draw, raw.discard]) {
		for (const id of pile) {
			if (typeof id !== "string") return null;
			if (!CARD_DECKS[deck].some((c) => c.id === id) || seen.has(id)) return null;
			seen.add(id);
		}
	}
	return { draw: [...(raw.draw as string[])], discard: [...(raw.discard as string[])] };
}

function parseProperties(raw: unknown, playerCount: number): Record<number, PropertyState> | null {
	if (!isRecord(raw)) return null;
	const out: Record<number, PropertyState> = {};
	for (const [key, value] of Object.entries(raw)) {
		const index = Number(key);
		const space = SPACES[index];
		if (
			!Number.isInteger(index) ||
			!space ||
			(space.kind !== "property" && space.kind !== "galaxy")
		) {
			return null;
		}
		if (!isRecord(value) || !isInt(value.ownerId, 0, playerCount - 1)) return null;
		if (!isInt(value.tier, 0, 4) || !isBool(value.mortgaged)) return null;
		if (space.kind === "galaxy" && value.tier !== 0) return null;
		out[index] = {
			ownerId: value.ownerId,
			tier: value.tier as PropertyState["tier"],
			mortgaged: value.mortgaged,
		};
	}
	return out;
}

/** Returns undefined for an invalid action (distinct from a legitimately absent one). */
export function parsePendingAction(raw: unknown): PendingAction | null | undefined {
	if (raw === null) return null;
	if (!isRecord(raw)) return undefined;
	const space = typeof raw.spaceIndex === "number" ? SPACES[raw.spaceIndex] : undefined;
	if (!space || (space.kind !== "property" && space.kind !== "galaxy")) return undefined;
	if (raw.kind === "buy") {
		return isInt(raw.price, 0) && raw.price === space.price
			? { kind: "buy", spaceIndex: space.index, price: space.price }
			: undefined;
	}
	if (raw.kind === "upgrade") {
		return isInt(raw.nextTier, 1, 4) && isInt(raw.cost, 0) && space.kind === "property"
			? {
					kind: "upgrade",
					spaceIndex: space.index,
					nextTier: raw.nextTier as 1 | 2 | 3 | 4,
					cost: raw.cost,
				}
			: undefined;
	}
	if (raw.kind === "upgrade-locked") {
		return isInt(raw.cost, 0) && space.kind === "property"
			? { kind: "upgrade-locked", spaceIndex: space.index, cost: raw.cost }
			: undefined;
	}
	if (raw.kind === "takeover") {
		return isInt(raw.ownerId, 0) && isInt(raw.price, 0) && space.kind === "property"
			? { kind: "takeover", spaceIndex: space.index, ownerId: raw.ownerId, price: raw.price }
			: undefined;
	}
	return undefined;
}

export function parseGame(raw: unknown, version: number): GameState | null {
	if (!isRecord(raw) || !Array.isArray(raw.players)) return null;
	const playerCount = raw.players.length;
	if (playerCount < 2 || playerCount > 4) return null;
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i++) {
		const player = parsePlayer(raw.players[i], i, version);
		if (!player) return null;
		players.push(player);
	}
	if (!isInt(raw.currentPlayerIndex, 0, playerCount - 1) || !isInt(raw.round, 1)) return null;
	if (!isRecord(raw.decks)) return null;
	const anomaly = parseDeck(raw.decks.anomaly, "anomaly");
	const transmission = parseDeck(raw.decks.transmission, "transmission");
	if (!anomaly || !transmission) return null;
	const properties = parseProperties(raw.properties, playerCount);
	if (!properties) return null;
	const modifiers = raw.modifiers;
	if (
		!isRecord(modifiers) ||
		!isBool(modifiers.quickStart) ||
		!isBool(modifiers.turnLimit) ||
		!isBool(modifiers.hostileTakeover)
	) {
		return null;
	}
	let dice: GameState["dice"] = null;
	if (raw.dice !== null) {
		if (Array.isArray(raw.dice) && raw.dice.length === 2 && raw.dice.every((d) => isInt(d, 1, 6))) {
			dice = [raw.dice[0] as number, raw.dice[1] as number];
		} else {
			return null;
		}
	}
	return {
		players,
		currentPlayerIndex: raw.currentPlayerIndex,
		dice,
		properties,
		decks: { anomaly, transmission },
		modifiers: {
			quickStart: modifiers.quickStart,
			turnLimit: modifiers.turnLimit,
			hostileTakeover: modifiers.hostileTakeover,
		},
		round: raw.round,
	};
}

/** Returns undefined for an invalid debt (distinct from a legitimately absent one). */
export function parsePendingDebt(raw: unknown, game: GameState): PendingDebt | null | undefined {
	if (raw === null) return null;
	if (!isRecord(raw)) return undefined;
	if (
		!isInt(raw.spaceIndex, 0, BOARD_SIZE - 1) ||
		!isInt(raw.ownerId, 0, game.players.length - 1)
	) {
		return undefined;
	}
	const owned = game.properties[raw.spaceIndex];
	if (!owned || owned.ownerId !== raw.ownerId) return undefined;
	// The amount must be exactly what the engine would charge now — a
	// tampered or stale debt must never resurrect a liquidation loop.
	if (!isInt(raw.amount, 1) || raw.amount !== calculateRent(game, raw.spaceIndex)) return undefined;
	return { spaceIndex: raw.spaceIndex, ownerId: raw.ownerId, amount: raw.amount };
}
