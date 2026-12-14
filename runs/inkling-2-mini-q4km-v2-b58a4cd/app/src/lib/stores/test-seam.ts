/**
 * Space Monopoly — narrow, typed test seam.
 *
 * Installs a small typed controller on `window` ONLY when the URL carries the
 * `?test=1` query parameter (development builds of the app, used by Playwright
 * E2E tests). It never activates for normal players and performs no mutation
 * of any global besides the single namespaced object.
 *
 * The seam never monkey-patches globals like `Math.random`; dice
 * determinism is achieved through the engine's injected-RNG seam instead.
 */
import type { GameState } from "$lib/engine/types";

export interface SpaceMonopolyTestSeam {
	/** Settled game state (null until a match is launched). */
	getState(): GameState | null;
	/** True while the ship is mid-animation. */
	isAnimating(): boolean;
	/** Force the next roll to produce exactly these dice. */
	setDice(die1: number, die2: number): void;
	/** Reset one player's position (clears black-hole + pending decision state). */
	setPosition(playerIndex: number, position: number): void;
	setOwnership(spaceId: number, ownerId: number | null): void;
	/** Set one player's credit balance. */
	setCredits(playerIndex: number, credits: number): void;
	/** Set one player's kept cards (Escape Thrusters). */
	setKeepCards(playerIndex: number, cardIds: string[]): void;
	/** Force the next card draw to be a specific card id. */
	setCard(cardId: string): void;
	/** Roll dice + move the active player (animated). */
	roll(): Promise<void>;
	/** End the active player's turn. */
	endTurn(): Promise<void> | void;
	/** Buy the pending unowned space. */
	buy(): Promise<void> | void;
	/** Pass on the pending unowned space. */
	pass(): Promise<void> | void;
	/** Build an upgrade on the pending owned property. */
	build(kind: "outpost" | "starbase"): Promise<void> | void;
	/** Continue past the pending upgrade prompt without buying. */
	continueUpgrade(): Promise<void> | void;
	/** Sell an upgrade during the liquidation prompt. */
	sellUpgrade(spaceId: number, kind: "outpost" | "starbase"): Promise<void> | void;
	/** Mortgage a property during the liquidation prompt. */
	mortgage(spaceId: number): Promise<void> | void;
	/** Declare bankruptcy from the liquidation prompt. */
	declareBankruptcy(): Promise<void> | void;
	/** Dismiss the pending card dialog. */
	dismissCard(): Promise<void> | void;
	/** Buy the takeover prompt. */
	buyTakeover(): Promise<void> | void;
	/** Decline the takeover prompt. */
	passTakeover(): Promise<void> | void;
	/** Play a kept Escape Thrusters card — free Black Hole escape. */
	playThrusters(): Promise<void> | void;
}

export function isTestMode(): boolean {
	return (
		typeof window !== "undefined" && new URLSearchParams(window.location.search).get("test") === "1"
	);
}

declare global {
	interface Window {
		__SPACE_MONOPOLY__?: SpaceMonopolyTestSeam;
	}
}
