/**
 * Narrow, typed test seam for Playwright.
 *
 * Installed on `window.__xspace` only when the app loads with `?xspace-test`,
 * so production users never see it. E2E uses it for deterministic setup
 * (exact dice, ship placement, forced card draws, modifiers) — it never
 * monkey-patches Math.random.
 */

import { DEFAULT_SHIP_ICONS } from "$lib/engine/game";
import type { CardDeck, GameState, SpeedModifiers } from "$lib/engine/types";
import { fx } from "$lib/graphics/fx";
import { DEFAULT_ROSTER } from "$lib/ship-colors";
import { game } from "./game.svelte";

export interface XSpaceTestSeam {
	startGame(playerCount: 2 | 3 | 4, seed?: number, modifiers?: Partial<SpeedModifiers>): void;
	setNextDice(a: number, b: number): void;
	/** Force the next card draw from a deck to a specific card id. */
	setNextCard(deck: CardDeck, cardId: number): void;
	/** Set the round counter (stages a Turn-Limit finale). */
	setTurn(turn: number): void;
	placePlayer(playerIndex: number, space: number): void;
	setCredits(playerIndex: number, credits: number): void;
	setOwner(space: number, playerIndex: number | null): void;
	setBuildings(space: number, level: number): void;
	setMortgaged(space: number, mortgaged: boolean): void;
	/** How many canvas rAF loops are currently running (teardown assertions). */
	fxLoopCount(): number;
	snapshot(): GameState | null;
	reset(): void;
}

declare global {
	interface Window {
		__xspace?: XSpaceTestSeam;
	}
}

export function installTestSeam(): void {
	if (typeof window === "undefined") return;
	const params = new URLSearchParams(window.location.search);
	if (!params.has("xspace-test")) return;
	window.__xspace = {
		startGame: (playerCount, seed, modifiers) =>
			game.start({
				players: DEFAULT_ROSTER.slice(0, playerCount).map((member, id) => ({
					name: member.name,
					shipColor: member.color,
					shipIcon: DEFAULT_SHIP_ICONS[id]!,
				})),
				modifiers: {
					quickStart: modifiers?.quickStart === true,
					turnLimit: modifiers?.turnLimit === true,
					hostileTakeover: modifiers?.hostileTakeover === true,
				},
				...(seed === undefined ? {} : { seed }),
			}),
		setNextDice: (a, b) => game.setNextDice(a, b),
		setNextCard: (deck, cardId) => game.setNextCard(deck, cardId),
		setTurn: (turn) => game.setTurn(turn),
		placePlayer: (playerIndex, space) => game.placePlayer(playerIndex, space),
		setCredits: (playerIndex, credits) => game.setCredits(playerIndex, credits),
		setOwner: (space, playerIndex) => game.setOwner(space, playerIndex),
		setBuildings: (space, level) => game.setBuildings(space, level),
		setMortgaged: (space, mortgaged) => game.setMortgaged(space, mortgaged),
		fxLoopCount: () => fx.loops,
		snapshot: () => game.snapshot(),
		reset: () => game.reset(),
	};
}
