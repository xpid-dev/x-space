import { playerById, spaceAt } from "./economy";
import { auctionIncrement } from "./rules";
import { activePlayer } from "./state";
import type { GameState, Player, TurnPhase } from "./types";

export type AuctionPhase = Extract<TurnPhase, { status: "auction" }>;

export function auctionPhase(state: GameState): AuctionPhase {
	if (state.phase.status !== "auction") throw new RangeError("Auction is not active");
	return state.phase;
}

export function auctionMinimumBid(state: GameState): number {
	const phase = auctionPhase(state);
	const increment = auctionIncrement(spaceAt(phase.spaceIndex).basePrice);
	return phase.highestBid === 0 ? increment : phase.highestBid + increment;
}

export function auctionRingAfter(state: GameState, afterId: number): Player[] {
	const afterIndex = state.players.findIndex((player) => player.id === afterId);
	const start = afterIndex < 0 ? state.currentPlayerIndex : afterIndex;
	return Array.from({ length: state.players.length }, (_, offset) => {
		return state.players[(start + offset + 1) % state.players.length];
	}).filter((player): player is Player => player !== undefined);
}

export function auctionBidderRing(state: GameState, spaceIndex: number): number[] {
	const landingPlayer = activePlayer(state);
	const openingBid = auctionIncrement(spaceAt(spaceIndex).basePrice);
	return auctionRingAfter(state, landingPlayer.id)
		.filter(
			(player) =>
				player.id !== landingPlayer.id && !player.bankrupt && player.credits >= openingBid,
		)
		.map((player) => player.id);
}

export function nextAuctionActor(state: GameState, afterId: number): number | null {
	const phase = auctionPhase(state);
	const minimum = auctionMinimumBid(state);
	const candidate = auctionRingAfter(state, afterId).find((player) => {
		return (
			phase.bidders.includes(player.id) &&
			!phase.dropped.includes(player.id) &&
			player.id !== phase.bidderId &&
			!player.bankrupt &&
			player.credits >= minimum
		);
	});
	return candidate?.id ?? null;
}

export function withAffordableDrops(state: GameState, phase: AuctionPhase): AuctionPhase {
	const minimum = auctionMinimumBid({ ...state, phase });
	const dropped = [...phase.dropped];
	for (const id of phase.bidders) {
		if (id === phase.bidderId || dropped.includes(id)) continue;
		const player = playerById(state, id);
		if (!player) throw new RangeError("Auction bidder does not exist");
		if (player.bankrupt || player.credits < minimum) dropped.push(id);
	}
	return dropped.length === phase.dropped.length ? phase : { ...phase, dropped };
}

export function assertAuctionPhase(state: GameState): void {
	const phase = auctionPhase(state);
	const space = spaceAt(phase.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new RangeError("Auction requires a Planet or Galaxy");
	}
	if (
		!Number.isInteger(phase.highestBid) ||
		phase.highestBid < 0 ||
		!Number.isInteger(phase.actorId)
	) {
		throw new RangeError("Auction bids and actor must be integers");
	}
	const expectedBidders = auctionBidderRing(state, phase.spaceIndex);
	if (
		phase.bidders.length !== expectedBidders.length ||
		phase.bidders.some((id, index) => id !== expectedBidders[index])
	) {
		throw new RangeError("Auction bidder ring must match the canonical ring");
	}
	const bidderIds = new Set(phase.bidders);
	const dropped = new Set<number>();
	for (const id of phase.dropped) {
		if (!bidderIds.has(id) || dropped.has(id)) {
			throw new RangeError("Auction dropped bidders must be unique participants");
		}
		dropped.add(id);
	}
	if (!bidderIds.has(phase.actorId) || dropped.has(phase.actorId)) {
		throw new RangeError("Auction actor is not an active bidder");
	}
	const actor = playerById(state, phase.actorId);
	if (!actor || actor.bankrupt || actor.credits < auctionMinimumBid(state)) {
		throw new RangeError("Auction actor cannot afford the minimum bid");
	}
	if (phase.bidderId === null) {
		if (phase.highestBid !== 0) throw new RangeError("Auction bid state is inconsistent");
		if (phase.dropped.some((id, index) => id !== phase.bidders[index])) {
			throw new RangeError("Auction opening bidder drops must be a canonical prefix");
		}
	} else {
		const highest = playerById(state, phase.bidderId);
		if (
			!highest ||
			!bidderIds.has(highest.id) ||
			highest.bankrupt ||
			dropped.has(highest.id) ||
			highest.id === actor.id ||
			phase.highestBid < auctionIncrement(space.basePrice) ||
			highest.credits < phase.highestBid
		) {
			throw new RangeError("Auction highest bidder is invalid");
		}
	}
	const settledPhase = withAffordableDrops(state, phase);
	if (
		settledPhase.dropped.length !== phase.dropped.length ||
		settledPhase.dropped.some((id, index) => id !== phase.dropped[index])
	) {
		throw new RangeError("Auction dropped bidders must include all insolvent participants");
	}
	const origin = phase.bidderId ?? activePlayer(state).id;
	const expectedActor = nextAuctionActor({ ...state, phase: settledPhase }, origin);
	if (expectedActor === null) {
		throw new RangeError("Auction has no next actor and must settle");
	}
	if (phase.actorId !== expectedActor) {
		throw new RangeError(
			phase.bidderId === null
				? "Auction opening bidder must act in canonical ring order"
				: "Auction actor must be the canonical next bidder",
		);
	}
}
