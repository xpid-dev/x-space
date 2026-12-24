import { getSpace } from "./board";
import type { GameEvent, TransitionResult } from "./events";
import type { AuctionState, GameState, PropertyRecord } from "./types";

/**
 * Milestone 7 — Orbital Auctions, pure and headless. When the active pilot
 * passes on (or cannot afford) an unclaimed Planet/Galaxy, the space goes to
 * auction among the solvent pilots instead of staying unowned.
 *
 * Deadlock-freedom is structural, not scheduled:
 *  - every bid strictly increases `highBid` and caps at the bidder's credits,
 *    so only finitely many raises are possible per pilot;
 *  - every drop irreversibly shrinks `eligible`, which ends the auction;
 *  - `pointer` always names an eligible pilot, so someone is always actionable.
 * No rng is involved — bid order is the ring order, with the tie-breaks fully
 * determined by `eligible` (ascending player ids).
 *
 * Resolution contract (RFC review blocking #2, pinned by auction.test.ts):
 *  - the passing player IS eligible to bid (in a 2-player crew that is what
 *    lets an auction exist at all);
 *  - bidding starts with the first eligible pilot clockwise after the passer;
 *  - the auction closes when `eligible` shrinks to ≤ 1;
 *  - a winner exists only if someone actually bid — the high bidder pays
 *    `highBid` and takes the deed. Dropping voids a bid, so a pilot can never
 *    win after dropping out;
 *  - zero bids leave the space unowned, even with one pilot "standing".
 */

/** Opening bid and raise size: 10% of list price… */
export const AUCTION_OPEN_FRACTION = 0.1;
/** …but never below this many credits (cheap worlds still auction). */
export const AUCTION_MIN_INCREMENT = 10;

/** The opening bid (and default raise) for a list price. */
export function auctionOpenBid(listPrice: number): number {
	return Math.max(AUCTION_MIN_INCREMENT, Math.floor(listPrice * AUCTION_OPEN_FRACTION));
}

/** The next bid a pilot must beat: `minBid` cold, `highBid + increment` after. */
export function nextBidFor(auction: AuctionState): number {
	return auction.highBidderId === null ? auction.minBid : auction.highBid + auction.increment;
}

/** The pilot who must act now (the bidder at `pointer`), or null. */
export function currentBidderId(state: GameState): number | null {
	const auction = state.auction;
	if (auction === null) return null;
	return auction.eligible[auction.pointer] ?? null;
}

/**
 * Opens an auction on the space the active pilot just landed on. No-op (and
 * unowned) when the space is not unclaimed, not a Planet/Galaxy, the pilot is
 * not standing on it, a debt or another negotiation owns the turn, or fewer
 * than two solvent pilots can cover the opening bid — in that last case an
 * `auction-cancelled` event explains why nothing was sold.
 */
export function openAuction(state: GameState, spaceIndex: number): TransitionResult {
	if (state.phase !== "playing" || state.debt !== null) return { state, events: [] };
	if (state.auction !== null || state.pendingTrade !== null) return { state, events: [] };
	const player = state.players[state.currentPlayerIndex];
	if (player === undefined || player.position !== spaceIndex) return { state, events: [] };
	const space = getSpace(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events: [] };
	if (state.ownership[spaceIndex] !== undefined) return { state, events: [] };

	const minBid = auctionOpenBid(space.price);
	// Every solvent pilot who can cover the opening bid — the passer included.
	const eligible = state.players.filter((p) => !p.bankrupt && p.credits >= minBid).map((p) => p.id);
	if (eligible.length < 2) {
		return {
			state,
			events: [{ kind: "auction-cancelled", playerId: player.id, spaceIndex }],
		};
	}

	// Bidding starts clockwise after the passer: the first eligible pilot past
	// the active seat (wrapping around). The passer still bids on the next lap.
	const count = state.players.length;
	let pointer = 0;
	for (let step = 1; step <= count; step++) {
		const candidate = (state.currentPlayerIndex + step) % count;
		const slot = eligible.indexOf(candidate);
		if (slot !== -1) {
			pointer = slot;
			break;
		}
	}

	const auction: AuctionState = {
		spaceIndex,
		listPrice: space.price,
		minBid,
		increment: minBid,
		highBid: 0,
		highBidderId: null,
		eligible,
		pointer,
	};
	return {
		state: { ...state, auction },
		events: [
			{ kind: "auction-opened", playerId: player.id, spaceIndex, minBid, listPrice: space.price },
		],
	};
}

/**
 * Places a bid for the pilot at `pointer`. `amount` defaults to the next bid;
 * a custom amount must still beat it and stay within the bidder's credits.
 * The high bidder cannot outbid themselves. No-op on any illegal bid.
 */
export function placeBid(state: GameState, playerId: number, amount?: number): TransitionResult {
	const auction = state.auction;
	if (state.phase !== "playing" || auction === null) return { state, events: [] };
	if (playerId !== currentBidderId(state)) return { state, events: [] };
	if (playerId === auction.highBidderId) return { state, events: [] };
	const player = state.players[playerId];
	if (player === undefined || player.bankrupt) return { state, events: [] };
	const next = nextBidFor(auction);
	const bid = amount ?? next;
	if (!Number.isFinite(bid) || bid < next || bid > player.credits) return { state, events: [] };

	const updated: AuctionState = {
		...auction,
		highBid: bid,
		highBidderId: playerId,
		pointer: (auction.pointer + 1) % auction.eligible.length,
	};
	return {
		state: { ...state, auction: updated },
		events: [{ kind: "auction-bid", playerId, spaceIndex: auction.spaceIndex, amount: bid }],
	};
}

/**
 * Drops the pilot at `pointer` out of the auction. If they held the high bid,
 * the bid is voided (a dropper can never win). When `eligible` shrinks to ≤ 1
 * the auction closes: the high bidder (if any remains standing) wins and pays,
 * otherwise the space stays unowned.
 */
export function dropBidder(state: GameState, playerId: number): TransitionResult {
	const auction = state.auction;
	if (state.phase !== "playing" || auction === null) return { state, events: [] };
	if (playerId !== currentBidderId(state)) return { state, events: [] };
	const index = auction.eligible.indexOf(playerId);
	if (index === -1) return { state, events: [] };

	const eligible = auction.eligible.filter((id) => id !== playerId);
	const voided = playerId === auction.highBidderId;
	const events: GameEvent[] = [
		{ kind: "auction-dropped", playerId, spaceIndex: auction.spaceIndex },
	];
	if (eligible.length <= 1) {
		return closeAuction(
			state,
			{
				...auction,
				eligible,
				highBid: voided ? 0 : auction.highBid,
				highBidderId: voided ? null : auction.highBidderId,
			},
			events,
		);
	}
	return {
		state: {
			...state,
			auction: {
				...auction,
				eligible,
				highBid: voided ? 0 : auction.highBid,
				highBidderId: voided ? null : auction.highBidderId,
				// The pilot after the dropper slides into the freed slot; wrap.
				pointer: index % eligible.length,
			},
		},
		events,
	};
}

/**
 * Settles a closed auction: at most one eligible pilot left. A standing high
 * bidder pays `highBid` and takes the deed (upgrades 0, unmortgaged — the
 * space was unclaimed); with no bid on the table the space stays unowned.
 */
function closeAuction(
	state: GameState,
	auction: AuctionState,
	events: readonly GameEvent[],
): TransitionResult {
	const cleared: GameState = { ...state, auction: null };
	if (auction.highBidderId !== null) {
		const winnerId = auction.highBidderId;
		const amount = auction.highBid;
		const ownership: Record<number, PropertyRecord> = {
			...state.ownership,
			[auction.spaceIndex]: { ownerId: winnerId, upgrades: 0, mortgaged: false },
		};
		const players = state.players.map((p) =>
			p.id === winnerId ? { ...p, credits: p.credits - amount } : p,
		);
		return {
			state: { ...cleared, players, ownership },
			events: [
				...events,
				{
					kind: "auction-won",
					playerId: winnerId,
					spaceIndex: auction.spaceIndex,
					amount,
				},
			],
		};
	}
	return {
		state: cleared,
		events: [...events, { kind: "auction-closed-unowned", spaceIndex: auction.spaceIndex }],
	};
}
