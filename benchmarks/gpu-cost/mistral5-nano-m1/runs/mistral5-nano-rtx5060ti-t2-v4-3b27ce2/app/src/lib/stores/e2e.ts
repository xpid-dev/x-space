import type { DiceInput, GameState } from "$lib/engine/types";

/** Narrow, opt-in browser seam used only by the production E2E preview. */
export interface SpaceMonopolyE2EApi {
	getState: () => GameState;
	setState: (state: GameState) => void;
	queueDice: (dice: DiceInput) => void;
	settle: () => void;
}

declare global {
	interface Window {
		__spaceMonopolyE2E?: SpaceMonopolyE2EApi;
	}
}
