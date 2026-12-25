import { isShipColor, isShipIcon, MAX_PLAYER_NAME } from "$lib/engine/setup";
import { tradeOfferError } from "$lib/engine/trade";
import type {
	GameModifiers,
	GamePhase,
	GameState,
	Player,
	PlayerSetup,
	VictoryReason,
} from "$lib/engine/types";
import type { LogEntry, LogTone } from "./log";
import { parseEvent } from "./saveEvent";
import {
	isInt,
	isPlayerId,
	isRec,
	isStr,
	oneOf,
	parseDebt,
	parseDecks,
	parseModifiers,
	parseMove,
	parseOwnership,
	parsePendingCard,
	parsePlayer,
	parsePrompt,
	parseRoll,
	parseSeatMetadata,
} from "./saveFields";
import { migrateV1ToV2, migrateV2ToV3, SAVE_SCHEMA_VERSION } from "./saveMigration";
import { parsePendingAuction, parsePendingTrade } from "./saveTrading";
import type { LastGameConfig } from "./storeTypes";

export { SAVE_SCHEMA_VERSION } from "./saveMigration";
export const LOG_LIMIT = 60;

export interface SavePayload {
	schemaVersion: number;
	savedAt: number;
	state: GameState;
	lastConfig: LastGameConfig | null;
	log: LogEntry[];
}

const PHASES: readonly GamePhase[] = [
	"awaiting-roll",
	"awaiting-end-turn",
	"black-hole-choice",
	"buy-decision",
	"upgrade-decision",
	"liquidation",
	"card-draw",
	"takeover-decision",
	"auction",
	"trade-review",
	"game-over",
];
const VICTORY_REASONS: readonly VictoryReason[] = ["elimination", "turn-limit"];
const LOG_TONES: readonly LogTone[] = [
	"info",
	"move",
	"warp",
	"trap",
	"credit",
	"turn",
	"buy",
	"rent",
	"upgrade",
	"debt",
	"victory",
	"card",
	"takeover",
	"auction",
	"trade",
	"time-limit",
];

function parseLog(value: unknown): LogEntry[] {
	if (!Array.isArray(value)) return [];
	const entries: LogEntry[] = [];
	for (const entry of value) {
		if (!isRec(entry)) continue;
		if (!isInt(entry.id, 0) || !isStr(entry.text) || !oneOf(entry.tone, LOG_TONES)) continue;
		if (entry.text.length === 0 || entry.text.length > 500) continue;
		entries.push({ id: entry.id, text: entry.text, tone: entry.tone });
	}
	return entries.slice(-LOG_LIMIT);
}

function parseLastConfig(value: unknown): LastGameConfig | null {
	if (value === null || value === undefined || !isRec(value)) return null;
	if (!isInt(value.count, 2, 4)) return null;
	const modifiers = parseModifiers(value.modifiers);
	if (!modifiers || !Array.isArray(value.players) || value.players.length !== value.count) {
		return null;
	}
	const players: PlayerSetup[] = [];
	for (const entry of value.players) {
		if (!isRec(entry) || !isStr(entry.name) || entry.name.length > MAX_PLAYER_NAME) return null;
		if (!isStr(entry.color) || !isShipColor(entry.color)) return null;
		if (!isStr(entry.icon) || !isShipIcon(entry.icon)) return null;
		const seat = parseSeatMetadata(entry);
		if (!seat) return null;
		players.push({ name: entry.name, color: entry.color, icon: entry.icon, ...seat });
	}
	return { count: value.count as 2 | 3 | 4, players, modifiers };
}

export function parseState(value: unknown): GameState | null {
	if (!isRec(value) || !Array.isArray(value.players)) return null;
	if (value.players.length < 2 || value.players.length > 4) return null;
	const players: Player[] = [];
	for (let index = 0; index < value.players.length; index += 1) {
		const player = parsePlayer(value.players[index], index);
		if (!player) return null;
		players.push(player);
	}
	const count = players.length;
	if (!isInt(value.currentPlayerIndex, 0, count - 1)) return null;
	if (!oneOf(value.phase, PHASES)) return null;
	if (!isInt(value.round, 1)) return null;
	const modifiers: GameModifiers | null = parseModifiers(value.modifiers);
	if (!modifiers) return null;
	const ownership = parseOwnership(value.ownership, count);
	if (!ownership) return null;
	const lastRoll = parseRoll(value.lastRoll);
	const pendingRoll = parseRoll(value.pendingRoll);
	if (lastRoll === undefined || pendingRoll === undefined) return null;
	const lastMove = parseMove(value.lastMove, count);
	if (lastMove === undefined) return null;
	const debt = parseDebt(value.debt, count);
	const prompt = parsePrompt(value.pendingPrompt, count);
	if (debt === undefined || prompt === undefined) return null;
	const pendingCard = parsePendingCard(value.pendingCard, count);
	const lastCard = parsePendingCard(value.lastCard, count);
	if (pendingCard === undefined || lastCard === undefined) return null;
	const lastEvent = parseEvent(value.lastEvent, count);
	if (lastEvent === undefined) return null;
	const decks = parseDecks(value.decks);
	if (!decks) return null;
	const seenThrusters = new Set<string>();
	for (const deck of Object.values(decks)) {
		for (const id of [...deck.drawPile, ...deck.discardPile]) seenThrusters.add(id);
	}
	for (const player of players) {
		for (const id of player.heldThrusters) {
			if (seenThrusters.has(id)) return null;
			seenThrusters.add(id);
		}
	}
	const pendingAuction = parsePendingAuction(
		value.pendingAuction,
		players,
		ownership,
		value.currentPlayerIndex,
	);
	if (pendingAuction === undefined) return null;
	const pendingTrade = parsePendingTrade(value.pendingTrade, players, value.currentPlayerIndex);
	if (pendingTrade === undefined) return null;
	if (
		pendingTrade &&
		tradeOfferError(
			{ players, ownership },
			pendingTrade.proposerId,
			pendingTrade.recipientId,
			pendingTrade.offer,
		) !== null
	) {
		return null;
	}
	const winnerId = value.winnerId;
	const victoryReason = value.victoryReason;
	if (winnerId !== null && !isPlayerId(winnerId, count)) return null;
	if (victoryReason !== null && !oneOf(victoryReason, VICTORY_REASONS)) return null;

	const phase = value.phase;
	if ((phase === "liquidation") !== (debt !== null)) return null;
	if ((phase === "card-draw") !== (pendingCard !== null)) return null;
	if ((phase === "auction") !== (pendingAuction !== null)) return null;
	if ((phase === "trade-review") !== (pendingTrade !== null)) return null;
	if (phase === "auction" && (pendingRoll !== null || pendingCard !== null)) return null;
	if (phase === "trade-review" && (pendingRoll !== null || pendingCard !== null)) return null;
	const promptPhase =
		phase === "buy-decision" || phase === "upgrade-decision" || phase === "takeover-decision";
	if (promptPhase !== (prompt !== null)) return null;
	if (prompt && prompt.playerId !== value.currentPlayerIndex) return null;
	if (phase === "game-over") {
		if (winnerId === null || victoryReason === null) return null;
	} else if (winnerId !== null || victoryReason !== null) {
		return null;
	}
	if (phase === "black-hole-choice" && pendingRoll === null) return null;
	if (phase === "liquidation" && debt) {
		const debtor = players[value.currentPlayerIndex];
		if (debt.creditorId !== null && debt.creditorId === debtor?.id) return null;
	}

	return {
		players,
		currentPlayerIndex: value.currentPlayerIndex,
		phase,
		lastRoll,
		pendingRoll,
		lastMove,
		ownership,
		debt,
		pendingPrompt: prompt,
		pendingAuction,
		pendingTrade,
		winnerId,
		victoryReason,
		modifiers,
		round: value.round,
		decks,
		pendingCard,
		lastCard,
		lastEvent,
	};
}

export function parseSave(raw: string): SavePayload | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRec(parsed)) return null;
	let candidate: unknown = parsed;
	if (isRec(candidate) && candidate.schemaVersion === 1) candidate = migrateV1ToV2(candidate);
	if (isRec(candidate) && candidate.schemaVersion === 2) candidate = migrateV2ToV3(candidate);
	if (!isRec(candidate) || candidate.schemaVersion !== SAVE_SCHEMA_VERSION) return null;
	if (!isInt(candidate.savedAt, 0)) return null;
	const state = parseState(candidate.state);
	if (!state) return null;
	return {
		schemaVersion: SAVE_SCHEMA_VERSION,
		savedAt: candidate.savedAt,
		state,
		lastConfig: parseLastConfig(candidate.lastConfig),
		log: parseLog(candidate.log),
	};
}
