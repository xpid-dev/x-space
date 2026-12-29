import { tradeValuation, validateTradeOffer } from "./trade-rules";
import type { GameState, Player, TradeOffer } from "./types";
import { assertGameState } from "./validation";

function transferThrusters(player: Player, remove: number, add: number): Player {
	const heldCards = [...player.heldCards];
	for (let count = 0; count < remove; count += 1) {
		const index = heldCards.indexOf("escape-thrusters");
		if (index >= 0) heldCards.splice(index, 1);
	}
	for (let count = 0; count < add; count += 1) heldCards.push("escape-thrusters");
	return { ...player, heldCards };
}

function applyTradeOffer(state: GameState): GameState {
	if (state.phase.status !== "trade") throw new RangeError("Trade offer is not pending");
	const offer = state.phase.offer;
	validateTradeOffer(state, offer);
	const proposerAssets = new Set(offer.proposerSide.spaceIndexes);
	const recipientAssets = new Set(offer.recipientSide.spaceIndexes);
	const players = state.players.map((player) => {
		if (player.id === offer.proposerId) {
			return transferThrusters(
				{
					...player,
					credits: player.credits - offer.proposerSide.credits + offer.recipientSide.credits,
				},
				offer.proposerSide.escapeThrusters,
				offer.recipientSide.escapeThrusters,
			);
		}
		if (player.id === offer.recipientId) {
			return transferThrusters(
				{
					...player,
					credits: player.credits - offer.recipientSide.credits + offer.proposerSide.credits,
				},
				offer.recipientSide.escapeThrusters,
				offer.proposerSide.escapeThrusters,
			);
		}
		return player;
	});
	return {
		...state,
		players,
		assets: state.assets.map((asset) => {
			if (proposerAssets.has(asset.spaceIndex)) return { ...asset, ownerId: offer.recipientId };
			if (recipientAssets.has(asset.spaceIndex)) return { ...asset, ownerId: offer.proposerId };
			return asset;
		}),
		phase: { status: "awaiting-roll" },
	};
}

export function proposeTrade(state: GameState, offer: TradeOffer): GameState {
	assertGameState(state);
	if (state.phase.status !== "awaiting-roll") throw new RangeError("Trades require awaiting-roll");
	validateTradeOffer(state, offer);
	const next: GameState = { ...state, phase: { status: "trade", offer } };
	assertGameState(next);
	return next;
}

export function acceptTrade(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "trade") throw new RangeError("Trade offer is not pending");
	const next = applyTradeOffer(state);
	assertGameState(next);
	return next;
}

export function declineTrade(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "trade") throw new RangeError("Trade offer is not pending");
	const next: GameState = { ...state, phase: { status: "awaiting-roll" } };
	assertGameState(next);
	return next;
}

export function shouldAcceptTrade(state: GameState, recipientId: number): boolean {
	if (state.phase.status !== "trade") return false;
	const before = tradeValuation(state, recipientId);
	const after = tradeValuation(applyTradeOffer(state), recipientId);
	return after - before >= 0;
}

export {
	ESCAPE_THRUSTER_VALUE,
	tradeSideEmpty,
	tradeValuation,
	validateTradeOffer,
} from "./trade-rules";
