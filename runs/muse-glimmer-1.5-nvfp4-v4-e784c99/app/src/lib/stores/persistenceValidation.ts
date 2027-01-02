import { spaceAt } from "$lib/engine/board";
import { cardsForDeck } from "$lib/engine/cards";
import { isPurchasable } from "$lib/engine/economy";
import { BOARD_SIZE, type DeckId, type GameState, type Player } from "$lib/engine/types";
import { inBoardRange, isInt, isRecord } from "./guards";
import { isValidPendingTrade } from "./pendingTradeValidation";

const PHASES: readonly string[] = [
	"awaitingRoll",
	"awaitingBuy",
	"awaitingUpgrade",
	"awaitingCard",
	"awaitingAuction",
	"awaitingTakeover",
	"awaitingLiquidation",
	"awaitingEndTurn",
	"gameOver",
];

const HULLS: readonly string[] = ["vanguard", "cassini", "helios", "aegis"];

function isValidPlayer(
	value: unknown,
	seenIds: Set<string>,
	seenHulls: Set<string>,
	legacy = false,
): value is Player {
	if (!isRecord(value)) return false;
	if (typeof value.id !== "string" || !value.id || seenIds.has(value.id)) return false;
	// v1 saves predate seat controllers: accept (and ignore) any/absent
	// controller fields; migrateV1State overwrites them losslessly.
	if (!legacy) {
		if (value.controller !== "human" && value.controller !== "ai") return false;
		if (value.controller === "human" && value.aiProfile !== null) return false;
		if (
			value.controller === "ai" &&
			value.aiProfile !== "conservative" &&
			value.aiProfile !== "aggressive"
		)
			return false;
	}
	if (typeof value.name !== "string" || !value.name) return false;
	if (typeof value.hull !== "string" || !HULLS.includes(value.hull) || seenHulls.has(value.hull))
		return false;
	if (typeof value.color !== "string" || !value.color) return false;
	if (!isInt(value.index) || value.index < 0 || value.index >= 4) return false;
	if (!isInt(value.position) || value.position < 0 || value.position >= BOARD_SIZE) return false;
	if (typeof value.credits !== "number" || !Number.isFinite(value.credits) || value.credits < 0)
		return false;
	if (typeof value.inBlackHole !== "boolean" || typeof value.bankrupt !== "boolean") return false;
	if (!isInt(value.blackHoleTurns) || value.blackHoleTurns < 0 || value.blackHoleTurns > 3)
		return false;
	if (typeof value.hasEscapeThrusters !== "boolean") return false;
	seenIds.add(value.id);
	seenHulls.add(value.hull);
	return true;
}

function isValidPending(
	value: unknown,
	playerIds: Set<string>,
	players: readonly Player[],
): boolean {
	if (value === null) return true;
	if (!isRecord(value)) return false;
	const kind = value.kind;
	if (kind === "auction") {
		if (!isInt(value.spaceIndex) || value.spaceIndex < 0 || value.spaceIndex >= BOARD_SIZE)
			return false;
		if (!isPurchasable(spaceAt(value.spaceIndex))) return false;
		if (!isInt(value.currentBid) || value.currentBid < 0) return false;
		if (value.highBidderId !== null && !playerIds.has(value.highBidderId as string)) return false;
		if (typeof value.currentBidderId !== "string" || !playerIds.has(value.currentBidderId))
			return false;
		if (!Array.isArray(value.participants) || value.participants.length < 2) return false;
		if (value.participants.some((id) => typeof id !== "string" || !playerIds.has(id))) return false;
		if (new Set(value.participants).size !== value.participants.length) return false;
		if (!value.participants.includes(value.currentBidderId)) return false;
		if (value.highBidderId !== null && !value.participants.includes(value.highBidderId))
			return false;
		// A standing bid must be positive and within the high bidder's cash;
		// with no high bidder there must be no bid yet.
		if (value.highBidderId === null) return value.currentBid === 0;
		if (value.currentBid <= 0) return false;
		const highBidder = players.find((p) => p.id === value.highBidderId);
		if (!highBidder || value.currentBid > highBidder.credits) return false;
		return value.participants.every((id) => !players.find((p) => p.id === id)?.bankrupt);
	}
	if (kind === "buy" || kind === "upgrade" || kind === "takeover") {
		if (!isInt(value.spaceIndex) || value.spaceIndex < 0 || value.spaceIndex >= BOARD_SIZE)
			return false;
		if (!isPurchasable(spaceAt(value.spaceIndex))) return false;
		if (kind === "takeover" && (typeof value.ownerId !== "string" || !playerIds.has(value.ownerId)))
			return false;
		return true;
	}
	if (kind === "liquidation") {
		if (!isInt(value.spaceIndex) || value.spaceIndex < 0 || value.spaceIndex >= BOARD_SIZE)
			return false;
		if (typeof value.amount !== "number" || !Number.isFinite(value.amount) || value.amount < 0)
			return false;
		return (
			value.creditorId === null ||
			(typeof value.creditorId === "string" && playerIds.has(value.creditorId))
		);
	}
	return false;
}

function isValidDeck(value: unknown, deck: DeckId, thrustersHeld: boolean): boolean {
	if (!isRecord(value) || !Array.isArray(value.drawPile) || !Array.isArray(value.discardPile))
		return false;
	const drawPile: unknown[] = value.drawPile;
	const discardPile: unknown[] = value.discardPile;
	const all: unknown[] = [...drawPile, ...discardPile];
	if (all.some((id) => typeof id !== "string")) return false;
	if (new Set(all).size !== all.length) return false;
	const expected = new Set(cardsForDeck(deck).map((c) => c.id));
	if (deck === "subspace" && thrustersHeld) expected.delete("escape-thrusters");
	if (all.length !== expected.size) return false;
	return all.every((id) => typeof id === "string" && expected.has(id));
}

export function isValidGameState(
	value: unknown,
	legacy = false,
	requirePendingTrade = true,
): value is GameState {
	if (!isRecord(value)) return false;
	const { players } = value;
	if (!Array.isArray(players) || players.length < 2 || players.length > 4) return false;
	const seenIds = new Set<string>();
	const seenHulls = new Set<string>();
	if (!players.every((p) => isValidPlayer(p, seenIds, seenHulls, legacy))) return false;
	if (!players.every((p, i) => p.index === i)) return false;
	const playerIds = new Set(players.map((p) => p.id));
	if (
		!isInt(value.currentPlayerIndex) ||
		value.currentPlayerIndex < 0 ||
		value.currentPlayerIndex >= players.length
	)
		return false;
	if (typeof value.phase !== "string" || !PHASES.includes(value.phase)) return false;
	if (value.lastRoll !== null) {
		const r = value.lastRoll;
		if (!Array.isArray(r) || r.length !== 2 || r.some((d) => !isInt(d) || d < 1 || d > 6))
			return false;
	}
	if (value.lastMove !== null) {
		const m = value.lastMove;
		if (
			!isRecord(m) ||
			typeof m.playerId !== "string" ||
			!playerIds.has(m.playerId) ||
			!isInt(m.from) ||
			m.from < 0 ||
			m.from >= BOARD_SIZE ||
			!isInt(m.finalPosition) ||
			m.finalPosition < 0 ||
			m.finalPosition >= BOARD_SIZE ||
			!Array.isArray(m.steps) ||
			m.steps.some((s) => !isInt(s) || s < 0 || s >= BOARD_SIZE) ||
			typeof m.passedEarth !== "boolean" ||
			typeof m.trapped !== "boolean"
		)
			return false;
	}
	if (!isRecord(value.ownership)) return false;
	for (const [key, ownership] of Object.entries(value.ownership)) {
		const idx = Number(key);
		if (!isInt(idx) || !inBoardRange(idx) || !isPurchasable(spaceAt(idx))) return false;
		if (
			!isRecord(ownership) ||
			typeof ownership.ownerId !== "string" ||
			!playerIds.has(ownership.ownerId)
		)
			return false;
		if (!isInt(ownership.upgradeLevel) || ownership.upgradeLevel < 0 || ownership.upgradeLevel > 4)
			return false;
		if (typeof ownership.mortgaged !== "boolean") return false;
	}
	if (!isValidPending(value.pendingAction, playerIds, players)) return false;
	// Phase and pendingAction must agree, or a restored game would show no
	// dialog while its transition waits forever. Trade offers may only rest
	// in awaitingRoll / awaitingEndTurn with no pending action.
	const expectedPending: Record<string, string | null> = {
		awaitingRoll: null,
		awaitingBuy: "buy",
		awaitingUpgrade: "upgrade",
		awaitingCard: null,
		awaitingAuction: "auction",
		awaitingTakeover: "takeover",
		awaitingLiquidation: "liquidation",
		awaitingEndTurn: null,
		gameOver: null,
	};
	const pendingKind = isRecord(value.pendingAction) ? value.pendingAction.kind : null;
	if (expectedPending[value.phase] !== pendingKind) return false;
	if (value.pendingAction !== null) {
		const pa = value.pendingAction as Record<string, unknown>;
		if (
			(pa.kind === "buy" || pa.kind === "auction") &&
			isInt(pa.spaceIndex) &&
			Object.hasOwn(value.ownership, pa.spaceIndex)
		)
			return false; // buy/auction pendings only exist for unclaimed spaces
	}
	if (!legacy) {
		if (requirePendingTrade && !Object.hasOwn(value, "pendingTrade")) return false;
		if (value.pendingTrade !== undefined && !isValidPendingTrade(value, players)) return false;
	}
	if (
		value.winnerId !== null &&
		(typeof value.winnerId !== "string" || !playerIds.has(value.winnerId))
	)
		return false;
	if (value.lastRent !== null) {
		const r = value.lastRent;
		if (
			!isRecord(r) ||
			typeof r.payerId !== "string" ||
			!playerIds.has(r.payerId) ||
			typeof r.ownerId !== "string" ||
			!playerIds.has(r.ownerId) ||
			typeof r.amount !== "number" ||
			!Number.isFinite(r.amount) ||
			r.amount < 0 ||
			!isInt(r.spaceIndex) ||
			r.spaceIndex < 0 ||
			r.spaceIndex >= BOARD_SIZE
		)
			return false;
	}
	if (!isRecord(value.modifiers)) return false;
	const mods: Record<string, unknown> = value.modifiers;
	if (
		typeof mods.quickStart !== "boolean" ||
		typeof mods.turnLimit !== "boolean" ||
		typeof mods.hostileTakeover !== "boolean"
	)
		return false;
	if (!isInt(value.round) || value.round < 1) return false;
	if (!isRecord(value.decks)) return false;
	const thrustersHeld = players.some((p) => p.hasEscapeThrusters);
	if (!isValidDeck(value.decks.anomaly, "anomaly", false)) return false;
	if (!isValidDeck(value.decks.subspace, "subspace", thrustersHeld)) return false;
	if (value.lastCardDraw !== null) {
		const d = value.lastCardDraw;
		if (
			!isRecord(d) ||
			(d.deck !== "anomaly" && d.deck !== "subspace") ||
			typeof d.cardId !== "string" ||
			!cardsForDeck(d.deck).some((c) => c.id === d.cardId) ||
			typeof d.playerId !== "string" ||
			!playerIds.has(d.playerId)
		)
			return false;
	}
	return true;
}
