import { addCardToDiscard, cardFeeAmount, getCard } from "./cards";
import { resolveLandingEconomy } from "./economy";
import { applyDirectMove } from "./movement";
import type { CardDeck, DeckState, GameEvent, GameState, Player } from "./types";

export type CardChoice = "acknowledge" | "keep" | "discard";

function replacePlayer(state: GameState, player: Player): readonly Player[] {
	return state.players.map((candidate) => (candidate.id === player.id ? player : candidate));
}

function discardCard(
	decks: Record<CardDeck, DeckState>,
	deck: CardDeck,
	cardId: string,
): Record<CardDeck, DeckState> {
	return { ...decks, [deck]: addCardToDiscard(decks[deck], cardId) };
}

/**
 * Resolves the card currently shown in the `card-draw` phase. The card has
 * already been removed from the draw pile; this applies its effect, discards it
 * (unless an Escape Thruster is kept), and resumes landing/settlement logic.
 */
export function resolveCard(
	state: GameState,
	choice: CardChoice = "acknowledge",
	rng: () => number = Math.random,
): GameState {
	if (state.phase !== "card-draw" || !state.pendingCard) {
		return state;
	}
	const pending = state.pendingCard;
	const player = state.players.find((candidate) => candidate.id === pending.playerId);
	if (!player) {
		return state;
	}
	const card = getCard(pending.cardId);
	const discardedDecks = discardCard(state.decks, pending.deck, pending.cardId);
	const base: GameState = {
		...state,
		pendingCard: null,
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		debt: null,
	};
	if (!card) {
		return {
			...base,
			decks: discardedDecks,
			phase: "awaiting-end-turn",
			lastEvent: null,
		};
	}
	const cardEvent: GameEvent = {
		type: "card",
		playerId: player.id,
		cardId: pending.cardId,
		deck: pending.deck,
	};
	const effect = card.effect;

	if (effect.kind === "thruster") {
		const keep = choice === "keep";
		const nextPlayer = keep
			? { ...player, heldThrusters: [...player.heldThrusters, pending.cardId] }
			: player;
		return {
			...base,
			players: replacePlayer(state, nextPlayer),
			decks: keep ? state.decks : discardedDecks,
			phase: "awaiting-end-turn",
			lastEvent: keep
				? {
						type: "card-kept",
						playerId: player.id,
						cardId: pending.cardId,
						deck: pending.deck,
					}
				: cardEvent,
		};
	}

	if (effect.kind === "credit") {
		const nextPlayer = { ...player, credits: player.credits + effect.amount };
		return {
			...base,
			players: replacePlayer(state, nextPlayer),
			decks: discardedDecks,
			phase: "awaiting-end-turn",
			lastEvent: { ...cardEvent, amount: effect.amount },
		};
	}

	if (effect.kind === "fee" || effect.kind === "per-level-fee") {
		const amount = cardFeeAmount(effect, state.ownership, player.id);
		if (amount <= 0) {
			return {
				...base,
				decks: discardedDecks,
				phase: "awaiting-end-turn",
				lastEvent: { ...cardEvent, amount: 0 },
			};
		}
		if (player.credits < amount) {
			return {
				...base,
				decks: discardedDecks,
				phase: "liquidation",
				debt: { amount, creditorId: null, reason: "card" },
				lastEvent: {
					type: "debt",
					playerId: player.id,
					amount,
					reason: "card",
					creditorId: null,
				},
			};
		}
		const nextPlayer = { ...player, credits: player.credits - amount };
		return {
			...base,
			players: replacePlayer(state, nextPlayer),
			decks: discardedDecks,
			phase: "awaiting-end-turn",
			lastEvent: { ...cardEvent, amount },
		};
	}

	if (effect.kind === "move-to") {
		const moved = applyDirectMove(player, effect.spaceIndex);
		const withMove: GameState = {
			...base,
			players: replacePlayer(state, moved.player),
			decks: discardedDecks,
			phase: "awaiting-end-turn",
			pendingRoll: null,
			lastMove: moved.move,
			lastEvent: { ...cardEvent, to: effect.spaceIndex },
		};
		const landed = resolveLandingEconomy(withMove, player.id, effect.spaceIndex, { rng });
		return landed.lastEvent === null ? { ...landed, lastEvent: withMove.lastEvent } : landed;
	}

	const moved = applyDirectMove(player, 14, true);
	return {
		...base,
		players: replacePlayer(state, moved.player),
		decks: discardedDecks,
		phase: "awaiting-end-turn",
		pendingRoll: null,
		lastMove: moved.move,
		lastEvent: { ...cardEvent, to: 14 },
	};
}
