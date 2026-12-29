import { getSpace } from "./board";
import { appendLog, playerById, requirePending, withPlayer } from "./helpers";
import type { GameState, PendingAction, PlayerId } from "./types";

export const AUCTION_INCREMENT = 10;

/** Opening bid: 10% of list price, floored at the increment. */
export function auctionOpeningBid(price: number): number {
	return Math.max(AUCTION_INCREMENT, Math.floor(price / 10));
}

/** Minimum acceptable next bid for an in-flight auction. */
export function auctionNextMin(pending: Extract<PendingAction, { type: "auction" }>): number {
	return pending.currentBid === 0 ? pending.openingBid : pending.currentBid + pending.increment;
}

/** Solvent, non-bankrupt players other than the lander who can cover the opening bid, in seat order. */
export function auctionEligibleBidders(
	state: GameState,
	index: number,
	landerId: PlayerId,
): PlayerId[] {
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") return [];
	const opening = auctionOpeningBid(space.price);
	return state.players
		.filter((p) => p.id !== landerId && !p.bankrupt && p.credits >= opening)
		.map((p) => p.id);
}

/**
 * Open an auction for a passed `buy` pending action. With no eligible
 * bidder the pending action simply clears and the space stays unowned.
 */
export function startAuction(
	state: GameState,
	pending: { playerId: PlayerId; index: number },
): GameState {
	const space = getSpace(pending.index);
	if (space.kind !== "property" && space.kind !== "galaxy")
		return { ...state, pendingAction: null };
	const eligible = auctionEligibleBidders(state, pending.index, pending.playerId);
	if (eligible.length === 0) return { ...state, pendingAction: null };
	const opening = auctionOpeningBid(space.price);
	// First offer goes to the next eligible seat after the lander.
	const first = eligible.find((id) => id > pending.playerId) ?? eligible[0];
	if (first === undefined) return { ...state, pendingAction: null };
	const next: GameState = {
		...state,
		pendingAction: {
			type: "auction",
			playerId: pending.playerId,
			index: pending.index,
			openingBid: opening,
			increment: AUCTION_INCREMENT,
			currentBid: 0,
			highBidderId: null,
			currentBidderId: first,
			activeBidders: [...eligible],
		},
	};
	return appendLog(
		next,
		pending.playerId,
		"auction",
		`Orbital auction opened for ${space.name} (opening bid ${opening} CR)`,
	);
}

/** Next seat after `fromId` (wrapping) that is still active; undefined when none remain. */
function nextActiveSeat(
	pending: Extract<PendingAction, { type: "auction" }>,
	fromId: PlayerId,
): PlayerId | undefined {
	for (let step = 1; step <= 4; step += 1) {
		const candidate = ((fromId + step) % 4) as PlayerId;
		if (pending.activeBidders.includes(candidate)) return candidate;
	}
	return undefined;
}

function award(state: GameState, pending: Extract<PendingAction, { type: "auction" }>): GameState {
	const winnerId = pending.highBidderId;
	if (winnerId === null) throw new Error("Cannot award an auction with no high bidder");
	const winner = playerById(state, winnerId);
	const space = getSpace(pending.index);
	let next = withPlayer(state, { ...winner, credits: winner.credits - pending.currentBid });
	next = {
		...next,
		ownership: {
			...next.ownership,
			[pending.index]: { ownerId: winner.id, outposts: 0, starbase: false, mortgaged: false },
		},
		pendingAction: null,
	};
	return appendLog(
		next,
		winner.id,
		"auction",
		`${winner.name} won the auction for ${space.name} for ${pending.currentBid} CR`,
	);
}

function unsold(state: GameState, pending: Extract<PendingAction, { type: "auction" }>): GameState {
	const space = getSpace(pending.index);
	return appendLog(
		{ ...state, pendingAction: null },
		pending.playerId,
		"auction",
		`The auction for ${space.name} ended unsold`,
	);
}

/**
 * Advance to the next bidder, permanently dropping bidders who can no
 * longer cover the next minimum. Returns the awarded/unsold state when
 * the auction ends, otherwise a state with a new `currentBidderId`.
 * Termination: every call either awards/unsells or moves the offer to a
 * strictly later seat, and bids strictly increase, bounded by cash.
 */
function advance(
	state: GameState,
	pending: Extract<PendingAction, { type: "auction" }>,
): GameState {
	const nextMin = auctionNextMin(pending);
	let active = [...pending.activeBidders];
	// If only the high bidder remains, they win at the current bid.
	if (active.length === 1 && pending.highBidderId !== null && active[0] === pending.highBidderId) {
		return award(state, pending);
	}
	let from = pending.currentBidderId;
	for (;;) {
		const candidate = nextActiveSeat({ ...pending, activeBidders: active }, from);
		if (candidate === undefined) {
			// Everyone else was pruned; the high bidder (if any) takes it.
			if (pending.highBidderId !== null) return award(state, pending);
			return unsold(state, pending);
		}
		// The scan wrapped past every other active bidder back to the high
		// bidder: they are the last contender standing.
		if (pending.highBidderId !== null && candidate === pending.highBidderId) {
			return award(state, pending);
		}
		const bidder = playerById(state, candidate);
		if (bidder.credits < nextMin) {
			active = active.filter((id) => id !== candidate);
			if (
				active.length === 1 &&
				pending.highBidderId !== null &&
				active[0] === pending.highBidderId
			) {
				return award(state, pending);
			}
			if (active.length === 0) return unsold(state, pending);
			from = candidate;
			continue;
		}
		return {
			...state,
			pendingAction: { ...pending, activeBidders: active, currentBidderId: candidate },
		};
	}
}

/** Bid (defaults to the next minimum). Amount must be an integer ≥ nextMin and ≤ cash. */
export function auctionBid(state: GameState, amount?: number): GameState {
	const pending = requirePending(state, "auction");
	const bidder = playerById(state, pending.currentBidderId);
	if (!bidder || bidder.bankrupt) throw new Error("Current bidder is not eligible");
	const bid = amount ?? auctionNextMin(pending);
	if (!Number.isInteger(bid)) throw new Error("Bid must be a whole number of credits");
	if (bid < auctionNextMin(pending))
		throw new Error(`Bid must be at least ${auctionNextMin(pending)} CR`);
	if (bid > bidder.credits) throw new Error("Bid exceeds available credits");
	const updated: Extract<PendingAction, { type: "auction" }> = {
		...pending,
		currentBid: bid,
		highBidderId: bidder.id,
	};
	return advance(state, updated);
}

/** Drop out permanently. The high bidder cannot drop — their bid stands. */
export function auctionDropOut(state: GameState): GameState {
	const pending = requirePending(state, "auction");
	if (pending.highBidderId === pending.currentBidderId) {
		throw new Error("The high bidder cannot drop out of an auction");
	}
	const active = pending.activeBidders.filter((id) => id !== pending.currentBidderId);
	if (active.length === 0) return unsold(state, pending);
	const updated: Extract<PendingAction, { type: "auction" }> = {
		...pending,
		activeBidders: active,
	};
	return advance(state, updated);
}
