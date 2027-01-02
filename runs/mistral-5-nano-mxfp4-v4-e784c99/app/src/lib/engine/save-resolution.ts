import { auctionIncrement, orderedAuctionBidders } from "./auction";
import { getSpace } from "./board";
import { CARD_CATALOG, cardById, ESCAPE_THRUSTER_ID, isCardId } from "./cards";
import { rentFor } from "./economy";
import { isPurchasableIndex } from "./holdings";
import type { TradeAsset } from "./trading";
import { parseTradeAsset, validateTradeAssets } from "./trading";
import type {
	AuctionResolution,
	CardDeck,
	DeckPile,
	GamePhase,
	Holdings,
	Player,
	Resolution,
	SpeedModifiers,
	TradeResolution,
	VictoryReason,
} from "./types";
import { isSpaceIndex, record, validId } from "./validation";

function fail(message: string): never {
	throw new Error(`Invalid game state: ${message}`);
}

function parseIdList(value: unknown, ids: ReadonlySet<number>): number[] | null {
	if (!Array.isArray(value) || !value.every((id) => validId(id, ids))) return null;
	return [...value];
}

function parseAssets(value: unknown): TradeAsset[] | null {
	if (!Array.isArray(value)) return null;
	const assets = value.map(parseTradeAsset);
	return assets.every((asset): asset is TradeAsset => asset !== null) ? assets : null;
}

export interface ResolutionContext {
	players: readonly Player[];
	holdings: Holdings;
	modifiers: SpeedModifiers;
	round: number;
	legacy: boolean;
}

export function parseResolution(
	value: unknown,
	phase: GamePhase,
	context: ResolutionContext,
): Resolution | null {
	if (phase === "roll" || phase === "end-turn") {
		if (value !== null) fail("resolution must be null");
		return null;
	}
	const resolution = record(value);
	if (!resolution || resolution.kind !== phase) fail("resolution does not match phase");
	const ids = new Set(context.players.map((player) => player.id));
	if (phase === "victory") {
		if (!validId(resolution.winnerId, ids)) fail("victory winner");
		const active = context.players.filter((player) => player.active && !player.bankrupt).length;
		const rawReason = resolution.reason;
		let reason: VictoryReason | undefined =
			rawReason === "elimination" || rawReason === "turn-limit" ? rawReason : undefined;
		if (rawReason !== undefined && reason === undefined) fail("victory resolution reason");
		if (reason === undefined && context.legacy)
			reason = active === 1 ? "elimination" : "turn-limit";
		if (reason !== "elimination" && reason !== "turn-limit") fail("victory resolution reason");
		return { kind: "victory", winnerId: resolution.winnerId, reason };
	}
	if (phase === "card") {
		if (!validId(resolution.playerId, ids) || !isCardId(resolution.cardId)) fail("card resolution");
		const deck = resolution.deck;
		if (
			(deck !== "anomaly" && deck !== "transmission") ||
			cardById(resolution.cardId).deck !== deck
		) {
			fail("card resolution deck");
		}
		return { kind: "card", playerId: resolution.playerId, cardId: resolution.cardId, deck };
	}
	if (phase === "auction") {
		const originPlayerId = resolution.originPlayerId;
		const space = resolution.space;
		const bidders = parseIdList(resolution.bidders, ids);
		const droppedPlayerIds = parseIdList(resolution.droppedPlayerIds, ids);
		const currentBidderId = resolution.currentBidderId;
		const highBidderId = resolution.highBidderId;
		const currentBid = resolution.currentBid;
		const increment = resolution.increment;
		if (
			!validId(originPlayerId, ids) ||
			!isSpaceIndex(space) ||
			!isPurchasableIndex(space) ||
			!bidders ||
			!droppedPlayerIds ||
			bidders.length === 0 ||
			new Set([...bidders, ...droppedPlayerIds]).size !==
				bidders.length + droppedPlayerIds.length ||
			bidders.includes(originPlayerId) ||
			droppedPlayerIds.includes(originPlayerId) ||
			!validId(currentBidderId, ids) ||
			!bidders.includes(currentBidderId) ||
			(highBidderId !== null && (!validId(highBidderId, ids) || !bidders.includes(highBidderId))) ||
			typeof currentBid !== "number" ||
			!Number.isSafeInteger(currentBid) ||
			currentBid < 0 ||
			increment !== auctionIncrement(getSpace(space).price) ||
			(resolution.reason !== "passed" && resolution.reason !== "unaffordable")
		) {
			fail("auction resolution");
		}
		const participants = new Set([...bidders, ...droppedPlayerIds]);
		if (
			context.players.some((player) => {
				const expected = player.id !== originPlayerId && player.active && !player.bankrupt;
				return expected !== participants.has(player.id);
			}) ||
			orderedAuctionBidders(context.players, originPlayerId, bidders).some(
				(id, index) => id !== bidders[index],
			) ||
			(bidders.length === 1 && highBidderId !== null)
		) {
			fail("auction participants");
		}
		const origin = context.players[originPlayerId];
		const affordable = (origin?.credits ?? 0) >= getSpace(space).price;
		if (
			(resolution.reason === "passed" && !affordable) ||
			(resolution.reason === "unaffordable" && affordable)
		) {
			fail("auction reason");
		}
		for (const id of bidders) {
			const player = context.players[id];
			if (!player?.active || player.bankrupt || player.credits < increment) fail("auction bidder");
		}
		if (highBidderId !== null) {
			const highBidder = context.players[highBidderId];
			if (!highBidder || currentBid < increment || currentBid > highBidder.credits)
				fail("auction high bid");
		} else if (currentBid !== 0) fail("auction high bid");
		const parsed: AuctionResolution = {
			kind: "auction",
			originPlayerId,
			space,
			bidders,
			droppedPlayerIds,
			currentBidderId,
			highBidderId,
			currentBid,
			increment,
			reason: resolution.reason,
		};
		if (context.holdings[space].status !== "unowned") fail("auction ownership");
		return parsed;
	}
	if (phase === "trade") {
		const proposerId = resolution.proposerId;
		const recipientId = resolution.recipientId;
		const give = parseAssets(resolution.give);
		const receive = parseAssets(resolution.receive);
		if (
			!validId(proposerId, ids) ||
			!validId(recipientId, ids) ||
			proposerId === recipientId ||
			!give ||
			!receive ||
			(resolution.returnPhase !== "roll" && resolution.returnPhase !== "end-turn") ||
			!context.players[proposerId]?.active ||
			!context.players[recipientId]?.active
		) {
			fail("trade resolution");
		}
		const error = validateTradeAssets(
			context.players,
			context.holdings,
			proposerId,
			recipientId,
			give,
			receive,
		);
		if (error) fail(error);
		const parsed: TradeResolution = {
			kind: "trade",
			proposerId,
			recipientId,
			give,
			receive,
			returnPhase: resolution.returnPhase,
		};
		return parsed;
	}
	if (phase === "takeover") {
		if (
			!context.modifiers.hostileTakeover ||
			!validId(resolution.playerId, ids) ||
			!validId(resolution.sellerId, ids) ||
			resolution.playerId === resolution.sellerId ||
			!isSpaceIndex(resolution.space) ||
			!isPurchasableIndex(resolution.space)
		) {
			fail("takeover resolution");
		}
		const space = getSpace(resolution.space);
		const holding = context.holdings[resolution.space];
		if (
			space.kind !== "property" ||
			holding.status !== "owned" ||
			holding.ownerId !== resolution.sellerId ||
			holding.kind !== "property" ||
			holding.tier !== 0 ||
			resolution.price !== space.price * 2
		) {
			fail("takeover resolution");
		}
		return {
			kind: "takeover",
			playerId: resolution.playerId,
			sellerId: resolution.sellerId,
			space: resolution.space,
			price: resolution.price,
		};
	}
	if (!isSpaceIndex(resolution.space)) fail("resolution space");
	if (phase === "liquidation") {
		const creditor = resolution.creditorId;
		if (
			!validId(resolution.debtorId, ids) ||
			(creditor !== null && !validId(creditor, ids)) ||
			creditor === resolution.debtorId ||
			typeof resolution.amount !== "number" ||
			!Number.isSafeInteger(resolution.amount) ||
			resolution.amount <= 0 ||
			(resolution.reason !== "rent" && resolution.reason !== "fee")
		) {
			fail("liquidation resolution");
		}
		if (resolution.reason === "rent") {
			if (!isPurchasableIndex(resolution.space) || creditor === null) fail("rent resolution");
			const holding = context.holdings[resolution.space];
			if (
				holding.status !== "owned" ||
				holding.ownerId !== creditor ||
				resolution.amount !== rentFor(context.holdings, resolution.space, context.round)
			) {
				fail("rent resolution amount");
			}
		}
		return {
			kind: "liquidation",
			debtorId: resolution.debtorId,
			creditorId: creditor,
			space: resolution.space,
			amount: resolution.amount,
			reason: resolution.reason,
		};
	}
	if (!validId(resolution.playerId, ids) || !isPurchasableIndex(resolution.space))
		fail("resolution player or space");
	const holding = context.holdings[resolution.space];
	if (phase === "purchase") {
		if (holding.status !== "unowned") fail("purchase ownership");
		return { kind: "purchase", playerId: resolution.playerId, space: resolution.space };
	}
	if (holding.status !== "owned" || holding.ownerId !== resolution.playerId)
		fail("landing ownership");
	if (phase === "upgrade") {
		if (getSpace(resolution.space).kind !== "property" || holding.kind !== "property")
			fail("upgrade sector");
		return { kind: "upgrade", playerId: resolution.playerId, space: resolution.space };
	}
	if (getSpace(resolution.space).kind !== "galaxy" || holding.kind !== "galaxy")
		fail("manage sector");
	return { kind: "manage", playerId: resolution.playerId, space: resolution.space };
}

export function validateConservation(
	players: readonly Player[],
	decks: Record<CardDeck, DeckPile>,
	resolution: Resolution | null,
): void {
	const kept = players.flatMap((player) => player.escapeThrusters);
	if (new Set(kept).size !== kept.length || kept.some((id) => id !== ESCAPE_THRUSTER_ID))
		fail("kept cards");
	const piled = [
		...decks.anomaly.draw,
		...decks.anomaly.discard,
		...decks.transmission.draw,
		...decks.transmission.discard,
	];
	const drawn = resolution?.kind === "card" ? [resolution.cardId] : [];
	const all = [...piled, ...kept, ...drawn];
	const catalog = CARD_CATALOG.map((card) => card.id);
	if (
		all.length !== catalog.length ||
		new Set(all).size !== all.length ||
		catalog.some((id) => !all.includes(id))
	) {
		fail("card conservation");
	}
}
