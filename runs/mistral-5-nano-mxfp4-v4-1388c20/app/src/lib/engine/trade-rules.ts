import { BOARD } from "./board";
import {
	assetAt,
	isBuyableSpace,
	ownedGalaxyCount,
	ownsColorPair,
	playerById,
	playerNetWorth,
	spaceAt,
} from "./economy";
import type { GameState, Player, TradeOffer, TradeSide } from "./types";

const PAIR_SYNERGY_FRACTION = 0.25;
const GALAXY_SYNERGY_VALUE = 50;
export const ESCAPE_THRUSTER_VALUE = 100;

function emptySide(side: TradeSide): boolean {
	return side.credits === 0 && side.spaceIndexes.length === 0 && side.escapeThrusters === 0;
}

export function tradeSideEmpty(side: TradeSide): boolean {
	return emptySide(side);
}

function validateSide(state: GameState, side: TradeSide, giver: Player, seen: Set<number>): void {
	if (
		!Number.isInteger(side.credits) ||
		side.credits < 0 ||
		side.credits > giver.credits ||
		!Number.isInteger(side.escapeThrusters) ||
		side.escapeThrusters < 0 ||
		side.escapeThrusters > giver.heldCards.filter((card) => card === "escape-thrusters").length ||
		!Array.isArray(side.spaceIndexes)
	) {
		throw new RangeError("Trade side exceeds the giver's resources");
	}
	for (const spaceIndex of side.spaceIndexes) {
		if (!Number.isInteger(spaceIndex) || seen.has(spaceIndex)) {
			throw new RangeError("Trade assets must be unique known spaces");
		}
		seen.add(spaceIndex);
		const asset = assetAt(state, spaceIndex);
		if (!isBuyableSpace(spaceAt(spaceIndex)) || asset.ownerId !== giver.id || asset.tier !== 0) {
			throw new RangeError("Only un-upgraded assets held by the giver can be traded");
		}
	}
}

function assertStarbasesRemainValid(state: GameState, offer: TradeOffer): void {
	const proposerAssets = new Set(offer.proposerSide.spaceIndexes);
	const recipientAssets = new Set(offer.recipientSide.spaceIndexes);
	const assets = state.assets.map((asset) => {
		if (proposerAssets.has(asset.spaceIndex)) return { ...asset, ownerId: offer.recipientId };
		if (recipientAssets.has(asset.spaceIndex)) return { ...asset, ownerId: offer.proposerId };
		return asset;
	});
	const next = { ...state, assets };
	for (const asset of assets) {
		if (asset.tier !== 4 || asset.ownerId === null) continue;
		const space = spaceAt(asset.spaceIndex);
		if (space.kind === "property" && !ownsColorPair(next, asset.ownerId, space.group)) {
			throw new RangeError(
				"Trade would invalidate a Starbase; keep its System Bonus pair together",
			);
		}
	}
}

export function validateTradeOffer(state: GameState, offer: TradeOffer): void {
	if (!offer || typeof offer !== "object") throw new RangeError("Trade offer is required");
	const proposer = playerById(state, offer.proposerId);
	const recipient = playerById(state, offer.recipientId);
	if (
		!proposer ||
		!recipient ||
		proposer.id === recipient.id ||
		proposer.bankrupt ||
		recipient.bankrupt ||
		proposer.id !== state.players[state.currentPlayerIndex]?.id ||
		proposer.controller === "ai"
	) {
		throw new RangeError(
			"Trade parties must be distinct active Human/AI opponents with a Human proposer",
		);
	}
	const seen = new Set<number>();
	validateSide(state, offer.proposerSide, proposer, seen);
	validateSide(state, offer.recipientSide, recipient, seen);
	if (emptySide(offer.proposerSide) && emptySide(offer.recipientSide)) {
		throw new RangeError("Trade offer cannot be empty");
	}
	assertStarbasesRemainValid(state, offer);
}

export function tradeValuation(state: GameState, playerId: number): number {
	let value = playerNetWorth(state, playerId);
	for (const space of BOARD) {
		if (space.kind !== "property" || !ownsColorPair(state, playerId, space.group)) continue;
		value += space.basePrice * PAIR_SYNERGY_FRACTION;
	}
	value += ownedGalaxyCount(state, playerId) * GALAXY_SYNERGY_VALUE;
	const thrusters =
		state.players
			.find((player) => player.id === playerId)
			?.heldCards.filter((card) => card === "escape-thrusters").length ?? 0;
	return value + thrusters * ESCAPE_THRUSTER_VALUE;
}
