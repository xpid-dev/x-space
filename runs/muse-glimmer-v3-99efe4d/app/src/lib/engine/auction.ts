/**
 * Orbital Auctions — pure, headless engine. Zero Svelte/DOM imports.
 *
 * Participants are ALL non-bankrupt players (including the passer),
 * rotated so bidding starts with the next solvent player after the
 * originator and the originator bids last. The high bidder may not
 * drop out, so the auction ends exactly when every other participant
 * has dropped: each step either strictly raises the integer bid
 * (bounded by the winner's credits) or removes one bidder, so it
 * always terminates. All-pass (no bids) leaves the space unowned.
 */

import { spaceAt } from "./board";
import { isPriced } from "./economy";
import type { ActionResult, GameState } from "./types";

export interface AuctionState {
	spaceIndex: number;
	listPrice: number;
	currentBid: number;
	highBidderId: number | null;
	/** Participant player ids in bidding order (rotated after originator). */
	participants: number[];
	/** Index into `participants` of the player to act next. */
	currentBidderIndex: number;
	dropped: number[];
	originatingPlayerId: number;
}

export function openingBid(listPrice: number): number {
	return Math.max(1, Math.floor(listPrice * 0.1));
}

export function auctionIncrement(currentBid: number): number {
	return Math.max(10, Math.floor(currentBid * 0.1));
}

export function startAuction(
	state: GameState,
	spaceIndex: number,
	originatingPlayerId: number,
): AuctionState | null {
	const space = spaceAt(spaceIndex);
	if (!isPriced(space) || state.properties[spaceIndex]) return null;
	const solvent = state.players.filter((p) => !p.bankrupt).map((p) => p.id);
	if (solvent.length < 2) return null;
	const originatorIndex = solvent.indexOf(originatingPlayerId);
	if (originatorIndex === -1) return null;
	const participants = [
		...solvent.slice(originatorIndex + 1),
		...solvent.slice(0, originatorIndex + 1),
	];
	return {
		spaceIndex,
		listPrice: space.price,
		currentBid: 0,
		highBidderId: null,
		participants,
		currentBidderIndex: 0,
		dropped: [],
		originatingPlayerId,
	};
}

function activeBidder(auction: AuctionState): number | undefined {
	return auction.participants[auction.currentBidderIndex];
}

function activeCount(auction: AuctionState): number {
	return auction.participants.filter((id) => !auction.dropped.includes(id)).length;
}

/** Terminal when at most one non-dropped participant remains. */
export function auctionIsTerminal(auction: AuctionState): boolean {
	return activeCount(auction) <= 1;
}

function advance(auction: AuctionState): AuctionState {
	let index = auction.currentBidderIndex;
	do {
		index = (index + 1) % auction.participants.length;
	} while (auction.dropped.includes(auction.participants[index] as number));
	return { ...auction, currentBidderIndex: index };
}

export interface AuctionStep {
	auction: AuctionState;
	ok: boolean;
	reason?: string;
}

export function placeAuctionBid(
	state: GameState,
	auction: AuctionState,
	playerId: number,
	amount: number,
): AuctionStep {
	if (state.properties[auction.spaceIndex]) return { auction, ok: false, reason: "already owned" };
	if (!auction.participants.includes(playerId))
		return { auction, ok: false, reason: "not a participant" };
	if (auction.dropped.includes(playerId))
		return { auction, ok: false, reason: "player has dropped out" };
	if (activeBidder(auction) !== playerId)
		return { auction, ok: false, reason: "not the current bidder" };
	if (auction.highBidderId === playerId)
		return { auction, ok: false, reason: "already the high bidder" };
	const player = state.players[playerId];
	if (!player || player.bankrupt) return { auction, ok: false, reason: "player unavailable" };
	if (!Number.isInteger(amount) || amount <= 0)
		return { auction, ok: false, reason: "invalid bid" };
	if (amount > player.credits) return { auction, ok: false, reason: "insufficient credits" };
	const floor = auction.currentBid === 0 ? openingBid(auction.listPrice) : auction.currentBid + 1;
	if (amount < floor) return { auction, ok: false, reason: "bid below the minimum" };
	return {
		auction: advance({ ...auction, currentBid: amount, highBidderId: playerId }),
		ok: true,
	};
}

export function dropOut(_state: GameState, auction: AuctionState, playerId: number): AuctionStep {
	if (!auction.participants.includes(playerId))
		return { auction, ok: false, reason: "not a participant" };
	if (auction.dropped.includes(playerId))
		return { auction, ok: false, reason: "player has dropped out" };
	if (activeBidder(auction) !== playerId)
		return { auction, ok: false, reason: "not the current bidder" };
	if (auction.highBidderId === playerId)
		return { auction, ok: false, reason: "high bidder cannot drop out" };
	const dropped = [...auction.dropped, playerId];
	const next: AuctionState = { ...auction, dropped };
	// If everyone else has dropped, the auction is terminal; leave the
	// index parked rather than advancing into a dropped seat.
	return auctionIsTerminal(next)
		? { auction: next, ok: true }
		: { auction: advance(next), ok: true };
}

/** Settle an auction. All-pass is a no-op; otherwise the high bidder
 *  pays the bid and takes the space at tier 0. Re-validates ownership
 *  and winner solvency so a restored/tampered auction cannot double-spend. */
export function closeAuction(
	state: GameState,
	auction: AuctionState,
): ActionResult & { winnerId: number | null } {
	if (auction.highBidderId === null || auction.currentBid === 0) {
		return { state, ok: true, winnerId: null };
	}
	const winnerId = auction.highBidderId;
	const winner = state.players[winnerId];
	const space = spaceAt(auction.spaceIndex);
	if (!isPriced(space) || state.properties[auction.spaceIndex]) {
		return { state, ok: false, reason: "space already owned", winnerId: null };
	}
	if (!winner || winner.bankrupt || winner.credits < auction.currentBid) {
		return { state, ok: false, reason: "winner cannot pay", winnerId: null };
	}
	return {
		state: {
			...state,
			players: state.players.map((p) =>
				p.id === winnerId ? { ...p, credits: p.credits - auction.currentBid } : { ...p },
			),
			properties: {
				...state.properties,
				[auction.spaceIndex]: { ownerId: winnerId, tier: 0, mortgaged: false },
			},
		},
		ok: true,
		winnerId,
	};
}
