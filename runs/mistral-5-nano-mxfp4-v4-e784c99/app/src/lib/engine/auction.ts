import { getSpace } from "./board";
import { setHolding } from "./holdings";
import { endState, isActive, playerById } from "./turn";
import type { GameActionResult, GameState, Player, PurchasableIndex } from "./types";

export interface AuctionResolution {
	kind: "auction";
	originPlayerId: number;
	space: PurchasableIndex;
	/** Remaining bidders in clockwise seat order after the origin. */
	bidders: readonly number[];
	droppedPlayerIds: readonly number[];
	currentBidderId: number;
	highBidderId: number | null;
	currentBid: number;
	increment: number;
	reason: "passed" | "unaffordable";
}

export type AuctionEvent =
	| {
			type: "auction-started";
			playerId: number;
			space: PurchasableIndex;
			reason: "passed" | "unaffordable";
	  }
	| { type: "auction-bid"; playerId: number; space: PurchasableIndex; amount: number }
	| { type: "auction-drop"; playerId: number; space: PurchasableIndex }
	| { type: "auction-won"; playerId: number; space: PurchasableIndex; price: number }
	| { type: "auction-all-pass"; playerId: number; space: PurchasableIndex };

export function auctionIncrement(price: number): number {
	return Math.max(10, Math.ceil(price * 0.1));
}

export function orderedAuctionBidders(
	players: readonly Player[],
	originPlayerId: number,
	ids: readonly number[],
): number[] {
	const originIndex = players.findIndex((player) => player.id === originPlayerId);
	if (originIndex < 0) throw new Error(`Unknown player ${originPlayerId}`);
	const included = new Set(ids);
	return players
		.map((_, index) => (index - originIndex + players.length) % players.length)
		.sort((a, b) => a - b)
		.map((offset) => players[(originIndex + offset) % players.length]?.id)
		.filter((id): id is number => id !== undefined && included.has(id));
}

function requireResolution(state: GameState) {
	if (state.phase !== "auction") throw new Error(`Cannot resolve auction during ${state.phase}`);
	const resolution = state.resolution;
	const bidder = playerById(state, resolution.currentBidderId);
	if (!isActive(bidder) || !resolution.bidders.includes(bidder.id))
		throw new Error("Auction bidder is no longer eligible");
	return { resolution, bidder };
}

function finish(
	state: GameState,
	resolution: AuctionResolution,
	events: AuctionEvent[],
): GameActionResult {
	if (resolution.bidders.length === 0) {
		return {
			state: endState(state),
			events: [
				...events,
				{ type: "auction-all-pass", playerId: resolution.originPlayerId, space: resolution.space },
			],
		};
	}
	const [winnerId] = resolution.bidders;
	if (
		winnerId === undefined ||
		resolution.bidders.length !== 1 ||
		resolution.highBidderId !== winnerId ||
		resolution.currentBid <= 0
	) {
		return {
			state: {
				...state,
				phase: "auction",
				resolution: {
					...resolution,
					currentBidderId:
						resolution.bidders.length === 1
							? (winnerId ?? resolution.currentBidderId)
							: resolution.currentBidderId,
				},
			},
			events,
		};
	}
	const winner = playerById(state, winnerId);
	if (winner.credits < resolution.currentBid)
		throw new Error("Auction winner cannot afford high bid");
	const players = state.players.map((player) =>
		player.id === winnerId
			? { ...player, credits: player.credits - resolution.currentBid }
			: player,
	);
	const holdings = setHolding(state, resolution.space, {
		status: "owned",
		ownerId: winnerId,
		...(getSpace(resolution.space).kind === "property"
			? { kind: "property" as const, tier: 0 as const }
			: { kind: "galaxy" as const }),
		mortgaged: false,
	});
	return {
		state: endState({ ...state, players }, players, holdings),
		events: [
			...events,
			{
				type: "auction-won",
				playerId: winnerId,
				space: resolution.space,
				price: resolution.currentBid,
			},
		],
	};
}

export function startAuction(
	state: GameState,
	originPlayerId: number,
	space: PurchasableIndex,
	reason: "passed" | "unaffordable",
): GameActionResult {
	const origin = playerById(state, originPlayerId);
	if (!isActive(origin) || state.players[state.currentPlayerIndex]?.id !== originPlayerId)
		throw new Error("Auction origin must be the active current player");
	const currentResolution = state.resolution;
	const purchaseEntry =
		state.phase === "purchase" &&
		currentResolution?.kind === "purchase" &&
		currentResolution.playerId === originPlayerId &&
		currentResolution.space === space;
	const landingEntry =
		(state.phase === "roll" || state.phase === "end-turn") && currentResolution === null;
	if ((!purchaseEntry && !landingEntry) || origin.position !== space)
		throw new Error("Auction requires a matching purchase or landing context");
	if (state.holdings[space].status !== "unowned")
		throw new Error("Auction sector is already owned");
	const affordable = origin.credits >= getSpace(space).price;
	if ((reason === "passed" && !affordable) || (reason === "unaffordable" && affordable))
		throw new Error("Auction reason does not match origin affordability");
	if (!purchaseEntry && reason !== "unaffordable")
		throw new Error("Landing auctions require an unaffordable origin");
	const increment = auctionIncrement(getSpace(space).price);
	const eligible = state.players.filter(
		(player) => player.id !== originPlayerId && isActive(player) && player.credits >= increment,
	);
	const dropped = state.players
		.filter(
			(player) => player.id !== originPlayerId && isActive(player) && player.credits < increment,
		)
		.map((player) => player.id);
	const bidders = orderedAuctionBidders(
		state.players,
		originPlayerId,
		eligible.map((player) => player.id),
	);
	const resolution: AuctionResolution = {
		kind: "auction",
		originPlayerId,
		space,
		bidders,
		droppedPlayerIds: dropped,
		currentBidderId: bidders[0] ?? originPlayerId,
		highBidderId: null,
		currentBid: 0,
		increment,
		reason,
	};
	const events: AuctionEvent[] = [
		{ type: "auction-started", playerId: originPlayerId, space, reason },
	];
	return finish(state, resolution, events);
}

export function bidAuction(state: GameState, amount: number): GameActionResult {
	const { resolution, bidder } = requireResolution(state);
	const minimum = resolution.currentBid + resolution.increment;
	if (!Number.isSafeInteger(amount) || amount < minimum)
		throw new Error(`Bid must be at least ${minimum} CR`);
	if (amount > bidder.credits) throw new Error("Bid exceeds available credits");
	const next: AuctionResolution = {
		...resolution,
		highBidderId: bidder.id,
		currentBid: amount,
	};
	const event: AuctionEvent = {
		type: "auction-bid",
		playerId: bidder.id,
		space: resolution.space,
		amount,
	};
	if (resolution.bidders.length === 1) return finish(state, next, [event]);
	const remaining = resolution.bidders.filter((id) => id !== bidder.id);
	const nextBidder = orderedAuctionBidders(state.players, bidder.id, remaining)[0];
	if (nextBidder === undefined) throw new Error("Auction has no next bidder");
	return finish(state, { ...next, currentBidderId: nextBidder }, [event]);
}

export function dropAuctionBidder(state: GameState): GameActionResult {
	const { resolution, bidder } = requireResolution(state);
	const bidders = resolution.bidders.filter((id) => id !== bidder.id);
	const droppedPlayerIds = [...resolution.droppedPlayerIds, bidder.id];
	const next: AuctionResolution = {
		...resolution,
		bidders,
		droppedPlayerIds,
		highBidderId: resolution.highBidderId === bidder.id ? null : resolution.highBidderId,
		currentBid: resolution.highBidderId === bidder.id ? 0 : resolution.currentBid,
	};
	const event: AuctionEvent = {
		type: "auction-drop",
		playerId: bidder.id,
		space: resolution.space,
	};
	if (bidders.length === 0) return finish(state, next, [event]);
	const nextBidder = orderedAuctionBidders(state.players, bidder.id, bidders)[0] ?? bidders[0];
	if (nextBidder === undefined) throw new Error("Auction has no remaining bidder");
	return finish(state, { ...next, currentBidderId: nextBidder }, [event]);
}
