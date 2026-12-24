import { CARDS, DECK_IDS } from "$lib/engine/cards";
import { BOARD_SIZE } from "$lib/engine/types";
import { SAVE_VERSION, type SaveEnvelope } from "./persistence-schema";

/**
 * Milestone 4 persistence — deep shape validation of a raw parsed save.
 * Split out of the persistence hub so the ~280-line validator block stays a
 * cohesive unit. Pure: every check is a total function of the raw value, and
 * `validateEnvelope` returns null for anything corrupt, stale, or tampered —
 * callers must treat null as "no save" and drop the key.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isCardIdOfDeck(value: unknown, deck: "anomaly" | "transmission"): boolean {
	return typeof value === "string" && DECK_IDS[deck].includes(value) && CARDS[value]?.deck === deck;
}

/** Validates one roster entry against the engine's Player shape. */
function validPlayer(value: unknown, count: number): boolean {
	if (!isRecord(value)) return false;
	if (!isInt(value.id, 0, count - 1)) return false;
	if (typeof value.name !== "string" || value.name.length === 0 || value.name.length > 32)
		return false;
	if (!isInt(value.position, 0, BOARD_SIZE - 1)) return false;
	if (!isFiniteNumber(value.credits) || value.credits < 0) return false;
	if (typeof value.inBlackHole !== "boolean") return false;
	if (!isInt(value.blackHoleTurns, 0, 3)) return false;
	if (typeof value.bankrupt !== "boolean") return false;
	if (
		!isRecord(value.ship) ||
		typeof value.ship.color !== "string" ||
		typeof value.ship.icon !== "string"
	) {
		return false;
	}
	if (
		!Array.isArray(value.keptCards) ||
		!value.keptCards.every((id) => typeof id === "string" && CARDS[id] !== undefined)
	) {
		return false;
	}
	return true;
}

/** Validates the ownership map: dense ring-index keys, engine-shaped records. */
function validOwnership(value: unknown, count: number): boolean {
	if (!isRecord(value)) return false;
	for (const [key, record] of Object.entries(value)) {
		const index = Number(key);
		if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) return false;
		if (!isRecord(record)) return false;
		if (!isInt(record.ownerId, 0, count - 1)) return false;
		const upgrades = record.upgrades;
		if (
			upgrades !== 0 &&
			upgrades !== 1 &&
			upgrades !== 2 &&
			upgrades !== 3 &&
			upgrades !== "starbase"
		) {
			return false;
		}
		if (typeof record.mortgaged !== "boolean") return false;
	}
	return true;
}

/** Validates one deck: every pile id belongs to the deck, no duplicates. */
function validDeck(value: unknown, deck: "anomaly" | "transmission"): boolean {
	if (!isRecord(value)) return false;
	for (const pile of [value.drawPile, value.discardPile]) {
		if (!Array.isArray(pile)) return false;
		const seen = new Set<string>();
		for (const id of pile) {
			if (!isCardIdOfDeck(id, deck) || seen.has(id)) return false;
			seen.add(id);
		}
	}
	return true;
}

/** Validates the pending landing prompt (null is always fine). */
function validPrompt(value: unknown, count: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	switch (value.kind) {
		case "buy":
		case "upgrade":
			return isInt(value.spaceIndex, 0, BOARD_SIZE - 1);
		case "card":
			return (
				(value.deck === "anomaly" || value.deck === "transmission") &&
				isCardIdOfDeck(value.cardId, value.deck === "anomaly" ? "anomaly" : "transmission")
			);
		case "takeover":
			return (
				isInt(value.spaceIndex, 0, BOARD_SIZE - 1) &&
				isFiniteNumber(value.price) &&
				isInt(value.ownerId, 0, count - 1)
			);
		default:
			return false;
	}
}

/** Validates a persisted AuctionState (Milestone 7, v3 only). */
function validAuction(value: unknown, count: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (!isInt(value.spaceIndex, 0, BOARD_SIZE - 1)) return false;
	if (!isFiniteNumber(value.listPrice) || value.listPrice <= 0) return false;
	if (!isInt(value.minBid, 1, Number.MAX_SAFE_INTEGER)) return false;
	if (!isInt(value.increment, 1, Number.MAX_SAFE_INTEGER)) return false;
	if (!isFiniteNumber(value.highBid) || value.highBid < 0) return false;
	if (!Array.isArray(value.eligible) || value.eligible.length === 0) return false;
	const seen = new Set<number>();
	for (const id of value.eligible) {
		if (!isInt(id, 0, count - 1) || seen.has(id)) return false;
		seen.add(id);
	}
	if (!isInt(value.pointer, 0, value.eligible.length - 1)) return false;
	// The high bidder is either absent or still standing in the auction
	// (dropping voids a bid) and always covers at least the opening bid.
	if (value.highBidderId === null) return value.highBid === 0;
	if (!isInt(value.highBidderId, 0, count - 1)) return false;
	if (!seen.has(value.highBidderId)) return false;
	return value.highBid >= value.minBid;
}

/** Validates one side of a TradeProposal's world lists (v3 only). */
function validWorldList(value: unknown): boolean {
	if (!Array.isArray(value)) return false;
	const seen = new Set<number>();
	for (const index of value) {
		if (!isInt(index, 0, BOARD_SIZE - 1) || seen.has(index)) return false;
		seen.add(index);
	}
	return true;
}

/** Validates a persisted TradeProposal (Milestone 7, v3 only). */
function validTradeProposal(value: unknown, count: number): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (!isInt(value.proposerId, 0, count - 1)) return false;
	if (!isInt(value.recipientId, 0, count - 1)) return false;
	if (value.proposerId === value.recipientId) return false;
	if (!isFiniteNumber(value.creditsA) || value.creditsA < 0) return false;
	if (!isFiniteNumber(value.creditsB) || value.creditsB < 0) return false;
	if (!validWorldList(value.spacesA) || !validWorldList(value.spacesB)) return false;
	return isInt(value.thrusters, 0, Number.MAX_SAFE_INTEGER);
}

/** Validates the cached StartOptions (null is always fine).
 * `count` cross-checks the seat arrays: a controllers/aiProfiles list whose
 * length disagrees with the crew would leave seats reading undefined (RFC
 * review blocking #4), so mismatched or tampered lists fail validation.
 * `legacy` skips the v2-only seat fields — v1 payloads never carry them.
 */
function validStartOptions(value: unknown, count: number, legacy: boolean): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	if (
		value.names !== undefined &&
		(!Array.isArray(value.names) || !value.names.every((n) => typeof n === "string"))
	) {
		return false;
	}
	if (
		value.ships !== undefined &&
		(!Array.isArray(value.ships) ||
			!value.ships.every(
				(s) => isRecord(s) && typeof s.color === "string" && typeof s.icon === "string",
			))
	) {
		return false;
	}
	if (value.modifiers !== undefined) {
		if (!isRecord(value.modifiers)) return false;
		for (const flag of Object.values(value.modifiers)) {
			if (typeof flag !== "boolean") return false;
		}
	}
	if (!legacy) {
		if (
			value.controllers !== undefined &&
			(!Array.isArray(value.controllers) ||
				value.controllers.length !== count ||
				!value.controllers.every((c) => c === "human" || c === "ai"))
		) {
			return false;
		}
		if (
			value.aiProfiles !== undefined &&
			(!Array.isArray(value.aiProfiles) ||
				value.aiProfiles.length !== count ||
				!value.aiProfiles.every((p) => p === "conservative" || p === "aggressive"))
		) {
			return false;
		}
	}
	return true;
}

/**
 * Deep shape validation of a raw parsed save. Returns the envelope when the
 * whole structure is engine-consistent, null for anything corrupt, stale, or
 * tampered — callers must treat null as "no save" and drop the key.
 * `version` selects the schema generation: 1 (Milestone 4, no seat metadata,
 * no negotiations), 2 (Milestone 6, seat metadata), 3 (Milestone 7, current —
 * persisted auction/pendingTrade required).
 */
export function validateEnvelope(
	raw: unknown,
	version: number = SAVE_VERSION,
): SaveEnvelope | null {
	if (!isRecord(raw) || raw.v !== version) return null;
	if (!isFiniteNumber(raw.savedAt)) return null;
	if (!isInt(raw.playerCount, 2, 4)) return null;
	const count = raw.playerCount;

	const state = raw.state;
	if (!isRecord(state)) return null;
	if (!Array.isArray(state.players) || state.players.length !== count) return null;
	if (!state.players.every((player) => validPlayer(player, count))) return null;
	if (!isInt(state.currentPlayerIndex, 0, count - 1)) return null;
	if (state.dice !== null) {
		if (
			!Array.isArray(state.dice) ||
			state.dice.length !== 2 ||
			!state.dice.every((face) => isInt(face, 1, 6))
		) {
			return null;
		}
	}
	if (!validOwnership(state.ownership, count)) return null;
	if (state.phase !== "playing" && state.phase !== "victory") return null;
	if (state.winnerId !== null && !isInt(state.winnerId, 0, count - 1)) return null;
	if (
		state.victoryBy !== null &&
		state.victoryBy !== "elimination" &&
		state.victoryBy !== "round-limit"
	) {
		return null;
	}
	if (state.debt !== null) {
		if (!isRecord(state.debt) || !isFiniteNumber(state.debt.amount) || state.debt.amount <= 0)
			return null;
		if (state.debt.creditorId !== null && !isInt(state.debt.creditorId, 0, count - 1)) return null;
	}
	if (!isRecord(state.modifiers)) return null;
	for (const key of ["quickStart", "turnLimit", "hostileTakeover"]) {
		if (typeof state.modifiers[key] !== "boolean") return null;
	}
	if (!isInt(state.round, 1, Number.MAX_SAFE_INTEGER)) return null;
	if (!isRecord(state.decks)) return null;
	if (
		!validDeck(state.decks.anomaly, "anomaly") ||
		!validDeck(state.decks.transmission, "transmission")
	) {
		return null;
	}
	// A match in progress must have at least two solvent ships (engine invariant).
	if (state.phase === "playing") {
		const solvent = (state.players as readonly unknown[]).filter(
			(player) => isRecord(player) && player.bankrupt !== true,
		).length;
		if (solvent < 2) return null;
	}
	if (!validPrompt(raw.prompt, count)) return null;
	if (!validStartOptions(raw.startOptions, count, version === 1)) return null;
	if (!Array.isArray(raw.log) || !raw.log.every((line) => typeof line === "string")) return null;
	// Milestone 7: v3 requires the persisted negotiation fields; v1/v2 never
	// carried them (migration injects nulls), and v2 payloads that somehow grew
	// them are re-stamped by migrateSaveV2 rather than trusted here.
	if (version >= 3) {
		if (!validAuction(state.auction, count)) return null;
		if (!validTradeProposal(state.pendingTrade, count)) return null;
	}

	return raw as unknown as SaveEnvelope;
}
