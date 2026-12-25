import { BOARD_SIZE } from "$lib/engine/board";
import { CARD_DECKS } from "$lib/engine/cards";
import type { GameEvent, UpgradeLevel } from "$lib/engine/types";
import { isBool, isInt, isPlayerId, isRec, isStr, oneOf, validCardId } from "./saveFields";

const DEBT_REASONS = ["rent", "fuel", "card"] as const;

function parseIndexList(value: unknown): number[] | null {
	if (!Array.isArray(value)) return null;
	const result: number[] = [];
	for (const entry of value) {
		if (!isInt(entry, 0, BOARD_SIZE - 1)) return null;
		result.push(entry);
	}
	return result;
}

function parseThrusterList(value: unknown): string[] | null {
	if (!Array.isArray(value)) return null;
	const result: string[] = [];
	for (const entry of value) {
		const card = validCardId(entry);
		if (card?.effect.kind !== "thruster") return null;
		result.push(card.id);
	}
	return result;
}

export function parseEvent(value: unknown, playerCount: number): GameEvent | null | undefined {
	if (value === null) return null;
	if (!isRec(value) || !isStr(value.type)) return undefined;
	const pid = (key: string) => isPlayerId(value[key], playerCount);
	switch (value.type) {
		case "buy":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.price, 0)
			) {
				return undefined;
			}
			return {
				type: "buy",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				price: value.price as number,
			};
		case "pass":
			if (!pid("playerId") || !isInt(value.spaceIndex, 0, BOARD_SIZE - 1)) return undefined;
			return {
				type: "pass",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
			};
		case "rent":
			if (
				!pid("payerId") ||
				!pid("ownerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.amount, 0) ||
				!isBool(value.systemBonus)
			) {
				return undefined;
			}
			if (value.galaxyCount !== null && !isInt(value.galaxyCount, 1, 4)) return undefined;
			return {
				type: "rent",
				payerId: value.payerId as number,
				ownerId: value.ownerId as number,
				spaceIndex: value.spaceIndex as number,
				amount: value.amount as number,
				systemBonus: value.systemBonus as boolean,
				galaxyCount: value.galaxyCount as number | null,
			};
		case "debt":
			if (
				!pid("playerId") ||
				!isInt(value.amount, 0) ||
				!oneOf(value.reason, DEBT_REASONS) ||
				(value.creditorId !== null && !pid("creditorId"))
			) {
				return undefined;
			}
			return {
				type: "debt",
				playerId: value.playerId as number,
				amount: value.amount as number,
				reason: value.reason,
				creditorId: value.creditorId as number | null,
			};
		case "upgrade":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.level, 0, 4) ||
				!isInt(value.cost, 0)
			) {
				return undefined;
			}
			return {
				type: "upgrade",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				level: value.level as UpgradeLevel,
				cost: value.cost as number,
			};
		case "sell-upgrade":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.soldLevel, 1, 4) ||
				!isInt(value.amount, 0)
			) {
				return undefined;
			}
			return {
				type: "sell-upgrade",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				soldLevel: value.soldLevel as UpgradeLevel,
				amount: value.amount as number,
			};
		case "mortgage":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.amount, 0)
			) {
				return undefined;
			}
			return {
				type: "mortgage",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				amount: value.amount as number,
			};
		case "debt-settled":
			if (
				!pid("playerId") ||
				!isInt(value.amount, 0) ||
				(value.creditorId !== null && !pid("creditorId"))
			) {
				return undefined;
			}
			return {
				type: "debt-settled",
				playerId: value.playerId as number,
				amount: value.amount as number,
				creditorId: value.creditorId as number | null,
			};
		case "bankrupt":
			if (
				!pid("playerId") ||
				(value.creditorId !== null && !pid("creditorId")) ||
				!isInt(value.transferred, 0) ||
				(value.winnerId !== null && !pid("winnerId"))
			) {
				return undefined;
			}
			return {
				type: "bankrupt",
				playerId: value.playerId as number,
				creditorId: value.creditorId as number | null,
				transferred: value.transferred as number,
				winnerId: value.winnerId as number | null,
			};
		case "card":
		case "card-kept": {
			if (!pid("playerId") || !oneOf(value.deck, CARD_DECKS)) return undefined;
			const card = validCardId(value.cardId, value.deck);
			if (!card) return undefined;
			if (value.type === "card-kept") {
				return {
					type: "card-kept",
					playerId: value.playerId as number,
					cardId: card.id,
					deck: value.deck,
				};
			}
			if (value.amount !== undefined && !isInt(value.amount, 0)) return undefined;
			if (value.to !== undefined && !isInt(value.to, 0, BOARD_SIZE - 1)) return undefined;
			const event: GameEvent = {
				type: "card",
				playerId: value.playerId as number,
				cardId: card.id,
				deck: value.deck,
			};
			if (value.amount !== undefined) event.amount = value.amount;
			if (value.to !== undefined) event.to = value.to;
			return event;
		}
		case "takeover":
			if (
				!pid("playerId") ||
				!pid("sellerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.price, 0)
			) {
				return undefined;
			}
			return {
				type: "takeover",
				playerId: value.playerId as number,
				sellerId: value.sellerId as number,
				spaceIndex: value.spaceIndex as number,
				price: value.price as number,
			};
		case "auction-bid":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.amount, 1)
			) {
				return undefined;
			}
			return {
				type: "auction-bid",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				amount: value.amount as number,
			};
		case "auction-drop":
			if (!pid("playerId") || !isInt(value.spaceIndex, 0, BOARD_SIZE - 1)) return undefined;
			return {
				type: "auction-drop",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
			};
		case "auction-win":
			if (
				!pid("playerId") ||
				!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) ||
				!isInt(value.price, 1)
			) {
				return undefined;
			}
			return {
				type: "auction-win",
				playerId: value.playerId as number,
				spaceIndex: value.spaceIndex as number,
				price: value.price as number,
			};
		case "trade": {
			if (
				!pid("proposerId") ||
				!pid("recipientId") ||
				value.proposerId === value.recipientId ||
				!isInt(value.creditsProposer, 0) ||
				!isInt(value.creditsRecipient, 0)
			) {
				return undefined;
			}
			const spacesProposer = parseIndexList(value.spacesProposer);
			const spacesRecipient = parseIndexList(value.spacesRecipient);
			const thrustersProposer = parseThrusterList(value.thrustersProposer);
			const thrustersRecipient = parseThrusterList(value.thrustersRecipient);
			if (!spacesProposer || !spacesRecipient || !thrustersProposer || !thrustersRecipient) {
				return undefined;
			}
			return {
				type: "trade",
				proposerId: value.proposerId as number,
				recipientId: value.recipientId as number,
				creditsProposer: value.creditsProposer as number,
				creditsRecipient: value.creditsRecipient as number,
				spacesProposer,
				spacesRecipient,
				thrustersProposer,
				thrustersRecipient,
			};
		}
		case "trade-declined":
			if (!pid("proposerId") || !pid("recipientId")) return undefined;
			if (value.proposerId === value.recipientId) return undefined;
			return {
				type: "trade-declined",
				proposerId: value.proposerId as number,
				recipientId: value.recipientId as number,
			};
		case "time-limit":
			if (!pid("winnerId") || !isInt(value.round, 1)) return undefined;
			return {
				type: "time-limit",
				winnerId: value.winnerId as number,
				round: value.round as number,
			};
		default:
			return undefined;
	}
}
