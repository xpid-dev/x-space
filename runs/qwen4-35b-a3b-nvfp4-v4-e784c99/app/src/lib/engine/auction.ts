/**
 * Pure Orbital Auction engine (M7, docs/8-milestone-trading-auctions.md §1).
 * Opened when a commander passes on (or cannot afford) an unclaimed
 * Planet/Galaxy with at least two solvent bidders. Zero Svelte/DOM, zero
 * RNG: every step is a strict improvement — while ≥2 seats remain, a bid
 * raises `currentBid` (bounded by min(credits, list price)) or a drop
 * shrinks the order; the final seat then resolves with exactly one claim
 * (win) or drop (all-pass → unowned). Termination is provable without RNG.
 *
 * Documented two-way-door defaults:
 *  - Opening bid = 10% of list price, floored at the 10 CR minimum increment.
 *  - Minimum raise = 10 CR over the current bid (or the opening bid first).
 *  - Hard bid cap = min(bidder credits, tile list price) — enforced here for
 *    every bidder, human or AI.
 *  - The last seat standing claims at the standing bid (or the opening bid
 *    when no bid ever landed — never for free); dropping instead leaves the
 *    sector unclaimed (the spec's all-pass path).
 *  - Solvent = not bankrupt and holding at least the opening bid.
 *
 * Import edge: this module imports board/log/players/types only — economy.ts
 * calls `openAuction`, never the reverse (no cycle).
 */
import { getSpace } from "./board";
import { appendLog } from "./log";
import { clonePlayers, findPlayer } from "./players";
import type { AuctionState, GameState, Holding, TurnEvent, TurnOutcome } from "./types";

/** Minimum raise over the current bid (CR). */
export const AUCTION_MIN_INCREMENT = 10;

/** List price of a rentable tile, or 0 for non-rentable spaces. */
function listPrice(tile: number): number {
	const space = getSpace(tile);
	return space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
}

/** Opening bid: 10% of list price, never under the minimum increment. */
export function auctionOpeningBid(price: number): number {
	return Math.max(AUCTION_MIN_INCREMENT, Math.round(price * 0.1));
}

/** The smallest legal next bid for an open auction (opening bid first). */
export function auctionMinNextBid(auction: AuctionState): number {
	if (auction.currentBid === 0) return auctionOpeningBid(listPrice(auction.tile));
	return auction.currentBid + AUCTION_MIN_INCREMENT;
}

/** Hard bid cap for a seat: min(credits, list price). 0 when no auction. */
export function auctionBidCap(state: GameState, playerId: number): number {
	const auction = state.auction;
	if (!auction) return 0;
	const player = findPlayer(state.players, playerId);
	return Math.min(player?.credits ?? 0, listPrice(auction.tile));
}

/** Seats allowed to bid: not bankrupt, holding at least the opening bid. */
export function solventBidders(state: GameState, tile: number): number[] {
	const opening = auctionOpeningBid(listPrice(tile));
	return state.players.filter((p) => !p.bankrupt && p.credits >= opening).map((p) => p.id);
}

/**
 * True when passing on `tile` would open an auction: an unclaimed rentable
 * tile with at least two solvent bidders. The view layer uses it to label
 * the PASS action ("PASS → AUCTION"); the engine re-checks on open.
 */
export function canOpenAuction(state: GameState, tile: number): boolean {
	const space = getSpace(tile);
	if (space.kind !== "property" && space.kind !== "galaxy") return false;
	if (state.ownership[tile]) return false;
	return solventBidders(state, tile).length >= 2;
}

/** Clockwise seat order starting at `landerId`, filtered to solvent seats. */
function clockwiseOrder(state: GameState, landerId: number, solvent: readonly number[]): number[] {
	const eligible = new Set(solvent);
	const order: number[] = [];
	const count = state.players.length;
	const start = Math.max(
		0,
		state.players.findIndex((p) => p.id === landerId),
	);
	for (let offset = 0; offset < count; offset += 1) {
		const player = state.players[(start + offset) % count];
		if (player && eligible.has(player.id)) order.push(player.id);
	}
	return order;
}

/**
 * Opens the auction for an unclaimed rentable tile (called by the engine's
 * pass() hand-off). Returns null — leaving the tile unowned — when fewer
 * than two seats are solvent. The landing seat heads the order when solvent.
 */
export function openAuction(state: GameState, tile: number, landerId: number): TurnOutcome | null {
	if (state.phase !== "awaitingLandingAction") {
		throw new Error(`openAuction called outside a landing decision (${state.phase})`);
	}
	const space = getSpace(tile);
	if (space.kind !== "property" && space.kind !== "galaxy") return null;
	if (state.ownership[tile]) return null;
	const solvent = solventBidders(state, tile);
	if (solvent.length < 2) return null;
	const order = clockwiseOrder(state, landerId, solvent);
	if (order.length < 2) return null;
	const auction: AuctionState = { tile, currentBid: 0, highBidderId: null, order, cursor: 0 };
	const opening = auctionOpeningBid(space.price);
	const log = appendLog(
		state.log,
		`Orbital Auction — ${space.name} opens at ${opening} CR among ${order.length} bidders`,
	);
	return {
		state: { ...state, phase: "awaitingAuction", auction, log },
		events: [{ type: "auctionOpened", tile }],
	};
}

function requireAuction(state: GameState, what: string): AuctionState {
	if (state.phase !== "awaitingAuction" || !state.auction) {
		throw new Error(`${what} called outside an open auction (${state.phase})`);
	}
	return state.auction;
}

function requireCursorSeat(state: GameState, auction: AuctionState, bidderId: number): void {
	if (auction.order[auction.cursor] !== bidderId) {
		throw new Error("Auction action out of turn order");
	}
	const bidder = findPlayer(state.players, bidderId);
	if (!bidder || bidder.bankrupt) throw new Error("Auction action by an eliminated seat");
}

/**
 * Places a bid for the cursor seat: strictly above the current bid (or the
 * opening bid first), never over the hard cap. The bid is paid only when the
 * auction settles; the cursor advances to the next seat in order.
 */
export function placeBid(state: GameState, bidderId: number, amount: number): TurnOutcome {
	const auction = requireAuction(state, "placeBid");
	requireCursorSeat(state, auction, bidderId);
	if (auction.order.length === 1) {
		throw new Error("The final bidder must claim or drop — no more raises");
	}
	if (!Number.isInteger(amount) || amount <= 0) throw new Error("Bid must be a positive integer");
	const minimum = auctionMinNextBid(auction);
	if (amount < minimum) throw new Error(`Bid below the minimum raise (${minimum} CR)`);
	const cap = auctionBidCap(state, bidderId);
	if (amount > cap) throw new Error(`Bid above the cap (${cap} CR)`);
	const bidder = findPlayer(state.players, bidderId);
	const tileSpace = getSpace(auction.tile);
	const updated: AuctionState = {
		...auction,
		currentBid: amount,
		highBidderId: bidderId,
		cursor: (auction.cursor + 1) % auction.order.length,
	};
	const log = appendLog(
		state.log,
		`${bidder?.name ?? `Seat ${bidderId}`} bids ${amount} CR on ${tileSpace.name}`,
	);
	return {
		state: { ...state, auction: updated, log },
		events: [{ type: "bidPlaced", tile: auction.tile, amount, bidderId }],
	};
}

/** Settles the auction for the sole remaining seat: pays, claims, files. */
function settleSoleBidder(
	state: GameState,
	auction: AuctionState,
	winnerId: number,
	baseLog: readonly string[],
): TurnOutcome {
	const winner = findPlayer(state.players, winnerId);
	if (!winner) throw new Error("Auction settled with a missing winner");
	const space = getSpace(auction.tile);
	const finalBid = Math.max(auction.currentBid, auctionOpeningBid(listPrice(auction.tile)));
	const players = clonePlayers(state.players);
	const payer = findPlayer(players, winnerId);
	if (!payer) throw new Error("Auction settled with a missing winner");
	payer.credits -= finalBid;
	const holding: Holding = { ownerId: winnerId, outposts: 0, starbase: false, mortgaged: false };
	const ownership = { ...state.ownership, [auction.tile]: holding };
	const log = appendLog(
		baseLog,
		`${winner.name} wins the auction for ${space.name} · -${finalBid} CR`,
	);
	const events: TurnEvent[] = [
		{ type: "auctionWon", tile: auction.tile, amount: finalBid, bidderId: winnerId },
	];
	return {
		state: { ...state, players, ownership, phase: "rolling", auction: null, log },
		events,
	};
}

/**
 * Drops the cursor seat out of the auction. When exactly one seat remains,
 * the auction stays open for that seat's final decision (claim or drop).
 * An empty order leaves the tile unowned and the turn returns to rolling.
 */
export function dropOut(state: GameState, bidderId: number): TurnOutcome {
	const auction = requireAuction(state, "dropOut");
	requireCursorSeat(state, auction, bidderId);
	const bidder = findPlayer(state.players, bidderId);
	const space = getSpace(auction.tile);
	const order = auction.order.filter((id) => id !== bidderId);
	const log = appendLog(state.log, `${bidder?.name ?? `Seat ${bidderId}`} drops out`);
	if (order.length === 0) {
		const allPassLog = appendLog(log, `Every bidder passes — ${space.name} remains unclaimed`);
		return {
			state: { ...state, phase: "rolling", auction: null, log: allPassLog },
			events: [{ type: "auctionAllPass", tile: auction.tile }],
		};
	}
	if (order.length === 1) {
		// Final decision: the sole remaining seat claims or drops next.
		const updated: AuctionState = { ...auction, order, cursor: 0 };
		return { state: { ...state, auction: updated, log }, events: [] };
	}
	const updated: AuctionState = {
		...auction,
		order,
		cursor: auction.cursor % order.length,
	};
	return { state: { ...state, auction: updated, log }, events: [] };
}

/**
 * The final seat standing claims the tile at the standing bid (or the
 * opening bid when no bid ever landed). Ends the auction: winner pays, takes
 * a fresh structure-free holding, and the turn returns to rolling.
 */
export function claimAuction(state: GameState, bidderId: number): TurnOutcome {
	const auction = requireAuction(state, "claimAuction");
	requireCursorSeat(state, auction, bidderId);
	if (auction.order.length !== 1) {
		throw new Error("claimAuction requires the final seat standing");
	}
	return settleSoleBidder(state, auction, bidderId, state.log);
}

/**
 * Structural guard for persisted auction blocks (persistence.ts): plain
 * serializable data, sane indices, distinct in-range seats, cursor inside
 * the order. Seat existence is checked by the caller against the players.
 */
export function isAuctionState(value: unknown): value is AuctionState {
	if (typeof value !== "object" || value === null) return false;
	const a = value as Record<string, unknown>;
	if (!Number.isInteger(a.tile) || (a.tile as number) < 0 || (a.tile as number) > 27) {
		return false;
	}
	if (!Number.isInteger(a.currentBid) || (a.currentBid as number) < 0) return false;
	if (!(a.highBidderId === null || Number.isInteger(a.highBidderId))) return false;
	if (!Array.isArray(a.order) || a.order.length === 0) return false;
	if (!a.order.every((id) => Number.isInteger(id) && (id as number) >= 0)) return false;
	const distinct = new Set(a.order);
	if (distinct.size !== a.order.length) return false;
	if (
		!Number.isInteger(a.cursor) ||
		(a.cursor as number) < 0 ||
		(a.cursor as number) >= a.order.length
	) {
		return false;
	}
	return true;
}

/** Convenience for tests/UI: the seat that must act now, or null. */
export function cursorBidderId(state: GameState): number | null {
	const auction = state.auction;
	if (state.phase !== "awaitingAuction" || !auction) return null;
	return auction.order[auction.cursor] ?? null;
}
