import { getSpace } from "./board";
import type { GameEvent, GameState, PendingAuction, Player } from "./types";

export function auctionStartBid(price: number): number {
	return Math.max(1, Math.round(price * 0.1));
}

export function auctionMinIncrement(price: number): number {
	return Math.max(1, Math.round(price * 0.05));
}

/** Minimum legal next bid: the opening bid, or current bid + increment. */
export function nextAuctionMinimum(auction: PendingAuction, price: number): number {
	return auction.currentBid === 0
		? auctionStartBid(price)
		: auction.currentBid + auction.minIncrement;
}

function isOwnable(index: number): boolean {
	const kind = getSpace(index).kind;
	return kind === "property" || kind === "galaxy";
}

function nextInOrder(
	order: readonly number[],
	fromId: number,
	allowed: (playerId: number) => boolean,
): number | null {
	const start = order.indexOf(fromId);
	for (let offset = 1; offset <= order.length; offset += 1) {
		const id = order[(start + offset + order.length) % order.length];
		if (id !== undefined && allowed(id)) return id;
	}
	return null;
}

function eligibleBidders(state: GameState, triggerPlayerId: number, startBid: number): number[] {
	const count = state.players.length;
	const result: number[] = [];
	for (let offset = 1; offset < count; offset += 1) {
		const player = state.players[(triggerPlayerId + offset) % count];
		if (
			player &&
			player.id !== triggerPlayerId &&
			player.active &&
			!player.bankrupt &&
			player.credits >= startBid
		) {
			result.push(player.id);
		}
	}
	return result;
}

function replacePlayers(
	players: readonly Player[],
	winnerId: number,
	price: number,
): readonly Player[] {
	return players.map((player) =>
		player.id === winnerId ? { ...player, credits: player.credits - price } : player,
	);
}

function awardAuction(
	state: GameState,
	auction: PendingAuction,
	winnerId: number,
	price: number,
): GameState {
	const ownership = state.ownership.map((entry, index) =>
		index === auction.spaceIndex
			? { ownerId: winnerId, level: 0 as const, mortgaged: false }
			: entry,
	);
	return {
		...state,
		players: replacePlayers(state.players, winnerId, price),
		ownership,
		phase: "awaiting-end-turn",
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		lastEvent: {
			type: "auction-win",
			playerId: winnerId,
			spaceIndex: auction.spaceIndex,
			price,
		},
	};
}

function openedAuctionEvent(spaceIndex: number, triggerPlayerId: number): GameEvent {
	return { type: "pass", playerId: triggerPlayerId, spaceIndex };
}

/**
 * Opens an Orbital Auction among the remaining solvent players (excluding the
 * trigger/passer). If nobody can open at the minimum bid the space stays
 * unowned and the turn resolves cleanly. Never leaves a non-advancing phase.
 */
export function startAuction(
	state: GameState,
	spaceIndex: number,
	triggerPlayerId: number,
): GameState {
	const trigger = state.players.find((player) => player.id === triggerPlayerId);
	if (!trigger || !isOwnable(spaceIndex) || state.ownership[spaceIndex]) {
		return {
			...state,
			phase: "awaiting-end-turn",
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: null,
		};
	}
	const space = getSpace(spaceIndex);
	const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
	const bidderIds = eligibleBidders(state, triggerPlayerId, auctionStartBid(price));
	const event = openedAuctionEvent(spaceIndex, triggerPlayerId);
	if (bidderIds.length === 0) {
		return {
			...state,
			phase: "awaiting-end-turn",
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: event,
		};
	}
	const firstBidder = bidderIds[0];
	if (firstBidder === undefined) {
		return state;
	}
	return {
		...state,
		phase: "auction",
		pendingPrompt: null,
		pendingTrade: null,
		pendingAuction: {
			spaceIndex,
			triggerPlayerId,
			bidderIds,
			droppedIds: [],
			currentBidderId: firstBidder,
			highBidderId: null,
			currentBid: 0,
			minIncrement: auctionMinIncrement(price),
		},
		lastEvent: event,
	};
}

/** Places an integer bid at or above the next minimum, never above credits. */
export function placeBid(state: GameState, amount: number): GameState {
	if (state.phase !== "auction" || !state.pendingAuction) return state;
	const auction = state.pendingAuction;
	const space = getSpace(auction.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return state;
	const bidder = state.players.find((player) => player.id === auction.currentBidderId);
	if (!bidder?.active || bidder.bankrupt) return state;
	const minimum = nextAuctionMinimum(auction, space.price);
	if (!Number.isInteger(amount) || amount < minimum || amount > bidder.credits) {
		return state;
	}
	const updated: PendingAuction = {
		...auction,
		highBidderId: bidder.id,
		currentBid: amount,
	};
	const others = auction.bidderIds.filter(
		(id) => id !== bidder.id && !auction.droppedIds.includes(id),
	);
	if (others.length === 0) {
		return awardAuction(state, updated, bidder.id, amount);
	}
	const nextId = nextInOrder(auction.bidderIds, bidder.id, (id) => others.includes(id));
	if (nextId === null) {
		return awardAuction(state, updated, bidder.id, amount);
	}
	return {
		...state,
		pendingAuction: { ...updated, currentBidderId: nextId },
		lastEvent: {
			type: "auction-bid",
			playerId: bidder.id,
			spaceIndex: auction.spaceIndex,
			amount,
		},
	};
}

/** Drops the current bidder; the last bidder standing wins at their bid. */
export function dropBidder(state: GameState): GameState {
	if (state.phase !== "auction" || !state.pendingAuction) return state;
	const auction = state.pendingAuction;
	const bidderId = auction.currentBidderId;
	if (auction.highBidderId === bidderId) return state;
	const droppedIds = [...auction.droppedIds, bidderId];
	const remaining = auction.bidderIds.filter((id) => !droppedIds.includes(id));
	const dropEvent: GameEvent = {
		type: "auction-drop",
		playerId: bidderId,
		spaceIndex: auction.spaceIndex,
	};

	if (auction.highBidderId !== null) {
		const challengers = remaining.filter((id) => id !== auction.highBidderId);
		if (challengers.length === 0) {
			return awardAuction(
				state,
				{ ...auction, droppedIds },
				auction.highBidderId,
				auction.currentBid,
			);
		}
		const nextId = nextInOrder(auction.bidderIds, bidderId, (id) => challengers.includes(id));
		if (nextId === null) {
			return awardAuction(
				state,
				{ ...auction, droppedIds },
				auction.highBidderId,
				auction.currentBid,
			);
		}
		return {
			...state,
			pendingAuction: { ...auction, droppedIds, currentBidderId: nextId },
			lastEvent: dropEvent,
		};
	}

	if (remaining.length === 0) {
		return {
			...state,
			phase: "awaiting-end-turn",
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: dropEvent,
		};
	}
	const nextId =
		remaining.length === 1
			? (remaining[0] ?? null)
			: nextInOrder(auction.bidderIds, bidderId, (id) => remaining.includes(id));
	if (nextId === null) {
		return {
			...state,
			phase: "awaiting-end-turn",
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: dropEvent,
		};
	}
	return {
		...state,
		pendingAuction: { ...auction, droppedIds, currentBidderId: nextId },
		lastEvent: dropEvent,
	};
}
