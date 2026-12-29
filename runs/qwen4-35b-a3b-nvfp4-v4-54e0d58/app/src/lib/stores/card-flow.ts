import { drawAndApplyCard, withForcedNextDraw } from "$lib/engine/cards";
import type { GameState, MoveEvent, TransitionResult } from "$lib/engine/game";
import type { CardDeck, CardId } from "$lib/engine/types";

/**
 * Card-landing draw flow (extracted from game.svelte.ts to keep the store
 * lean): seed a deck with a forced test draw, apply the landing draw, and
 * lift the reveal payload out of the settled events. Pure view-layer helpers
 * — the engine's drawAndApplyCard stays the single source of draw truth.
 */

/** The card currently revealed in the draw dialog (snapshot for the exit animation). */
export interface CardReveal {
	readonly playerId: string;
	readonly deck: CardDeck;
	readonly cardId: CardId;
}

/** Apply the forced test draw (if any) and resolve the card space landing. */
export function drawLandedCard(
	state: GameState,
	deck: CardDeck,
	forced: CardId | undefined,
): TransitionResult {
	const seeded = forced ? withForcedNextDraw(state, deck, forced) : state;
	return drawAndApplyCard(seeded, deck);
}

/** The reveal payload for the drawn card, or null when no draw event settled. */
export function findCardReveal(result: TransitionResult): CardReveal | null {
	const drawn = result.events.find(
		(e): e is Extract<MoveEvent, { type: "card-drawn" }> => e.type === "card-drawn",
	);
	return drawn ? { playerId: drawn.playerId, deck: drawn.deck, cardId: drawn.cardId } : null;
}
