import {
	type AuctionPhase,
	auctionBidderRing,
	auctionMinimumBid,
	nextAuctionActor,
	withAffordableDrops,
} from "./auction-rules";
import { assetAt, isBuyableSpace, playerById, spaceAt } from "./economy";
import { actingPlayer, awaitingEnd } from "./state";
import type { Dice, GameState } from "./types";
import { assertGameState } from "./validation";

function finishAuction(state: GameState, phase: AuctionPhase, winnerId: number | null): GameState {
	if (winnerId === null) return awaitingEnd(state, phase.dice);
	const winner = playerById(state, winnerId);
	if (!winner || winner.bankrupt || winner.credits < phase.highestBid) {
		throw new RangeError("Auction winner is unable to pay");
	}
	const next: GameState = {
		...state,
		players: state.players.map((player) =>
			player.id === winner.id ? { ...player, credits: player.credits - phase.highestBid } : player,
		),
		assets: state.assets.map((asset) =>
			asset.spaceIndex === phase.spaceIndex
				? { ...asset, ownerId: winner.id, tier: 0, mortgaged: false }
				: asset,
		),
	};
	return awaitingEnd(next, phase.dice);
}

function advanceAuction(state: GameState, phase: AuctionPhase, afterId: number): GameState {
	const settledPhase = withAffordableDrops(state, phase);
	const nextActor = nextAuctionActor({ ...state, phase: settledPhase }, afterId);
	if (nextActor !== null) return { ...state, phase: { ...settledPhase, actorId: nextActor } };
	return finishAuction(state, settledPhase, settledPhase.bidderId);
}

export function beginAuction(state: GameState, dice: Dice, spaceIndex: number): GameState {
	assertGameState(state);
	if (state.phase.status !== "purchase") {
		throw new RangeError("Auction requires a purchase transition");
	}
	const space = spaceAt(spaceIndex);
	if (!isBuyableSpace(space) || assetAt(state, spaceIndex).ownerId !== null) {
		throw new RangeError("Auction requires an unowned Planet or Galaxy");
	}
	const bidders = auctionBidderRing(state, spaceIndex);
	if (bidders.length === 0) {
		const settled = awaitingEnd(state, dice);
		assertGameState(settled);
		return settled;
	}
	const actorId = bidders[0];
	if (actorId === undefined) {
		const settled = awaitingEnd(state, dice);
		assertGameState(settled);
		return settled;
	}
	const phase: AuctionPhase = {
		status: "auction",
		dice,
		spaceIndex,
		bidders,
		dropped: [],
		bidderId: null,
		highestBid: 0,
		actorId,
	};
	const next = { ...state, phase };
	assertGameState(next);
	return next;
}

export function bidAuction(state: GameState, amount: number): GameState {
	assertGameState(state);
	if (state.phase.status !== "auction") throw new RangeError("Auction is not active");
	const phase = state.phase;
	const actor = actingPlayer(state);
	const minimum = auctionMinimumBid(state);
	if (!Number.isInteger(amount) || amount < minimum || amount > actor.credits) {
		throw new RangeError(`Bid must be an integer from ${minimum} to ${actor.credits}`);
	}
	const nextPhase: AuctionPhase = { ...phase, bidderId: actor.id, highestBid: amount };
	const next = advanceAuction({ ...state, phase: nextPhase }, nextPhase, actor.id);
	assertGameState(next);
	return next;
}

export function dropAuction(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "auction") throw new RangeError("Auction is not active");
	const phase = state.phase;
	const actor = actingPlayer(state);
	if (actor.id === phase.bidderId) throw new RangeError("The highest bidder cannot drop out");
	const nextPhase: AuctionPhase = { ...phase, dropped: [...phase.dropped, actor.id] };
	const next = advanceAuction({ ...state, phase: nextPhase }, nextPhase, actor.id);
	assertGameState(next);
	return next;
}

export { assertAuctionPhase, auctionMinimumBid } from "./auction-rules";
