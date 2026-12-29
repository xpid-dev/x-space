import { spaceAt } from "./board";
import { transferCredits } from "./players";
import type {
	AuctionState,
	GameState,
	MoveEvent,
	Ownership,
	PlayerState,
	TransitionResult,
} from "./types";

/**
 * Orbital Auctions (docs/8-milestone-trading-auctions.md §1, M7 requirement
 * reversal): passing on — or being unable to afford — an unclaimed
 * Planet/Galaxy hands it to every solvent player instead of leaving it
 * unowned. Pure headless rules; the view layer (stores/auction.svelte.ts)
 * drives the cursor seat through these transitions.
 *
 * Documented defaults (two-way-door choices, see ENGINEERING.md §1):
 * - Bidders are ALL solvent players INCLUDING the passer (classic Monopoly).
 * - Opening bid = max(10, floor(price × 0.1)); quick increments are ≥ 10.
 * - A legal bid is an integer strictly above the standing bid, at least the
 *   opening bid, and never above the bidder's credits.
 * - Solvent players who cannot meet the opening bid auto-drop at open.
 * - Fewer than 2 remaining bidders at open → `auction-failed`: the space
 *   stays unowned (never a forced auto-win in 2p games).
 * - Dropping is permanent. If the CURRENT high bidder drops, their bid is
 *   voided: the standing bid resets to 0 / no high bidder and the rotation
 *   continues.
 * - The auction ends when one bidder remains WITH a standing bid (they win
 *   and pay it), or when everyone is out / the lone survivor never faced a
 *   bid (`auction-failed`).
 *
 * Termination proof: every bid/drop either removes a bidder or strictly
 * raises the standing bid (bounded by the bidder's credits). Fewer players +
 * finite credits ⇒ the rotation always terminates; no rent can arise mid-
 * auction (bids are credit-bounded), so bankruptcy is impossible and the
 * loop can never deadlock.
 *
 * Dependency direction: imports only board.ts / players.ts / types.ts.
 * economy.ts imports THIS module (passBuy is the single trigger path);
 * nothing in the engine imports economy from here (acyclic).
 */

/** Minimum opening bid, regardless of price (documented default). */
export const AUCTION_MIN_OPENING = 10;
/** Opening bid = this fraction of the list price (floored), min AUCTION_MIN_OPENING. */
export const AUCTION_OPENING_FRACTION = 0.1;
/** Quick-increment step between standing bids (documented default). */
export const AUCTION_INCREMENT = 10;

/** The minimum legal opening bid for a space worth `price`. */
export function auctionOpeningBid(price: number): number {
	return Math.max(AUCTION_MIN_OPENING, Math.floor(price * AUCTION_OPENING_FRACTION));
}

/** The seat that must act (order[cursor]), or null when the auction is malformed. */
export function auctionCursorPlayer(state: GameState, auction: AuctionState): PlayerState | null {
	const id = auction.order[auction.cursor];
	if (id === undefined) return null;
	return state.players.find((p) => p.id === id) ?? null;
}

/** True when `playerId` has dropped out of the auction. */
function isDropped(auction: AuctionState, playerId: string): boolean {
	return auction.dropped.includes(playerId);
}

/** Next non-dropped seat in the rotation, wrapping around (never the dropper). */
function advanceCursor(auction: AuctionState): number {
	const count = auction.order.length;
	for (let step = 1; step <= count; step += 1) {
		const candidate = (auction.cursor + step) % count;
		const id = auction.order[candidate];
		if (id !== undefined && !isDropped(auction, id)) return candidate;
	}
	return auction.cursor; // unreachable: callers only advance while bidders remain
}

function requireAuction(state: GameState): AuctionState {
	if (state.auction === null) throw new Error("no orbital auction is running");
	return state.auction;
}

function requireCursorPlayer(state: GameState, auction: AuctionState): PlayerState {
	const bidder = auctionCursorPlayer(state, auction);
	if (!bidder) throw new Error("auction rotation is malformed");
	if (isDropped(auction, bidder.id)) throw new Error("that bidder already dropped out");
	return bidder;
}

/**
 * Open an auction on an unclaimed buyable space. The passer joins the
 * rotation (last); solvent seats that cannot meet the opening bid auto-drop.
 * Fewer than 2 remaining bidders → `auction-failed` (space stays unowned).
 */
export function openAuction(
	state: GameState,
	spaceIndex: number,
	passerId: string,
): TransitionResult {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("space is not for sale");
	}
	if (state.ownership[spaceIndex]) throw new Error("space already owned");
	if (state.auction !== null) throw new Error("an auction is already running");
	if (state.pendingDebt !== null) throw new Error("settle the pending debt first");
	if (state.winnerId !== null) throw new Error("the match is already over");

	const openingBid = auctionOpeningBid(space.price);
	// Rotation starts AFTER the passer and wraps the ring; eliminated seats skip.
	const passerIndex = state.players.findIndex((p) => p.id === passerId);
	if (passerIndex < 0) throw new Error(`unknown player: ${passerId}`);
	const order: string[] = [];
	const dropped: string[] = [];
	const count = state.players.length;
	for (let step = 1; step <= count; step += 1) {
		const candidate = state.players[(passerIndex + step) % count];
		if (!candidate || candidate.bankrupt) continue;
		order.push(candidate.id);
		if (candidate.credits < openingBid) dropped.push(candidate.id);
	}

	const events: MoveEvent[] = [
		{ type: "auction-opened", spaceIndex, openingBid },
		...dropped.map((playerId): MoveEvent => ({ type: "auction-dropped", playerId })),
	];
	const active = order.filter((id) => !dropped.includes(id));
	if (active.length < 2) {
		events.push({ type: "auction-failed", spaceIndex });
		return { state, events };
	}
	// The cursor must start on the FIRST active seat: auto-drops at open may
	// have eliminated order[0] (credits below the opening bid).
	let cursor = 0;
	while (cursor < order.length && dropped.includes(order[cursor])) cursor += 1;
	const auction: AuctionState = {
		spaceIndex,
		currentBid: 0,
		highBidderId: null,
		order,
		cursor,
		dropped,
	};
	return { state: { ...state, auction }, events };
}

/**
 * Settle the rotation after a bid/drop mutates the auction: declare the
 * winner (last standing WITH a standing bid), or fail the auction (everyone
 * out, or the lone survivor never faced a bid — the space stays unowned).
 * Returns the transition when the auction resolves; null when bidding
 * continues with the updated auction state.
 */
function settleRotation(
	state: GameState,
	auction: AuctionState,
	events: MoveEvent[],
): TransitionResult | null {
	const remaining = auction.order.filter((id) => !isDropped(auction, id));
	if (remaining.length === 0) {
		events.push({ type: "auction-failed", spaceIndex: auction.spaceIndex });
		return { state: { ...state, auction: null }, events };
	}
	if (remaining.length === 1) {
		const winnerId = remaining[0];
		if (auction.highBidderId === winnerId && auction.currentBid > 0) {
			// Last bidder standing: pay the standing bid, claim the estate
			// (fresh record — auctions never transfer structures or mortgages).
			const winner = state.players.find((p) => p.id === winnerId);
			if (!winner) {
				events.push({ type: "auction-failed", spaceIndex: auction.spaceIndex });
				return { state: { ...state, auction: null }, events };
			}
			events.push({
				type: "auction-won",
				playerId: winnerId,
				spaceIndex: auction.spaceIndex,
				amount: auction.currentBid,
			});
			const players = transferCredits(state, winnerId, null, auction.currentBid);
			const ownership: Readonly<Record<number, Ownership>> = {
				...state.ownership,
				[auction.spaceIndex]: {
					ownerId: winnerId,
					outposts: 0,
					starbase: false,
					mortgaged: false,
				},
			};
			return { state: { ...state, players, ownership, auction: null }, events };
		}
		// Lone survivor with no standing bid (or the high bidder already dropped):
		// nobody wanted it at a bid — the space stays unowned.
		events.push({ type: "auction-failed", spaceIndex: auction.spaceIndex });
		return { state: { ...state, auction: null }, events };
	}
	return null; // bidding continues
}

/**
 * The cursor seat raises the bid. Legal iff: integer, strictly above the
 * standing bid, at least the opening bid, and within the bidder's credits.
 * Bids never create debt (credit-bounded), so bankruptcy is impossible.
 */
export function placeBid(state: GameState, amount: number): TransitionResult {
	const auction = requireAuction(state);
	const bidder = requireCursorPlayer(state, auction);
	const space = spaceAt(auction.spaceIndex);
	const openingBid =
		space.kind === "property" || space.kind === "galaxy" ? auctionOpeningBid(space.price) : 0;
	if (!Number.isInteger(amount)) throw new Error("bids are whole credits");
	if (amount <= auction.currentBid) throw new Error("bid must beat the standing bid");
	if (amount < openingBid) throw new Error("bid is below the opening bid");
	if (amount > bidder.credits) throw new Error("bid exceeds available credits");

	const events: MoveEvent[] = [{ type: "auction-bid", playerId: bidder.id, amount }];
	const updated: AuctionState = {
		...auction,
		currentBid: amount,
		highBidderId: bidder.id,
		cursor: advanceCursor(auction),
	};
	const settled = settleRotation(state, updated, events);
	if (settled) return settled;
	return { state: { ...state, auction: updated }, events };
}

/**
 * The cursor seat drops out permanently. If they held the standing bid, the
 * bid is voided (currentBid resets to 0 / no high bidder) and the rotation
 * continues from the opening floor.
 */
export function dropOut(state: GameState): TransitionResult {
	const auction = requireAuction(state);
	const bidder = requireCursorPlayer(state, auction);
	const events: MoveEvent[] = [{ type: "auction-dropped", playerId: bidder.id }];
	const voidsBid = auction.highBidderId === bidder.id;
	// Dropping voids a standing bid: the rotation restarts from the opening floor.
	const droppedAuction: AuctionState = {
		...auction,
		dropped: [...auction.dropped, bidder.id],
		currentBid: voidsBid ? 0 : auction.currentBid,
		highBidderId: voidsBid ? null : auction.highBidderId,
	};
	const updated: AuctionState = { ...droppedAuction, cursor: advanceCursor(droppedAuction) };
	const settled = settleRotation(state, updated, events);
	if (settled) return settled;
	return { state: { ...state, auction: updated }, events };
}
