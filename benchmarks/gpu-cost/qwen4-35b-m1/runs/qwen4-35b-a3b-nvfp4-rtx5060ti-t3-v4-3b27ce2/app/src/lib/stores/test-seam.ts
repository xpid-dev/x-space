/**
 * Narrow typed E2E test seam (sanctioned by docs/DESIGN-BRIEF.md §5).
 *
 * Installed only when the page loads with `?xspace-test=1`. Exposes queued
 * dice faces, a scenario position setter, and state readers so Playwright
 * specs are deterministic — never monkey-patching Math.random.
 */

import type { GameState, PlayerState } from "$lib/engine/types";

export interface XSpaceTestSeam {
	/** Queue deterministic dice faces for upcoming rolls (FIFO, validated 1–6). */
	queueDiceFaces(faces: readonly (readonly [number, number])[]): void;
	/** Relocate a player between rolls (idle only). */
	setPlayerPosition(playerId: string, space: number): void;
	getGameState(): GameState | null;
	getPlayer(playerId: string): PlayerState | null;
	isBusy(): boolean;
	/** Resolves once any in-flight choreography has settled. */
	waitSettled(): Promise<void>;
}

declare global {
	interface Window {
		__xspaceTest?: XSpaceTestSeam;
	}
}

export interface TestSeamHost {
	queueDiceFaces(faces: readonly (readonly [number, number])[]): void;
	setPlayerPosition(playerId: string, space: number): void;
	readonly game: GameState | null;
	readonly isBusy: boolean;
	whenSettled(): Promise<void>;
}

export function installTestSeam(host: TestSeamHost): void {
	if (typeof window === "undefined") return;
	if (!new URLSearchParams(window.location.search).has("xspace-test")) return;
	window.__xspaceTest = {
		queueDiceFaces: (faces) => {
			host.queueDiceFaces(faces);
		},
		setPlayerPosition: (playerId, space) => {
			host.setPlayerPosition(playerId, space);
		},
		getGameState: () => host.game,
		getPlayer: (playerId) => host.game?.players.find((player) => player.id === playerId) ?? null,
		isBusy: () => host.isBusy,
		waitSettled: () => host.whenSettled(),
	};
}
