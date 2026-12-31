/**
 * Narrow E2E test seam (ENGINEERING §3): a small, namespaced window hook that
 * gives Playwright deterministic dice and match setup without monkey-patching
 * globals. Inert in normal play; ships in the production bundle by design
 * because E2E runs against `vite preview`. Typed via `src/app.d.ts`.
 */
import type { GameState, PlayerCount } from "$lib/engine/types";
import { gameStore } from "./game.svelte";

export interface XSpaceSeam {
	readonly version: 1;
	/** Start a match directly (bypasses the setup UI). */
	start(playerCount: PlayerCount): void;
	/** Test-only: reposition a commander without landing rules. */
	place(playerId: number, pos: number): void;
	/** Force the dice for the next roll (consumed once). */
	forceDice(dice: [number, number]): void;
	roll(): void;
	endTurn(): void;
	payFuel(): void;
	newGame(): void;
	/** Snapshot of the settled engine state (diagnostics). */
	getState(): GameState | null;
}

export function registerTestSeam(): void {
	if (typeof window === "undefined") return;
	const seam: XSpaceSeam = {
		version: 1,
		start: (playerCount) => gameStore.start(playerCount),
		place: (playerId, pos) => gameStore.place(playerId, pos),
		forceDice: (dice) => {
			gameStore.forcedDice = [dice[0], dice[1]];
		},
		roll: () => gameStore.roll(),
		endTurn: () => gameStore.endTurn(),
		payFuel: () => gameStore.payFuel(),
		newGame: () => gameStore.newGame(),
		getState: () => gameStore.game,
	};
	window.__xspace = seam;
}
