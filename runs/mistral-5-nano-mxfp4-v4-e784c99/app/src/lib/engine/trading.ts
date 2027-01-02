import { ESCAPE_THRUSTER_ID } from "./cards";
import { isPurchasableIndex } from "./holdings";
import { isActive, playerById } from "./turn";
import type { GameActionResult, GameState, Holdings, Player, PurchasableIndex } from "./types";
import { record } from "./validation";

export type TradeAsset =
	| { kind: "credits"; amount: number }
	| { kind: "sector"; space: PurchasableIndex }
	| { kind: "card"; cardId: typeof ESCAPE_THRUSTER_ID };

export interface TradeResolution {
	kind: "trade";
	proposerId: number;
	recipientId: number;
	/** Assets the proposer gives; receive assets come from the recipient. */
	give: readonly TradeAsset[];
	receive: readonly TradeAsset[];
	returnPhase: "roll" | "end-turn";
}

export type TradeEvent =
	| {
			type: "trade-offered";
			playerId: number;
			recipientId: number;
			give: readonly TradeAsset[];
			receive: readonly TradeAsset[];
	  }
	| {
			type: "trade-completed";
			playerId: number;
			recipientId: number;
			give: readonly TradeAsset[];
			receive: readonly TradeAsset[];
	  }
	| { type: "trade-declined"; playerId: number; recipientId: number };

export function parseTradeAsset(value: unknown): TradeAsset | null {
	const asset = record(value);
	if (!asset) return null;
	if (asset.kind === "credits") {
		return typeof asset.amount === "number" &&
			Number.isSafeInteger(asset.amount) &&
			asset.amount > 0
			? { kind: "credits", amount: asset.amount }
			: null;
	}
	if (asset.kind === "sector") {
		return typeof asset.space === "number" && isPurchasableIndex(asset.space)
			? { kind: "sector", space: asset.space }
			: null;
	}
	if (asset.kind === "card" && asset.cardId === ESCAPE_THRUSTER_ID)
		return { kind: "card", cardId: ESCAPE_THRUSTER_ID };
	return null;
}

function creditTotal(assets: readonly TradeAsset[]): number {
	return assets.reduce((total, asset) => total + (asset.kind === "credits" ? asset.amount : 0), 0);
}

type TradeReference = Exclude<TradeAsset, { kind: "credits" }>;

function referenceKey(asset: TradeReference): string {
	return asset.kind === "sector" ? `sector:${asset.space}` : `card:${asset.cardId}`;
}

function referenceKeys(assets: readonly TradeAsset[]): string[] {
	return assets.flatMap((asset) => (asset.kind === "credits" ? [] : [referenceKey(asset)]));
}

function validateSide(
	assets: readonly TradeAsset[],
	owner: Player,
	holdings: Holdings,
): string | null {
	if (assets.length === 0) return "Trade sides cannot be empty";
	if (assets.filter((asset) => asset.kind === "credits").length > 1)
		return "Only one credit entry is allowed per side";
	const references = referenceKeys(assets);
	if (new Set(references).size !== references.length) return "Duplicate trade asset";
	if (!Number.isSafeInteger(creditTotal(assets)) || creditTotal(assets) > owner.credits)
		return "Trade credits exceed available balance";
	for (const asset of assets) {
		if (asset.kind === "sector") {
			const holding = holdings[asset.space];
			if (holding.status !== "owned" || holding.ownerId !== owner.id)
				return "Trade sector ownership is stale";
			if (holding.kind === "property" && holding.tier !== 0)
				return "Upgraded planets cannot be traded";
		}
		if (asset.kind === "card" && !owner.escapeThrusters.includes(asset.cardId))
			return "Trade card ownership is stale";
	}
	return null;
}

/** Returns a validation error, or null when both sides can execute atomically. */
export function validateTradeAssets(
	players: readonly Player[],
	holdings: Holdings,
	proposerId: number,
	recipientId: number,
	give: readonly TradeAsset[],
	receive: readonly TradeAsset[],
): string | null {
	if (proposerId === recipientId) return "Self-trades are not allowed";
	const proposer = players.find((player) => player.id === proposerId);
	const recipient = players.find((player) => player.id === recipientId);
	if (!proposer || !recipient || !isActive(proposer) || !isActive(recipient))
		return "Trade participants must be active";
	if ([...give, ...receive].some((asset) => parseTradeAsset(asset) === null))
		return "Invalid trade asset";
	const giveReferences = referenceKeys(give);
	const receiveReferences = referenceKeys(receive);
	if (
		new Set(giveReferences).size !== giveReferences.length ||
		new Set(receiveReferences).size !== receiveReferences.length
	)
		return "Duplicate trade asset";
	const references = [...giveReferences, ...receiveReferences];
	if (new Set(references).size !== references.length) return "Asset appears on both sides";
	const sideError =
		validateSide(give, proposer, holdings) ?? validateSide(receive, recipient, holdings);
	if (sideError) return sideError;
	const proposerCredits = proposer.credits - creditTotal(give) + creditTotal(receive);
	const recipientCredits = recipient.credits - creditTotal(receive) + creditTotal(give);
	if (
		!Number.isSafeInteger(proposerCredits) ||
		!Number.isSafeInteger(recipientCredits) ||
		proposerCredits < 0 ||
		recipientCredits < 0
	)
		return "Trade produces an invalid credit balance";
	return null;
}

function requireOffer(state: GameState) {
	if (state.phase !== "roll" && state.phase !== "end-turn")
		throw new Error(`Cannot offer a trade during ${state.phase}`);
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer || !isActive(proposer)) throw new Error("Trade proposer is not active");
	return { proposer, returnPhase: state.phase };
}

export function offerTrade(
	state: GameState,
	recipientId: number,
	give: readonly TradeAsset[],
	receive: readonly TradeAsset[],
): GameActionResult {
	const { proposer, returnPhase } = requireOffer(state);
	const error = validateTradeAssets(
		state.players,
		state.holdings,
		proposer.id,
		recipientId,
		give,
		receive,
	);
	if (error) throw new Error(error);
	return {
		state: {
			...state,
			phase: "trade",
			resolution: {
				kind: "trade",
				proposerId: proposer.id,
				recipientId,
				give,
				receive,
				returnPhase,
			},
		},
		events: [
			{
				type: "trade-offered",
				playerId: proposer.id,
				recipientId,
				give,
				receive,
			},
		],
	};
}

function requireTrade(state: GameState): TradeResolution {
	if (state.phase !== "trade") throw new Error(`Cannot resolve trade during ${state.phase}`);
	return state.resolution;
}

function restoredState(
	state: GameState,
	resolution: TradeResolution,
	players: Player[],
	holdings: Holdings,
): GameState {
	return { ...state, players, holdings, phase: resolution.returnPhase, resolution: null };
}

export function acceptTrade(state: GameState): GameActionResult {
	const resolution = requireTrade(state);
	const error = validateTradeAssets(
		state.players,
		state.holdings,
		resolution.proposerId,
		resolution.recipientId,
		resolution.give,
		resolution.receive,
	);
	if (error) throw new Error(error);
	const giveCredits = creditTotal(resolution.give);
	const receiveCredits = creditTotal(resolution.receive);
	const delta = receiveCredits - giveCredits;
	const cardMoves = [
		...resolution.give.flatMap((asset) =>
			asset.kind === "card"
				? [{ cardId: asset.cardId, from: resolution.proposerId, to: resolution.recipientId }]
				: [],
		),
		...resolution.receive.flatMap((asset) =>
			asset.kind === "card"
				? [{ cardId: asset.cardId, from: resolution.recipientId, to: resolution.proposerId }]
				: [],
		),
	];
	const players = state.players.map((player) => {
		if (player.id !== resolution.proposerId && player.id !== resolution.recipientId) return player;
		const direction = player.id === resolution.proposerId ? delta : -delta;
		let escapeThrusters = player.escapeThrusters;
		for (const move of cardMoves) {
			if (move.from === player.id)
				escapeThrusters = escapeThrusters.filter((id) => id !== move.cardId);
			if (move.to === player.id) escapeThrusters = [...escapeThrusters, move.cardId];
		}
		return { ...player, credits: player.credits + direction, escapeThrusters };
	});
	let holdings = state.holdings;
	for (const asset of resolution.give) {
		if (asset.kind !== "sector") continue;
		const holding = holdings[asset.space];
		if (holding.status !== "owned") throw new Error("Trade sector is unowned");
		holdings = { ...holdings, [asset.space]: { ...holding, ownerId: resolution.recipientId } };
	}
	for (const asset of resolution.receive) {
		if (asset.kind !== "sector") continue;
		const holding = holdings[asset.space];
		if (holding.status !== "owned") throw new Error("Trade sector is unowned");
		holdings = { ...holdings, [asset.space]: { ...holding, ownerId: resolution.proposerId } };
	}
	return {
		state: restoredState(state, resolution, players, holdings),
		events: [
			{
				type: "trade-completed",
				playerId: resolution.proposerId,
				recipientId: resolution.recipientId,
				give: resolution.give,
				receive: resolution.receive,
			},
		],
	};
}

export function declineTrade(state: GameState): GameActionResult {
	const resolution = requireTrade(state);
	playerById(state, resolution.proposerId);
	playerById(state, resolution.recipientId);
	return {
		state: restoredState(state, resolution, state.players, state.holdings),
		events: [
			{
				type: "trade-declined",
				playerId: resolution.proposerId,
				recipientId: resolution.recipientId,
			},
		],
	};
}
