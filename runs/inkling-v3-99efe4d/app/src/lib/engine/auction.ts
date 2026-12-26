/**
 * Orbital Auctions — the pure engine for passing on an unowned Planet/Galaxy.
 *
 * When a player passes on (or cannot afford) an unowned buyable space the
 * space is NOT simply left unowned: the remaining solvent players swing on
 * it in a fast auction. Every field in `AuctionState` is plain data, so the
 * pending auction survives save/reload byte-identically.
 *
 * Rules (deterministic, deadlock-free):
 *  - Eligible: not bankrupt, credits ≥ minBid, not the passer.
 *  - minBid = round5(max(10, 10% of list price)); increment = round5(25%).
 *  - The actor is the lowest-index eligible seat; after each bid/drop-out
 *    the actor round-robins to the next active seat (wrapping).
 *  - `placeBid` requires amount ≥ currentBid===null ? minBid : currentBid+increment
 *    and amount ≤ the actor's credits.
 *  - `dropOut` marks the seat inactive.
 *  - Close rules: no active seats → unowned ("everyone dropped out");
 *    no bids placed → unowned; a single active seat → it wins and pays
 *    currentBid (only when it can afford it — otherwise unowned);
 *    bidCount ≥ MAX_AUCTION_BIDS → the high bidder wins if still active and
 *    affordable, else the lowest-index active seat (if it can afford), else
 *    unowned.
 *
 * Termination is guaranteed: every transition either increments bidCount
 * (capped at MAX_AUCTION_BIDS), shrinks the active set (≤ N items), or is a
 * no-op — so no infinite auction is possible. Pure TypeScript: no Svelte,
 * no DOM.
 */

import { BOARD_INDEX_MAP } from "./board";
import { buyPrice, isBuyable } from "./economy";
import { withLog } from "./log";
import { isBlocked } from "./pending";
import type { AuctionState, GameState } from "./types";

/* ── Constants ── */

/** Opening bid floor — 10% of the list price, min 10 CR, rounded to 5. */
export const AUCTION_OPENING_RATIO = 0.1;
/** Increment ratio — 25% of the list price, rounded to 5. */
export const AUCTION_INCREMENT_RATIO = 0.25;
/** Safety cap on bids per auction — guarantees termination. */
export const MAX_AUCTION_BIDS = 24;
const MIN_BID = 10;

/** Round to the nearest 5 credits (min 5). */
function round5(value: number): number {
	return Math.max(5, Math.round(value / 5) * 5);
}

/** The lowest opening bid accepted for a space. */
export function auctionMinBid(index: number): number {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return 0;
	return Math.max(MIN_BID, round5(buyPrice(space) * AUCTION_OPENING_RATIO));
}

/** The mandatory increment over the current bid for a space. */
export function auctionIncrement(index: number): number {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return 0;
	return round5(buyPrice(space) * AUCTION_INCREMENT_RATIO);
}

/** The actor must be the one placing the bid/dropping out. */
function isActor(auction: AuctionState, playerId: number): boolean {
	if (playerId !== auction.actor) return false;
	return auction.seats.some((s) => s.player === playerId && s.active);
}

/** Next active seat in table order after `afterId` (wrapping to the lowest). */
function nextActiveSeat(auction: AuctionState, afterId: number): number {
	const active = auction.seats
		.filter((s) => s.active)
		.map((s) => s.player)
		.sort((a, b) => a - b);
	if (active.length === 0) return afterId;
	for (const id of active) {
		if (id > afterId) return id;
	}
	return active[0];
}

/** Lowest-index active seat (the auction's opening actor). */
function lowestActiveSeat(auction: AuctionState): number {
	let best: number | null = null;
	for (const s of auction.seats) {
		if (!s.active) continue;
		if (best === null || s.player < best) best = s.player;
	}
	return best ?? auction.actor;
}

/**
 * Start an auction for the space the last move landed on. The passer (the
 * active player) is never eligible; only solvent seats (credits ≥ minBid,
 * not bankrupt) participate. Returns the unchanged state when no auction
 * can start — the caller treats it as "passenger stays unowned".
 */
export function startAuction(state: GameState): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null) return state;
	const move = state.lastMove;
	if (!move || move.roll === 0 || move.trapped) return state;
	const space = BOARD_INDEX_MAP.get(move.to);
	if (!space || !isBuyable(space)) return state;
	if (state.ownership[space.index]) return state;

	const minBid = auctionMinBid(space.index);
	const increment = auctionIncrement(space.index);
	if (minBid <= 0 || increment <= 0) return state;

	const passer = state.currentPlayerIndex;
	const seats = state.players
		.map((p) => p.id)
		.filter((id) => {
			if (id === passer) return false;
			const p = state.players[id];
			return p && !p.bankrupt && p.credits >= minBid;
		})
		.map((id) => ({ player: id, active: true }));
	if (seats.length === 0) return state;

	const actor = lowestActiveSeat({
		index: space.index,
		minBid,
		increment,
		currentBid: null,
		highBidder: null,
		bidCount: 0,
		seats,
		actor: -1,
	});
	const auction: AuctionState = {
		index: space.index,
		minBid,
		increment,
		currentBid: null,
		highBidder: null,
		bidCount: 0,
		seats,
		actor,
	};
	return { ...state, pendingAuction: auction };
}

/** The mandatory minimum next bid (pure). */
export function nextBidFloor(state: GameState): number {
	const auction = state.pendingAuction;
	if (!auction) return 0;
	return auction.currentBid === null ? auction.minBid : auction.currentBid + auction.increment;
}

/** Validate a bid amount (pure). */
export function isValidBid(state: GameState, playerId: number, amount: number): boolean {
	const auction = state.pendingAuction;
	if (!auction || auction.bidCount >= MAX_AUCTION_BIDS) return false;
	if (!isActor(auction, playerId)) return false;
	if (!Number.isInteger(amount) || amount <= 0) return false;
	if (amount < nextBidFloor(state)) return false;
	const player = state.players[playerId];
	if (!player || player.bankrupt) return false;
	return player.credits >= amount;
}

/** Place a bid — closes the auction once the bid count cap is reached. */
export function placeBid(state: GameState, playerId: number, amount: number): GameState {
	const auction = state.pendingAuction;
	if (!auction || auction.bidCount >= MAX_AUCTION_BIDS) return state;
	if (!isValidBid(state, playerId, amount)) return state;

	const nextAuction: AuctionState = {
		...auction,
		currentBid: amount,
		highBidder: playerId,
		bidCount: auction.bidCount + 1,
		actor: nextActiveSeat(auction, playerId),
	};
	const next: GameState = { ...state, pendingAuction: nextAuction };
	if (nextAuction.bidCount >= MAX_AUCTION_BIDS) {
		return closeAuction(next, nextAuction, "bidCap");
	}
	return next;
}

/** Drop out of the auction — the actor marks themselves inactive. */
export function dropOut(state: GameState, playerId: number): GameState {
	const auction = state.pendingAuction;
	if (!auction) return state;
	if (!isActor(auction, playerId)) return state;

	const seats = auction.seats.map((s) =>
		s.player === playerId ? { ...s, active: false } : { ...s },
	);
	const nextAuction: AuctionState = {
		...auction,
		seats,
		actor: nextActiveSeat({ ...auction, seats }, playerId),
	};
	const next: GameState = { ...state, pendingAuction: nextAuction };
	if (seats.filter((s) => s.active).length <= 1) {
		return closeAuction(next, nextAuction, "dropped");
	}
	return next;
}

/**
 * Resolve the terminal outcome of an auction and write the ownership/credits.
 * The auction assignment is decided in exactly one place so the store, the
 * AI layer and the sim all agree.
 */
function closeAuction(
	state: GameState,
	auction: AuctionState,
	reason: "bidCap" | "dropped",
): GameState {
	const activeSeats = auction.seats.filter((s) => s.active).map((s) => s.player);
	if (activeSeats.length === 0) {
		return finalizeAuction(state, auction, null, "everyone dropped out");
	}
	if (auction.currentBid === null) {
		return finalizeAuction(state, auction, null, "no bids were placed");
	}
	const currentBid = auction.currentBid;
	let winner: number | null = null;

	const highBidder = auction.highBidder;
	const highBidderActive = highBidder !== null && activeSeats.includes(highBidder);
	if (highBidderActive) {
		winner = highBidder;
	} else if (activeSeats.length === 1) {
		winner = activeSeats[0];
	} else if (reason === "bidCap") {
		// High bidder is gone — nearest active seat in table order wins.
		winner = activeSeats[0];
	} else {
		winner = null;
	}
	if (winner !== null) {
		const player = state.players[winner];
		if (!player || player.bankrupt || player.credits < currentBid) {
			winner = null;
		}
	}
	if (winner === null) {
		return finalizeAuction(state, auction, null, "no affordable winner");
	}
	return finalizeAuction(state, auction, winner, "won");
}

/** Apply the terminal outcome: transfer ownership/credits, clear pending, log. */
function finalizeAuction(
	state: GameState,
	auction: AuctionState,
	winner: number | null,
	reason: "won" | "everyone dropped out" | "no bids were placed" | "no affordable winner",
): GameState {
	const space = BOARD_INDEX_MAP.get(auction.index);
	const name = space?.name ?? `space ${auction.index}`;
	const base = { ...state, pendingAuction: null };
	if (winner === null || auction.currentBid === null) {
		return withLog(base, `${name} stayed unowned — ${reason}`);
	}
	const bid = auction.currentBid;
	const nextPlayers = base.players.map((p) =>
		p.id === winner ? { ...p, credits: p.credits - bid } : { ...p },
	);
	const nextOwnership = {
		...base.ownership,
		[auction.index]: { ownerId: winner, outposts: 0, starbase: false },
	};
	const winnerName = base.players[winner]?.name ?? `Player ${winner + 1}`;
	return withLog(
		{ ...base, players: nextPlayers, ownership: nextOwnership },
		`${winnerName} won the auction for ${name} for ${bid} CR`,
	);
}
