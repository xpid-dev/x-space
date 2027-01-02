import { spaceAt } from "./board";
import { isPurchasable } from "./economy";
import { BOARD_SIZE, type GameState, type PendingAction } from "./types";

/** Bids advance in fixed steps; the opening bid is 10% of list price (min 10). */
export const AUCTION_MIN_INCREMENT = 10;

export function auctionStartingBid(price: number): number {
	return Math.max(AUCTION_MIN_INCREMENT, Math.ceil(price / 10));
}

/** Smallest legal next bid for an in-flight auction pending action. */
export function auctionMinBid(pending: Extract<PendingAction, { kind: "auction" }>): number {
	const space = spaceAt(pending.spaceIndex);
	return pending.currentBid === 0
		? auctionStartingBid(isPurchasable(space) ? space.price : 0)
		: pending.currentBid + AUCTION_MIN_INCREMENT;
}

function assertIndex(spaceIndex: number): void {
	if (!Number.isInteger(spaceIndex) || spaceIndex < 0 || spaceIndex >= BOARD_SIZE) {
		throw new RangeError(`Space index out of range: ${spaceIndex}`);
	}
}

function auctionPending(state: GameState): Extract<PendingAction, { kind: "auction" }> | null {
	if (state.phase !== "awaitingAuction" || state.pendingAction?.kind !== "auction") return null;
	return state.pendingAction;
}

/** Award the space to the high bidder at `currentBid`, or leave it unowned. */
function terminateAuction(
	state: GameState,
	pending: Extract<PendingAction, { kind: "auction" }>,
): GameState {
	const highBidder = pending.highBidderId
		? state.players.find((p) => p.id === pending.highBidderId)
		: undefined;
	if (!highBidder || pending.currentBid <= 0 || highBidder.credits < pending.currentBid) {
		return { ...state, phase: "awaitingEndTurn", pendingAction: null };
	}
	return {
		...state,
		players: state.players.map((p) =>
			p.id === highBidder.id ? { ...p, credits: p.credits - pending.currentBid } : p,
		),
		ownership: {
			...state.ownership,
			[pending.spaceIndex]: { ownerId: highBidder.id, upgradeLevel: 0, mortgaged: false },
		},
		phase: "awaitingEndTurn",
		pendingAction: null,
	};
}

/**
 * Advance to the next participant after `fromId`, removing anyone who cannot
 * afford the next minimum bid. Terminates when at most one participant
 * remains (awarding only when a high bidder exists).
 */
function advanceAuction(
	state: GameState,
	pending: Extract<PendingAction, { kind: "auction" }>,
	fromId: string,
): GameState {
	if (pending.participants.length <= 1) return terminateAuction(state, pending);
	const minBid = auctionMinBid(pending);
	const fromIdx = pending.participants.indexOf(fromId);
	const rotated =
		fromIdx >= 0
			? [...pending.participants.slice(fromIdx + 1), ...pending.participants.slice(0, fromIdx)]
			: [...pending.participants];
	const pruned = new Set<string>();
	for (const nextId of rotated) {
		if (nextId === pending.highBidderId) continue; // holds the bid; never re-selected/pruned
		const candidate = state.players.find((p) => p.id === nextId);
		if (candidate && !candidate.bankrupt && candidate.credits >= minBid) {
			return {
				...state,
				pendingAction: {
					...pending,
					participants: pending.participants.filter((id) => !pruned.has(id)),
					currentBidderId: nextId,
				},
			};
		}
		pruned.add(nextId);
	}
	return terminateAuction(state, {
		...pending,
		participants: pending.participants.filter((id) => !pruned.has(id)),
	});
}

/**
 * Open an Orbital Auction for an unclaimed purchasable space. Eligible
 * bidders are non-bankrupt players with at least the starting bid, ordered
 * after the initiator (initiator last). Fewer than two eligible bidders means
 * no auction: the space stays unowned and the turn proceeds to endTurn.
 */
export function enterAuction(state: GameState, spaceIndex: number, initiatorId: string): GameState {
	assertIndex(spaceIndex);
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space) || state.ownership[spaceIndex]) return state;
	const startingBid = auctionStartingBid(space.price);
	const order = [...state.players, ...state.players];
	const initiatorPos = order.findIndex((p) => p.id === initiatorId);
	const eligible: string[] = [];
	const seen = new Set<string>();
	for (
		let step = 1;
		step <= state.players.length && eligible.length < state.players.length;
		step += 1
	) {
		const candidate = order[(initiatorPos + step) % state.players.length];
		if (!candidate || seen.has(candidate.id)) continue;
		seen.add(candidate.id);
		if (!candidate.bankrupt && candidate.credits >= startingBid) eligible.push(candidate.id);
	}
	// Initiator is appended last (already visited last in the wrap order above
	// when it is eligible); re-sort so non-initiators keep their order and the
	// initiator always closes the rotation.
	const participants = [
		...eligible.filter((id) => id !== initiatorId),
		...(eligible.includes(initiatorId) ? [initiatorId] : []),
	];
	if (participants.length < 2) return { ...state, phase: "awaitingEndTurn", pendingAction: null };
	return {
		...state,
		phase: "awaitingAuction",
		pendingAction: {
			kind: "auction",
			spaceIndex,
			currentBid: 0,
			highBidderId: null,
			currentBidderId: participants[0] as string,
			participants,
		},
	};
}

/** Place a bid for the current bidder. Invalid bids are no-ops. */
export function auctionBid(state: GameState, amount: number): GameState {
	const pending = auctionPending(state);
	if (!pending || !Number.isInteger(amount)) return state;
	const bidder = state.players.find((p) => p.id === pending.currentBidderId);
	if (!bidder || bidder.bankrupt) return state;
	if (amount < auctionMinBid(pending) || amount > bidder.credits) return state;
	const updated: Extract<PendingAction, { kind: "auction" }> = {
		...pending,
		currentBid: amount,
		highBidderId: bidder.id,
	};
	return advanceAuction(state, updated, bidder.id);
}

/** Bid the smallest legal amount (the quick-increment button). */
export function auctionQuickBid(state: GameState): GameState {
	const pending = auctionPending(state);
	if (!pending) return state;
	return auctionBid(state, auctionMinBid(pending));
}

/** Current bidder drops out; a high bidder dropping voids the standing bid. */
export function auctionDropOut(state: GameState): GameState {
	const pending = auctionPending(state);
	if (!pending) return state;
	const dropper = state.players.find((p) => p.id === pending.currentBidderId);
	if (!dropper) return state;
	const participants = pending.participants.filter((id) => id !== dropper.id);
	const voided = pending.highBidderId === dropper.id;
	const updated: Extract<PendingAction, { kind: "auction" }> = {
		...pending,
		participants,
		...(voided ? { currentBid: 0, highBidderId: null } : {}),
	};
	if (participants.length <= 1) return terminateAuction(state, updated);
	return advanceAuction(state, updated, dropper.id);
}
