/**
 * Space Monopoly — Milestone 7 Orbital Auctions (docs/8-milestone-trading-auctions.md §1).
 *
 * Pure, phase-guarded auction transitions over the settled GameState. An auction opens
 * whenever a commander declines (or cannot afford) an unclaimed Planet/Galaxy: every
 * solvent commander is a bidder — the landing commander included — acting in seat
 * order. Bidding starts at 10% of list price (floored at 10 CR) and raises by the same
 * increment; a bid must cover the minimum and fit the bidder's credits. The last
 * bidder standing pays the winning bid (ownership + dispatch log); if every bidder
 * drops out (or nobody ever bid), the sector stays unowned.
 *
 * Deadlock-freedom: every step either strictly raises the standing bid (cash-bounded)
 * or shrinks `activeBidders`, so an auction always terminates within
 * `activeBidders.length + Σ floor((bidder.credits − startingBid) / increment) + 1` steps.
 */
import { spaceAt } from "./board";
import { isPurchasable } from "./economy";
import { withLog } from "./state";
import type { AuctionState, GameState, OwnedTile, Player } from "./types";

/** Opening bid = 10% of list price (spec default), floored at 10 CR so micro-boards
 * still auction; the per-raise increment equals the opening bid (quick-increment UX). */
export function auctionStartingBid(price: number): number {
	return Math.max(10, Math.floor(price / 10));
}

/** Solvent (non-bankrupt) player ids in seat order — the auction's bidder pool. */
export function solventPlayerIds(state: GameState): number[] {
	return state.players.filter((player) => !player.bankrupt).map((player) => player.id);
}

/** Minimum legal next bid: the opening bid before anyone bids, else bid + increment. */
export function minNextBid(auction: AuctionState): number {
	return auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minIncrement;
}

/** True when `playerId` is the acting bidder and can cover the minimum next bid. */
export function canAuctionBid(state: GameState, playerId: number): boolean {
	const auction = state.auction;
	if (auction === null || auction.toActId !== playerId) {
		return false;
	}
	const player = state.players.find((candidate) => candidate.id === playerId);
	return player !== undefined && !player.bankrupt && player.credits >= minNextBid(auction);
}

/** Guard shared by every auction action: live match, decision phase, auction prompt. */
function activeAuction(state: GameState): AuctionState {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	if (state.phase !== "decision" || state.prompt?.kind !== "auction") {
		throw new Error("No orbital auction in progress");
	}
	const auction = state.auction;
	if (auction === null) {
		throw new Error("No orbital auction in progress");
	}
	return auction;
}

function actingPlayer(state: GameState, auction: AuctionState, playerId: number): Player {
	if (!auction.activeBidders.includes(playerId)) {
		throw new Error("That commander already dropped out of the auction");
	}
	if (auction.toActId !== playerId) {
		throw new Error("It is not this commander's turn to bid");
	}
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player || player.bankrupt) {
		throw new Error("No solvent commander at that seat");
	}
	return player;
}

/** Next acting bidder after `playerId`, wrapping through the still-active pool. */
function nextBidder(auction: AuctionState, playerId: number): number {
	const pool = auction.activeBidders;
	const start = pool.indexOf(playerId);
	for (let step = 1; step <= pool.length; step += 1) {
		const candidate = pool[(start + step) % pool.length];
		if (candidate !== undefined) {
			return candidate;
		}
	}
	throw new Error("Auction lost its bidder pool");
}

/** Close the auction: the standing high bidder pays, claims the sector, and the
 * landing commander's turn resumes at `awaiting-end`. */
function resolveWin(state: GameState, auction: AuctionState): GameState {
	const space = spaceAt(auction.spaceIndex);
	const winner = state.players.find((player) => player.id === auction.highBidderId);
	const bid = auction.currentBid;
	if (!winner || bid <= 0) {
		throw new Error("Auction resolved without a standing high bid");
	}
	if (winner.credits < bid) {
		throw new Error("Winning bid exceeds the winner's credits");
	}
	const ownership: Record<number, OwnedTile> = {
		...state.ownership,
		[auction.spaceIndex]: { ownerId: winner.id, outposts: 0, mortgaged: false },
	};
	const players = state.players.map((player) =>
		player.id === winner.id ? { ...player, credits: player.credits - bid } : player,
	);
	const next: GameState = {
		...state,
		players,
		ownership,
		auction: null,
		prompt: null,
		phase: "awaiting-end",
	};
	return withLog(next, [
		`AUCTION HAMMER — ${winner.name} wins ${space.name} at ${bid} CR · −${bid} CR.`,
	]);
}

/** Close the auction with no sale: the sector drifts back to unclaimed. */
function resolveNoSale(state: GameState, auction: AuctionState, reason: string): GameState {
	const space = spaceAt(auction.spaceIndex);
	const next: GameState = {
		...state,
		auction: null,
		prompt: null,
		phase: "awaiting-end",
	};
	return withLog(next, [`${space.name} closes unsold (${reason}) — the sector stays unowned.`]);
}

/**
 * Open an auction on an unclaimed purchasable sector. Called by the engine when the
 * landing commander declines the claim (actions.declinePrompt) or cannot afford it
 * (movement.ts). With fewer than two solvent commanders the sector simply stays
 * unowned (defensive — elimination freezes the match at ≤1 survivor).
 */
export function openAuction(state: GameState, spaceIndex: number): GameState {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) {
		throw new Error(`${space.name} cannot be auctioned`);
	}
	if (state.ownership[spaceIndex] !== undefined) {
		throw new Error(`${space.name} is already claimed`);
	}
	const bidders = solventPlayerIds(state);
	if (bidders.length < 2) {
		return withLog(state, [
			`${space.name} drifts past the fleet — no solvent rivals to auction it.`,
		]);
	}
	const startingBid = auctionStartingBid(space.price);
	const auction: AuctionState = {
		spaceIndex,
		startingBid,
		minIncrement: startingBid,
		currentBid: 0,
		highBidderId: null,
		activeBidders: bidders,
		toActId: bidders[0] ?? 0,
	};
	return withLog(
		{ ...state, auction, prompt: { kind: "auction", spaceIndex }, phase: "decision" },
		[`ORBITAL AUCTION — ${space.name} (list ${space.price} CR) opens at ${startingBid} CR.`],
	);
}

/** Place a bid: must cover the minimum next bid and fit the bidder's credits, then the
 * gavel passes to the next active bidder — or hammers the auction when one remains. */
export function auctionBid(state: GameState, playerId: number, amount: number): GameState {
	const auction = activeAuction(state);
	const player = actingPlayer(state, auction, playerId);
	const minimum = minNextBid(auction);
	if (!Number.isInteger(amount) || amount < minimum) {
		throw new Error(`Bid must be at least ${minimum} CR`);
	}
	if (amount > player.credits) {
		throw new Error("Insufficient credits for that bid");
	}
	const space = spaceAt(auction.spaceIndex);
	const raised: AuctionState = {
		...auction,
		currentBid: amount,
		highBidderId: playerId,
	};
	if (raised.activeBidders.length === 1) {
		// Every rival already dropped — hammer it for the standing bid.
		return resolveWin(state, raised);
	}
	const withTurn: AuctionState = { ...raised, toActId: nextBidder(raised, playerId) };
	return withLog({ ...state, auction: withTurn }, [
		`${player.name} bids ${amount} CR on ${space.name}.`,
	]);
}

/** Drop out of the auction: when one bidder remains the gavel hammers (if a bid
 * stands), otherwise the sector closes unsold. */
export function auctionDrop(state: GameState, playerId: number): GameState {
	const auction = activeAuction(state);
	const player = actingPlayer(state, auction, playerId);
	// Next actor from the FULL active pool (circular seat order), then filter the drop.
	const nextId = nextBidder(auction, playerId);
	const remaining = auction.activeBidders.filter((id) => id !== playerId);
	const space = spaceAt(auction.spaceIndex);
	if (remaining.length === 0) {
		return resolveNoSale(state, auction, "every bidder dropped out");
	}
	if (remaining.length === 1 && auction.highBidderId === remaining[0]) {
		return resolveWin(state, { ...auction, activeBidders: remaining });
	}
	const withTurn: AuctionState = {
		...auction,
		activeBidders: remaining,
		toActId: nextId,
	};
	return withLog({ ...state, auction: withTurn }, [
		`${player.name} drops out of the ${space.name} auction.`,
	]);
}
