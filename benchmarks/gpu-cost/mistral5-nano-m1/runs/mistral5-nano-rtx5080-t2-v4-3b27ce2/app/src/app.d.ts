import type { GameState } from "$lib/engine/types";
import type { TestScenario } from "$lib/stores/game.svelte";

declare global {
	interface Window {
		/** Query-gated automation seam. It never starts or skips the Setup screen. */
		__spaceMonopolyTest?: {
			setScenario(scenario: TestScenario): void;
			queueDice(...dice: number[]): void;
			getState(): GameState | null;
		};
	}
}
