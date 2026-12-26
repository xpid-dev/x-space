/**
 * Parsers for the v3 pending auction / trade envelope fields.
 * Returns undefined for an invalid value (distinct from a legitimately
 * absent one); a missing field (v1/v2 saves) defaults to null.
 */

import { type AuctionState, openingBid } from "$lib/engine/auction";
import { spaceAt } from "$lib/engine/board";
import { isPriced } from "$lib/engine/economy";
import { type TradeOffer, validateTrade } from "$lib/engine/trading";
import type { GameState } from "$lib/engine/types";
import { BOARD_SIZE } from "$lib/engine/types";
import { isInt, isRecord } from "./guards";

export function parsePendingAuction(
	raw: unknown,
	game: GameState,
): AuctionState | null | undefined {
	if (raw === undefined || raw === null) return null;
	if (!isRecord(raw)) return undefined;
	const spaceIndex = raw.spaceIndex;
	if (!isInt(spaceIndex, 0, BOARD_SIZE - 1)) return undefined;
	const space = spaceAt(spaceIndex);
	if (!isPriced(space) || game.properties[spaceIndex]) return undefined;
	if (raw.listPrice !== space.price) return undefined;
	if (!isInt(raw.currentBid, 0) || !isInt(raw.originatingPlayerId, 0, game.players.length - 1)) {
		return undefined;
	}
	if (!Array.isArray(raw.participants) || raw.participants.length < 2) return undefined;
	const participants: number[] = [];
	for (const id of raw.participants) {
		if (!isInt(id, 0, game.players.length - 1) || participants.includes(id)) return undefined;
		if (game.players[id]?.bankrupt) return undefined;
		participants.push(id);
	}
	if (!participants.includes(raw.originatingPlayerId)) return undefined;
	if (!isInt(raw.currentBidderIndex, 0, participants.length - 1)) return undefined;
	if (!Array.isArray(raw.dropped)) return undefined;
	const dropped: number[] = [];
	for (const id of raw.dropped) {
		if (
			!isInt(id, 0, game.players.length - 1) ||
			!participants.includes(id) ||
			dropped.includes(id)
		) {
			return undefined;
		}
		dropped.push(id);
	}
	if (dropped.includes(participants[raw.currentBidderIndex] as number)) return undefined;
	// A terminal auction is closed synchronously by the view, so one
	// found in a save is corrupt; resuming it would park the turn on a
	// bidder who can neither bid nor drop.
	if (participants.filter((id) => !dropped.includes(id)).length <= 1) return undefined;
	const highBidderId = raw.highBidderId;
	if (highBidderId === null) {
		if ((raw.currentBid as number) !== 0) return undefined;
	} else if (
		!isInt(highBidderId, 0, game.players.length - 1) ||
		!participants.includes(highBidderId) ||
		dropped.includes(highBidderId) ||
		// placeAuctionBid always advances past the new high bidder, so
		// the current bidder is never the high bidder in a reachable
		// state; accepting it soft-locks (bid rejects as high bidder,
		// drop rejects as high bidder, dialog cannot be dismissed).
		participants[raw.currentBidderIndex as number] === highBidderId ||
		(raw.currentBid as number) < openingBid(space.price) ||
		(game.players[highBidderId]?.credits ?? 0) < (raw.currentBid as number)
	) {
		return undefined;
	}
	return {
		spaceIndex,
		listPrice: space.price,
		currentBid: raw.currentBid as number,
		highBidderId: highBidderId as number | null,
		participants,
		currentBidderIndex: raw.currentBidderIndex as number,
		dropped,
		originatingPlayerId: raw.originatingPlayerId as number,
	};
}

function parseBundle(raw: unknown): TradeOffer["proposerGives"] | undefined {
	if (!isRecord(raw)) return undefined;
	if (!isInt(raw.credits, 0) || !isInt(raw.thrusters, 0) || !Array.isArray(raw.spaces)) {
		return undefined;
	}
	const spaces: number[] = [];
	for (const index of raw.spaces) {
		if (!isInt(index, 0, BOARD_SIZE - 1) || spaces.includes(index)) return undefined;
		spaces.push(index);
	}
	return { credits: raw.credits, spaces, thrusters: raw.thrusters };
}

export function parsePendingTrade(raw: unknown, game: GameState): TradeOffer | null | undefined {
	if (raw === undefined || raw === null) return null;
	if (!isRecord(raw)) return undefined;
	if (
		!isInt(raw.proposerId, 0, game.players.length - 1) ||
		!isInt(raw.recipientId, 0, game.players.length - 1) ||
		raw.proposerId === raw.recipientId
	) {
		return undefined;
	}
	const proposerGives = parseBundle(raw.proposerGives);
	const recipientGives = parseBundle(raw.recipientGives);
	if (!proposerGives || !recipientGives) return undefined;
	// Rebuild (never cast untrusted JSON) and re-validate against the
	// saved game; guard the call so a malformed offer can never throw
	// out of the restore path instead of returning undefined.
	const offer: TradeOffer = {
		proposerId: raw.proposerId,
		recipientId: raw.recipientId,
		proposerGives,
		recipientGives,
	};
	try {
		return validateTrade(game, offer).ok ? offer : undefined;
	} catch {
		return undefined;
	}
}
