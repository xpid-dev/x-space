/**
 * Orbital Auctions (M7) — the pure bid/drop gavel for unclaimed spaces.
 *
 * Rule decisions (documented per docs/8-milestone-trading-auctions.md):
 * - A pass on an unclaimed Planet/Galaxy — or a landing the pilot cannot
 *   afford — routes through `passToAuction`, which logs the pass and opens
 *   the auction instead of leaving the space idle.
 * - The opening bid is max(10₡, 10% of the list price); every later bid
 *   raises the current bid by at least the 10₡ minimum increment and can
 *   never exceed the bidder's cash. No RNG anywhere — bids and drops are
 *   the only beats, so the auction is deterministic and terminates:
 *   drops shrink the roster (finite) and bids climb bounded by cash.
 * - Roster: every non-eliminated pilot who can pay the opening bid — the
 *   passer INCLUDED (classic auction rules). Pilots under the opening bid
 *   sit it out at open (logged). An empty roster leaves the space unclaimed.
 * - One bidder left after a drop gets a FINAL CALL: they may bid to win at
 *   the minimum increment, or drop too — which leaves the space unclaimed.
 *   That is what makes "every bidder drops ⇒ unowned" reachable even in a
 *   two-pilot match.
 * - The winner pays exactly the current bid (cash-gated at bid time, so the
 *   payment can never overdraw); ownership flips and the log records the
 *   gavel. System Bonuses, Starbase eligibility, and net worth are all
 *   DERIVED from `owners` — nothing else needs updating.
 *
 * While `state.auction` is set, every turn action throws: the guard lives in
 * `assertPlayable` (economy.ts), which roll/endTurn/buy/build/takeover and
 * the liquidation path all call. Settlement below deliberately avoids it.
 */
import { spaceAt } from "./board";
import { appendLog, assertPlayable, passProperty, priceOf, withCredits } from "./economy";
import type { AuctionState, GameState, Player } from "./types";

/** The floor for any opening bid (keeps cheap planets from bidding at 1₡). */
export const AUCTION_MIN_BID = 10;
/** The opening bid is this fraction of the list price (floored at AUCTION_MIN_BID). */
export const AUCTION_START_FRACTION = 0.1;
/** Every bid must raise the current bid by at least this much. */
export const AUCTION_MIN_INCREMENT = 10;

/** The opening bid for a list price: max(10₡, 10%), rounded to whole credits. */
export function auctionStartBid(listPrice: number): number {
	return Math.max(AUCTION_MIN_BID, Math.round(listPrice * AUCTION_START_FRACTION));
}

/** The minimum legal next bid: the opening bid, or currentBid + increment. */
export function minNextBid(auction: AuctionState): number {
	return auction.currentBid === 0 ? auction.startBid : auction.currentBid + AUCTION_MIN_INCREMENT;
}

/** The active pilot (kept local so this module never imports game.ts). */
function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

function playerById(state: GameState, id: number): Player {
	const player = state.players.find((candidate) => candidate.id === id);
	if (!player) throw new Error(`Unknown pilot id ${id}.`);
	return player;
}

/** The seat after `afterId` in roster order (cyclic; the roster is ≥ 1 long). */
function nextInRoster(roster: readonly number[], afterId: number): number {
	return roster[(roster.indexOf(afterId) + 1) % roster.length];
}

/** Local guard for auction beats — settlement paths never call assertPlayable. */
function assertAuctionOpen(state: GameState): void {
	if (state.winner !== null) throw new Error("The match is already over.");
	if (state.auction === null) throw new Error("No Orbital Auction is in progress.");
}

/**
 * Opens the Orbital Auction for the active pilot's unclaimed landing.
 * Callers guarantee the landing is an unowned Planet/Galaxy with no open
 * debt; this function re-validates everything (it is the public entry).
 * Returns the state with `auction` set — or, when no pilot can pay the
 * opening bid, the space simply stays unclaimed (logged, no auction).
 */
export function openAuction(state: GameState): GameState {
	assertPlayable(state);
	if (state.liquidation !== null) throw new Error("Settle the current debt first.");
	const player = active(state);
	const space = spaceAt(player.position);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} cannot be auctioned.`);
	}
	if (state.owners[space.index] !== undefined) {
		throw new Error(`${space.name} already has an owner.`);
	}
	const listPrice = priceOf(space.index);
	const startBid = auctionStartBid(listPrice);

	// Roster: every solvent pilot (the passer included); the broke sit it out.
	const roster: number[] = [];
	let next = appendLog(
		state,
		player.id,
		`Orbital Auction: ${space.name} — list ${listPrice}₡, opening bid ${startBid}₡.`,
	);
	for (const candidate of state.players) {
		if (candidate.isEliminated) continue;
		if (candidate.credits < startBid) {
			next = appendLog(
				next,
				candidate.id,
				`${candidate.name} sits out the auction — under the ${startBid}₡ opening bid.`,
			);
			continue;
		}
		roster.push(candidate.id);
	}
	if (roster.length === 0) {
		return appendLog(
			next,
			null,
			`${space.name} remains unclaimed — no pilot could enter the auction.`,
		);
	}
	const auction: AuctionState = {
		index: space.index,
		listPrice,
		startBid,
		currentBid: 0,
		activeBidders: roster,
		turnPlayerId: roster[0],
	};
	return { ...next, auction };
}

/**
 * The pass that triggers the auction: logs the pass (the M2 copy) and opens
 * the gavel on the landing the active pilot just declined. `index` must be
 * the ship's current ring position — the auction opens where it landed.
 */
export function passToAuction(state: GameState, index: number): GameState {
	const player = active(state);
	if (player.position !== index) {
		throw new Error("The auction opens where the ship landed.");
	}
	return openAuction(passProperty(state, index));
}

/**
 * One Bid beat: raises the current bid (gated by the minimum increment and
 * the bidder's cash). A bid from the last bidder standing settles the
 * auction immediately — they win at exactly this bid.
 */
export function auctionBid(state: GameState, playerId: number, amount: number): GameState {
	assertAuctionOpen(state);
	const auction = state.auction as AuctionState;
	if (auction.turnPlayerId !== playerId) {
		throw new Error("It is not this pilot's turn to bid.");
	}
	if (!auction.activeBidders.includes(playerId)) {
		throw new Error(`${playerById(state, playerId).name} has dropped out.`);
	}
	const player = playerById(state, playerId);
	const floor = minNextBid(auction);
	if (!Number.isInteger(amount) || amount < floor) {
		throw new Error(`Bids must be whole credits of at least ${floor}₡.`);
	}
	if (amount > player.credits) {
		throw new Error(`${player.name} cannot afford ${amount}₡.`);
	}
	const raised: AuctionState = { ...auction, currentBid: amount };
	const next: GameState = { ...state, auction: raised };
	if (raised.activeBidders.length === 1) return settleAuction(next);
	return {
		...next,
		auction: { ...raised, turnPlayerId: nextInRoster(raised.activeBidders, playerId) },
	};
}

/**
 * One Drop beat: the pilot leaves the auction. Zero bidders left ⇒ the space
 * goes unclaimed. One left ⇒ FINAL CALL — they may bid to win or drop too.
 */
export function auctionDrop(state: GameState, playerId: number): GameState {
	assertAuctionOpen(state);
	const auction = state.auction as AuctionState;
	if (auction.turnPlayerId !== playerId) {
		throw new Error("It is not this pilot's turn to drop.");
	}
	if (!auction.activeBidders.includes(playerId)) {
		throw new Error(`${playerById(state, playerId).name} has already dropped out.`);
	}
	// The next actor is computed on the OLD roster (before the removal), so
	// the seat order never skips or repeats a pilot.
	const nextActor = nextInRoster(auction.activeBidders, playerId);
	const remaining = auction.activeBidders.filter((id) => id !== playerId);
	if (remaining.length === 0) {
		return settleUnclaimed({ ...state, auction: { ...auction, activeBidders: remaining } });
	}
	return {
		...state,
		auction: { ...auction, activeBidders: remaining, turnPlayerId: nextActor },
	};
}

/** The sole remaining bidder wins at the current bid (always cash-gated). */
function settleAuction(state: GameState): GameState {
	const auction = state.auction as AuctionState;
	const winnerId = auction.activeBidders[0];
	const winner = playerById(state, winnerId);
	const price = auction.currentBid;
	if (price <= 0) throw new Error("An auction settles on a bid, never on silence.");
	if (winner.credits < price) {
		// Unreachable: bids are cash-gated and nothing pays during an auction.
		throw new Error("Auction invariant violated — the winner cannot afford the bid.");
	}
	let next = withCredits(state, winnerId, -price);
	next = { ...next, owners: { ...next.owners, [auction.index]: winnerId } };
	next = { ...next, auction: null };
	return appendLog(
		next,
		winnerId,
		`${winner.name} won ${spaceAt(auction.index).name} at the Orbital Auction for ${price}₡.`,
	);
}

/** Every bidder dropped — the space stays unowned. */
function settleUnclaimed(state: GameState): GameState {
	const auction = state.auction as AuctionState;
	const next: GameState = { ...state, auction: null };
	return appendLog(
		next,
		null,
		`${spaceAt(auction.index).name} went unclaimed — every bidder dropped out.`,
	);
}
