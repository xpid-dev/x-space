/**
 * Card draw & resolution (docs/4-milestone-twists.md §1) — pure logic.
 * The 28-card registry lives in card-data.ts; this module owns the decks:
 * Fisher–Yates shuffle with injectable rng, non-repeating cycling with
 * reshuffle-when-exhausted, immediate effect application, and the keepable
 * Escape Thrusters. Movement semantics per the RFC:
 *   - move     → teleport (no Earth grant, landing resolved once — no warp chain)
 *   - advance  → forward (Earth grant paid when crossing the start)
 *   - back     → retreat (never pays the grant)
 * Move landings resolve like dice landings: rent is charged unless a Hostile
 * Takeover offer defers it (the dialog flow takes over). No chained draws.
 */

import { BOARD } from "./board";
import { ANOMALY_DECK, CARDS, ESCAPE_THRUSTER_ID, TRANSMISSION_DECK } from "./card-data";
import { chargeRent } from "./debt";
import { outpostsOwned, takeoverOffer } from "./economy";
import { advanceWithPayout, resolveLanding } from "./movement";
import { withPlayer } from "./players";
import type {
	CardDeck,
	CardEffect,
	CardId,
	DeckState,
	DecksState,
	GameState,
	MoveEvent,
	PlayerState,
	TransitionResult,
} from "./types";
import { BOARD_SIZE } from "./types";

// The card domain re-exports its registry so consumers have one entry point.
export type { CardDef } from "./card-data";
export { ANOMALY_DECK, CARDS, ESCAPE_THRUSTER_ID, TRANSMISSION_DECK } from "./card-data";

/** Fisher–Yates with an injectable rng (tests pin exact orders; never Math.random inside). */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** Both decks shuffled and ready (draw[0] = top card). */
export function initialDecks(rng: () => number): DecksState {
	return {
		anomaly: { draw: shuffle(ANOMALY_DECK, rng), discard: [] },
		transmission: { draw: shuffle(TRANSMISSION_DECK, rng), discard: [] },
	};
}

/** Non-repeating guarantee: reshuffle the discard back in only when the draw pile runs dry. */
function reshuffleIfEmpty(piles: DeckState, rng: () => number): DeckState {
	if (piles.draw.length > 0) return piles;
	return { draw: shuffle(piles.discard, rng), discard: [] };
}

/**
 * E2E seam support (test-only in practice): force the next draw of `deck` to be
 * `cardId` by lifting it to the top of the draw pile. Held/missing cards are a
 * no-op; the draw proceeds normally. Pure — returns a new state.
 */
export function withForcedNextDraw(state: GameState, deck: CardDeck, cardId: CardId): GameState {
	const piles = state.decks[deck];
	if (piles.draw[0] === cardId) return state;
	const fromDraw = piles.draw.indexOf(cardId);
	if (fromDraw >= 0) {
		const draw = piles.draw.filter((_, i) => i !== fromDraw);
		draw.unshift(cardId);
		return { ...state, decks: { ...state.decks, [deck]: { ...piles, draw } } };
	}
	const fromDiscard = piles.discard.indexOf(cardId);
	if (fromDiscard >= 0) {
		const discard = piles.discard.filter((_, i) => i !== fromDiscard);
		return {
			...state,
			decks: { ...state.decks, [deck]: { draw: [cardId, ...piles.draw], discard } },
		};
	}
	return state;
}

function activePlayer(state: GameState): PlayerState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return player;
}

/** Rent-style bank payment: affordable pays in full, else full-amount debt (credits untouched). */
function payBank(
	state: GameState,
	player: PlayerState,
	amount: number,
	events: MoveEvent[],
): GameState {
	if (amount <= 0) return state;
	if (player.credits >= amount) {
		return {
			...state,
			players: withPlayer(state, player.id, { credits: player.credits - amount }),
		};
	}
	events.push({
		type: "debt-created",
		playerId: player.id,
		creditorId: null,
		amount,
		cause: "card",
	});
	return { ...state, pendingDebt: { playerId: player.id, creditorId: null, amount } };
}

/** Apply a move flavour: teleport / forward advance / retreat, then resolve the landing once. */
function applyMove(
	state: GameState,
	player: PlayerState,
	effect: Extract<CardEffect, { kind: "move" | "advance" | "back" }>,
	events: MoveEvent[],
): readonly PlayerState[] {
	if (effect.kind === "advance") {
		const moved = advanceWithPayout(state, player.id, player.pos, effect.steps, events);
		return withPlayer(state, player.id, resolveLanding(player.id, moved, events));
	}
	const to =
		effect.kind === "move"
			? ((effect.to % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE
			: (((player.pos - effect.steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	events.push({ type: "moved", playerId: player.id, from: player.pos, to });
	const landed = resolveLanding(player.id, { ...player, pos: to }, events);
	return withPlayer(state, player.id, landed);
}

/**
 * Draw the top card of `deck` and apply it immediately: reshuffle when the
 * draw pile is dry, move the card to the discard (keepable thrusters go to the
 * player's hand), apply the effect, resolve any move landing, and charge rent
 * unless Hostile Takeover defers it.
 */
export function drawAndApplyCard(
	state: GameState,
	deck: CardDeck,
	rng: () => number = Math.random,
): TransitionResult {
	const player = activePlayer(state);
	const piles = reshuffleIfEmpty(state.decks[deck], rng);
	const [cardId, ...restDraw] = piles.draw;
	if (cardId === undefined) throw new Error(`deck ${deck} is exhausted`);
	const def = CARDS[cardId];
	if (!def) throw new Error(`unknown card: ${cardId}`);

	const events: MoveEvent[] = [
		{ type: "card-drawn", playerId: player.id, deck, cardId },
		{ type: "card-effect", playerId: player.id, cardId, effect: def.effect },
	];
	const effect = def.effect;
	let draft: GameState = state;
	let moved = false;

	if (effect.kind === "move" || effect.kind === "advance" || effect.kind === "back") {
		draft = { ...draft, players: applyMove(draft, player, effect, events) };
		moved = true;
	} else if (effect.kind === "grant") {
		draft = {
			...draft,
			players: withPlayer(draft, player.id, { credits: player.credits + effect.amount }),
		};
	} else if (effect.kind === "pay") {
		draft = payBank(draft, player, effect.amount, events);
	} else if (effect.kind === "pay-per-outpost") {
		draft = payBank(draft, player, effect.per * outpostsOwned(draft, player.id), events);
	} else if (effect.kind === "escape-thruster") {
		draft = {
			...draft,
			players: withPlayer(draft, player.id, { heldCards: [...player.heldCards, cardId] }),
		};
	}

	// Thrusters leave the deck for the hand; everything else is discarded.
	const nextPiles: DeckState =
		effect.kind === "escape-thruster"
			? { draw: restDraw, discard: piles.discard }
			: { draw: restDraw, discard: [...piles.discard, cardId] };
	draft = { ...draft, decks: { ...draft.decks, [deck]: nextPiles } };

	// Move landings charge rent — unless a Hostile Takeover offer defers it.
	if (moved && !takeoverOffer(draft)) draft = chargeRent(draft, events);
	return { state: draft, events };
}

/**
 * Spend a held Escape Thruster to leave the Black Hole free, in place.
 * The turn ends like a fuel payment (no move); the card is consumed.
 */
export function useEscapeThrusters(state: GameState): TransitionResult {
	const player = activePlayer(state);
	if (!player.inBlackHole) throw new Error("player is not trapped");
	if (!player.heldCards.includes(ESCAPE_THRUSTER_ID)) {
		throw new Error("no escape thrusters held");
	}
	const events: MoveEvent[] = [{ type: "escaped", playerId: player.id, via: "thrusters" }];
	// Consumes exactly one charge (holding two thruster cards = two escapes).
	const charge = player.heldCards.indexOf(ESCAPE_THRUSTER_ID);
	const heldCards = [...player.heldCards.slice(0, charge), ...player.heldCards.slice(charge + 1)];
	const players = withPlayer(state, player.id, {
		inBlackHole: false,
		blackHoleTurns: 0,
		heldCards,
	});
	return { state: { ...state, players }, events };
}

/** All buyable spaces (Quick Start deals from planets + galaxies only). */
export const BUYABLE_INDICES: readonly number[] = BOARD.filter(
	(s) => s.kind === "property" || s.kind === "galaxy",
).map((s) => s.index);
