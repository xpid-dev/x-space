import { auctionMinIncrement, auctionStartBid } from "$lib/engine/auction";
import { BOARD_SIZE, getSpace } from "$lib/engine/board";
import type {
	Ownership,
	PendingAuction,
	PendingTrade,
	Player,
	TradeOffer,
	TradeResumePhase,
} from "$lib/engine/types";
import { isInt, isPlayerId, isRec, isStr, oneOf } from "./saveFields";

function parseSpaces(value: unknown): number[] | null {
	if (!Array.isArray(value)) return null;
	const result: number[] = [];
	for (const entry of value) {
		if (!isInt(entry, 0, BOARD_SIZE - 1)) return null;
		result.push(entry);
	}
	return result;
}

function parseThrusters(value: unknown): string[] | null {
	if (!Array.isArray(value)) return null;
	const result: string[] = [];
	for (const entry of value) {
		if (!isStr(entry)) return null;
		result.push(entry);
	}
	return result;
}

function parseOffer(value: unknown): TradeOffer | null {
	if (!isRec(value)) return null;
	if (!isInt(value.creditsFromProposer, 0) || !isInt(value.creditsFromRecipient, 0)) return null;
	const sp = parseSpaces(value.spacesFromProposer);
	const sr = parseSpaces(value.spacesFromRecipient);
	const tp = parseThrusters(value.thrusterIdsFromProposer);
	const tr = parseThrusters(value.thrusterIdsFromRecipient);
	if (!sp || !sr || !tp || !tr) return null;
	return {
		creditsFromProposer: value.creditsFromProposer,
		creditsFromRecipient: value.creditsFromRecipient,
		spacesFromProposer: sp,
		spacesFromRecipient: sr,
		thrusterIdsFromProposer: tp,
		thrusterIdsFromRecipient: tr,
	};
}

export function parsePendingAuction(
	value: unknown,
	players: readonly Player[],
	ownership: readonly (Ownership | null)[],
	currentPlayerIndex: number,
): PendingAuction | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	const count = players.length;
	const spaceIndex = value.spaceIndex;
	if (!isInt(spaceIndex, 0, BOARD_SIZE - 1)) return undefined;
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return undefined;
	if (ownership[spaceIndex] !== null) return undefined;
	if (!isPlayerId(value.triggerPlayerId, count)) return undefined;
	if (value.triggerPlayerId !== currentPlayerIndex) return undefined;
	const trigger = players[value.triggerPlayerId];
	if (!trigger?.active || trigger.bankrupt) return undefined;
	if (!Array.isArray(value.bidderIds) || value.bidderIds.length === 0) return undefined;
	const startBid = auctionStartBid(space.price);
	const bidderIds: number[] = [];
	for (const entry of value.bidderIds) {
		if (!isPlayerId(entry, count) || entry === value.triggerPlayerId) return undefined;
		if (bidderIds.includes(entry)) return undefined;
		const bidder = players[entry];
		if (!bidder?.active || bidder.bankrupt || bidder.credits < startBid) return undefined;
		bidderIds.push(entry);
	}
	if (!Array.isArray(value.droppedIds)) return undefined;
	const droppedIds: number[] = [];
	for (const entry of value.droppedIds) {
		if (!isPlayerId(entry, count) || !bidderIds.includes(entry)) return undefined;
		if (droppedIds.includes(entry)) return undefined;
		droppedIds.push(entry);
	}
	if (!isInt(value.currentBid, 0) || !isInt(value.minIncrement, 1)) return undefined;
	if (value.minIncrement !== auctionMinIncrement(space.price)) return undefined;
	const highBidderId = value.highBidderId;
	if (highBidderId !== null) {
		if (!isPlayerId(highBidderId, count) || !bidderIds.includes(highBidderId)) return undefined;
		if (droppedIds.includes(highBidderId)) return undefined;
	}
	if (value.currentBid === 0) {
		if (highBidderId !== null) return undefined;
	} else {
		if (highBidderId === null || value.currentBid < startBid) return undefined;
		const highBidder = players[highBidderId];
		if (!highBidder || value.currentBid > highBidder.credits) return undefined;
	}
	if (!isPlayerId(value.currentBidderId, count)) return undefined;
	if (!bidderIds.includes(value.currentBidderId)) return undefined;
	if (droppedIds.includes(value.currentBidderId)) return undefined;
	if (value.currentBidderId === highBidderId) return undefined;
	const remaining = bidderIds.filter((id) => !droppedIds.includes(id));
	if (!remaining.includes(value.currentBidderId)) return undefined;
	if (highBidderId !== null && remaining.filter((id) => id !== highBidderId).length === 0) {
		return undefined;
	}
	return {
		spaceIndex,
		triggerPlayerId: value.triggerPlayerId,
		bidderIds,
		droppedIds,
		currentBidderId: value.currentBidderId,
		highBidderId,
		currentBid: value.currentBid,
		minIncrement: value.minIncrement,
	};
}

export function parsePendingTrade(
	value: unknown,
	players: readonly Player[],
	currentPlayerIndex: number,
): PendingTrade | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	const count = players.length;
	if (!isPlayerId(value.proposerId, count) || !isPlayerId(value.recipientId, count)) {
		return undefined;
	}
	if (value.proposerId !== currentPlayerIndex || value.proposerId === value.recipientId) {
		return undefined;
	}
	const proposer = players[value.proposerId];
	const recipient = players[value.recipientId];
	if (!proposer?.active || proposer.bankrupt || !recipient?.active || recipient.bankrupt) {
		return undefined;
	}
	if (!oneOf(value.resumePhase, ["awaiting-roll", "awaiting-end-turn"] as const)) {
		return undefined;
	}
	const offer = parseOffer(value.offer);
	if (!offer) return undefined;
	return {
		proposerId: value.proposerId,
		recipientId: value.recipientId,
		offer,
		resumePhase: value.resumePhase as TradeResumePhase,
	};
}
