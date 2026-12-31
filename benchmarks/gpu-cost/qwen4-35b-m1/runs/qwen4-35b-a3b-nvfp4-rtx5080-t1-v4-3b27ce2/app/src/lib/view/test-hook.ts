/**
 * Narrow typed E2E test seam (ENGINEERING §3): installed only when the page
 * is loaded with `?xspace-test`. Never monkey-patches Math.random — dice are
 * queued through the engine's injected RNG and state setup goes through the
 * view's own state bindings.
 */

import type { GamePhase } from "$lib/engine/types";

export interface XSpacePlayerSnapshot {
	readonly name: string;
	readonly position: number;
	readonly credits: number;
	readonly inBlackHole: boolean;
	readonly blackHoleTurns: number;
}

export interface XSpaceSnapshot {
	readonly players: readonly XSpacePlayerSnapshot[];
	readonly currentPlayerIndex: number;
	readonly phase: GamePhase;
	readonly round: number;
	readonly lastRoll: { readonly faces: readonly [number, number]; readonly total: number } | null;
}

export interface XSpaceTestHook {
	/** Queue deterministic die faces (consumed in order, 2 per roll). */
	seedDice(faces: readonly number[]): void;
	/** Deterministic state setup for tests (position 0–27). */
	placePlayer(playerIndex: number, space: number): void;
	/** Settled engine state, safe to serialize across page.evaluate. */
	snapshot(): XSpaceSnapshot;
}

declare global {
	interface Window {
		__xspace?: XSpaceTestHook;
	}
}

export function testHookEnabled(): boolean {
	return new URLSearchParams(window.location.search).has("xspace-test");
}

export interface TestHookBindings {
	seedDice(faces: readonly number[]): void;
	placePlayer(playerIndex: number, space: number): void;
	snapshot(): XSpaceSnapshot;
}

export function installTestHook(bindings: TestHookBindings): void {
	window.__xspace = { ...bindings };
}

export function removeTestHook(): void {
	delete window.__xspace;
}
