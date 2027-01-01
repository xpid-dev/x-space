import type { GameState } from "./engine/types";

declare global {
	interface Window {
		__xspace?: {
			/** Queue deterministic dice for the next ROLL DICE click (FIFO, single-use). */
			queueDice: (dice: [number, number]) => void;
			/** Resolves with the engine state only once choreography is idle (display == engine). */
			getSettledState: () => Promise<GameState | null>;
		};
	}
}
