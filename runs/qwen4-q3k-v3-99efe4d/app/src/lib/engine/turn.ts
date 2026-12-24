import { applyRent, takeoverOffer } from "./actions";
import { getSpace } from "./board";
import { drawCard } from "./cards";
import { canBuildUpgrade } from "./economy";
import type { GameEvent, TransitionResult } from "./events";
import { rollDiceAndMove } from "./game";
import type { CardId, DiceRoll, GameState, LandingPrompt, Rng } from "./types";

/**
 * Pure turn resolution — the single source of truth for the landing
 * sequencing (takeover → rent → card draw → buy/upgrade prompt). The reactive
 * store (`src/lib/stores/game.svelte.ts`) and the headless balance simulation
 * (`simulation.test.ts`) both drive these helpers, so the simulation can never
 * drift from the game players actually play. Pure TypeScript: no Svelte, no
 * DOM, deterministic under the injected rng.
 */

/** Result of resolving a full roll: settled state, events, dice, and prompt. */
export interface RollResolution extends TransitionResult {
	/** The two die faces rolled this turn. */
	readonly dice: DiceRoll;
	/** Landing decision implied by the settled state, or null. */
	readonly prompt: LandingPrompt | null;
	/**
	 * Earth Mission Grant awarded by the MOVE alone (0, 200, or 400), measured
	 * right after `rollDiceAndMove` and before takeover/rent effects — so a
	 * grant is never netted down by rent charged on the same landing (REV-1,
	 * M4 round 1). Callers must not re-derive it from a credits diff.
	 */
	readonly grant: number;
}

/** Options for `resolveRoll`: the dice rng, the deck rng, and a forced card. */
export interface RollOptions {
	/** Dice source — one rng() per die face, per the engine's rng contract. */
	readonly dice: Rng;
	/** Deck source for reshuffles (defaults to Math.random). */
	readonly deal?: Rng;
	/** Test seam: force the next drawn card id (skipped when not drawable). */
	readonly forcedCard?: CardId;
}

/**
 * Rolls for the active player and resolves the landing exactly like the
 * store does: Hostile Takeover is evaluated before rent (accepting skips
 * rent; an unaffordable offer falls through), rent charges automatically,
 * and card spaces draw at prompt time — the dialog is the reveal, the effect
 * applies on Continue via `applyCardEffect`.
 */
export function resolveRoll(state: GameState, opts: RollOptions): RollResolution {
	const rolled = rollDiceAndMove(state, opts.dice);
	const dice = rolled.dice ?? [0, 0];
	// The grant belongs to the move, not the settled turn: measure it here,
	// before rent or a takeover can net it away (REV-1, M4 round 1 — diffing
	// credits after resolution recorded e.g. 200 − rent as the grant).
	const idx = state.currentPlayerIndex;
	const grant = (rolled.players[idx]?.credits ?? 0) - (state.players[idx]?.credits ?? 0);

	// Hostile Takeover is evaluated before rent: accepting skips rent
	// entirely; declining (or an unaffordable offer) falls through to it.
	const offer = takeoverOffer(rolled);
	if (offer !== null) {
		return { state: rolled, events: [], dice, grant, prompt: { kind: "takeover", ...offer } };
	}

	// Automatic rent when landing on an opponent's unmortgaged property.
	const rent = applyRent(rolled);
	let after = rent.state;
	const events: GameEvent[] = [...rent.events];

	// Card spaces draw at prompt time — the dialog is the reveal; the effect
	// applies on Continue (see the store's continueCard / applyCardEffect).
	if (after.debt === null) {
		const space = getSpace(after.players[after.currentPlayerIndex]?.position ?? 0);
		if (space.kind === "card") {
			const drawn = drawCard(after, space.deck, opts.deal ?? Math.random, opts.forcedCard);
			after = drawn.state;
			events.push(...drawn.events);
			if (drawn.cardId !== null) {
				return {
					state: after,
					events,
					dice,
					grant,
					prompt: { kind: "card", deck: space.deck, cardId: drawn.cardId },
				};
			}
		}
	}

	return { state: after, events, dice, grant, prompt: deriveLandingPrompt(after) };
}

/** Result of resolving a post-effect landing (no dice, no card draw). */
export interface LandingResolution extends TransitionResult {
	readonly prompt: LandingPrompt | null;
}

/**
 * Resolves a landing after a card effect: takeover offer, then rent, then
 * the buy/upgrade prompt — the same sequencing `continueCard` uses. No-op
 * (null prompt) while a debt or a finished match owns the turn.
 */
export function resolveLanding(state: GameState): LandingResolution {
	if (state.phase !== "playing" || state.debt !== null) {
		return { state, events: [], prompt: null };
	}
	const offer = takeoverOffer(state);
	if (offer !== null) {
		return { state, events: [], prompt: { kind: "takeover", ...offer } };
	}
	const rent = applyRent(state);
	return { state: rent.state, events: rent.events, prompt: deriveLandingPrompt(rent.state) };
}

/** The landing decision implied by the settled state, or null. */
export function deriveLandingPrompt(state: GameState): LandingPrompt | null {
	if (state.phase !== "playing" || state.debt !== null) return null;
	const player = state.players[state.currentPlayerIndex];
	if (!player) return null;
	const index = player.position;
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") return null;
	const record = state.ownership[index];
	if (!record) return { kind: "buy", spaceIndex: index };
	if (record.ownerId === player.id && canBuildUpgrade(state.ownership, index, player.id)) {
		return { kind: "upgrade", spaceIndex: index };
	}
	return null;
}
