import { BOARD } from "./board";
import { type CardDefinition, drawFromDeck, getCardDefinition } from "./cards";
import { appendLog, playerById, withPlayer } from "./helpers";
import { moveBackward, moveForward, moveToPosition, sendToBlackHole } from "./moves";
import type { DeckId, GameState, PlayerId } from "./types";

/** Total Outposts a player owns; a Starbase keeps outposts: 3, so it counts as 3. */
export function totalOutposts(state: GameState, ownerId: PlayerId): number {
	let total = 0;
	for (const space of BOARD) {
		if (space.kind !== "property") continue;
		const ownership = state.ownership[space.index];
		if (ownership?.ownerId === ownerId) total += ownership.outposts;
	}
	return total;
}

/**
 * Apply a drawn card's effect atomically. Card payments floor at 0 and never
 * bankrupt. Returns the state with the card discarded (or kept, for `keep`
 * cards) but no pending action — the caller sets the `card` pending action.
 */
export function applyCardEffect(
	state: GameState,
	playerId: PlayerId,
	card: CardDefinition,
): GameState {
	const player = playerById(state, playerId);
	let next = state;
	const effect = card.effect;

	switch (effect.kind) {
		case "collect":
			next = withPlayer(state, { ...player, credits: player.credits + effect.amount });
			break;
		case "pay":
			next = withPlayer(state, { ...player, credits: Math.max(0, player.credits - effect.amount) });
			break;
		case "pay-per-outpost": {
			const due = effect.perOutpost * totalOutposts(state, playerId);
			next = withPlayer(state, { ...player, credits: Math.max(0, player.credits - due) });
			break;
		}
		case "collect-from-each": {
			let collected = 0;
			for (const other of state.players) {
				if (other.id === playerId || other.bankrupt) continue;
				const paid = Math.min(effect.amount, other.credits);
				if (paid <= 0) continue;
				collected += paid;
				next = withPlayer(next, { ...other, credits: other.credits - paid });
			}
			next = withPlayer(next, {
				...playerById(next, playerId),
				credits: playerById(next, playerId).credits + collected,
			});
			break;
		}
		case "move-to":
			next = withPlayer(state, moveToPosition(player, effect.index));
			break;
		case "move-forward":
			next = withPlayer(state, moveForward(player, effect.steps));
			break;
		case "move-back":
			next = withPlayer(state, moveBackward(player, effect.steps));
			break;
		case "send-black-hole":
			next = withPlayer(state, sendToBlackHole(player));
			break;
		case "keep":
			next = {
				...state,
				heldCards: {
					...state.heldCards,
					[playerId]: [...(state.heldCards[playerId] ?? []), card.id],
				},
			};
			break;
	}

	if (effect.kind === "keep") {
		// Kept cards stay out of the discard pile; draw+discard+held is conserved.
		return appendLog(next, playerId, "card", `${player.name} drew ${card.name} and kept it`);
	}
	return appendLog(
		next,
		playerId,
		"card",
		`${player.name} drew ${card.name} — ${card.description}`,
	);
}

/** Draw, apply, and gate the turn behind a `card` pending action. */
export function drawCardForPlayer(
	state: GameState,
	playerId: PlayerId,
	deck: DeckId,
	rng: () => number,
): GameState {
	const { decks, cardId } = drawFromDeck(state.decks, deck, rng);
	const card = getCardDefinition(cardId);
	let next = applyCardEffect({ ...state, decks }, playerId, card);
	if (card.effect.kind !== "keep") {
		// Non-kept cards go straight to the discard pile.
		next = {
			...next,
			decks: {
				...next.decks,
				[deck]: {
					...next.decks[deck],
					discardPile: [...(next.decks[deck]?.discardPile ?? []), cardId],
				},
			},
		};
	}
	next = appendLog(
		next,
		playerId,
		"card",
		`${playerById(next, playerId).name} drew ${card.name} from ${deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"}`,
	);
	return { ...next, pendingAction: { type: "card", playerId, deck, cardId } };
}
