import { buildUpgrade } from "$lib/engine/assets";
import { BOARD } from "$lib/engine/board";
import { resolveCard } from "$lib/engine/card-actions";
import { buyProperty, buyTakeover, endTurn, passPurchase, passTakeover } from "$lib/engine/game";
import { upgradeCost } from "$lib/engine/rules";
import type { CardId, Dice, GameState, RandomSource } from "$lib/engine/types";
import { tierName } from "./controller-utils";

export interface ActionTransition {
	next: GameState;
	messages: readonly string[];
	queue?: readonly Dice[];
	cardQueue?: readonly CardId[];
}

function player(state: GameState) {
	return state.players[state.currentPlayerIndex];
}

export function endTurnAction(state: GameState): ActionTransition {
	const previous = player(state);
	const next = endTurn(state);
	const messages = [`${previous.name} ends turn.`];
	const phase = next.phase;
	if (phase.status === "victory") {
		const winner = next.players.find((candidate) => candidate.id === phase.winnerId);
		messages.push(`${winner?.name ?? "Player"} wins the match.`);
	}
	return { next, messages };
}

export function resolveCardAction(
	state: GameState,
	keep: boolean,
	random: RandomSource,
): ActionTransition {
	if (state.phase.status !== "card") throw new Error("Card action is not available");
	const current = player(state);
	const cardId = state.phase.cardId;
	return {
		next: resolveCard(state, keep, random),
		messages: [keep ? `${current.name} kept ${cardId}.` : `${current.name} resolved ${cardId}.`],
	};
}

export function buildAction(state: GameState): ActionTransition {
	if (state.phase.status !== "upgrade") throw new Error("Upgrade action is not available");
	const current = player(state);
	const space = BOARD[state.phase.spaceIndex];
	const targetTier = state.phase.targetTier;
	const next = buildUpgrade(state);
	const messages =
		next.phase.status === "liquidation"
			? [`${current.name} needs ${upgradeCost(space.basePrice)} CR to build; liquidation opened.`]
			: [
					`${current.name} built ${tierName(targetTier)} on ${space.name} for ${upgradeCost(space.basePrice)} CR.`,
				];
	return { next, messages };
}

export function buyAction(state: GameState): ActionTransition {
	if (state.phase.status !== "purchase") throw new Error("Purchase action is not available");
	const current = player(state);
	const space = BOARD[state.phase.spaceIndex];
	return {
		next: buyProperty(state),
		messages: [`${current.name} bought ${space.name} for ${space.basePrice} CR.`],
	};
}

export function passAction(state: GameState): ActionTransition {
	if (state.phase.status !== "purchase") throw new Error("Purchase action is not available");
	const current = player(state);
	const space = BOARD[state.phase.spaceIndex];
	return {
		next: passPurchase(state),
		messages: [`${current.name} passed on ${space.name}.`],
	};
}

export function buyTakeoverAction(state: GameState): ActionTransition {
	if (state.phase.status !== "takeover") throw new Error("Takeover action is not available");
	const current = player(state);
	const space = BOARD[state.phase.spaceIndex];
	return {
		next: buyTakeover(state),
		messages: [`${current.name} took over ${space.name} for ${state.phase.price} CR.`],
	};
}

export function passTakeoverAction(state: GameState): ActionTransition {
	if (state.phase.status !== "takeover") throw new Error("Takeover action is not available");
	const current = player(state);
	const space = BOARD[state.phase.spaceIndex];
	return {
		next: passTakeover(state),
		messages: [`${current.name} passed on the takeover of ${space.name}.`],
	};
}
