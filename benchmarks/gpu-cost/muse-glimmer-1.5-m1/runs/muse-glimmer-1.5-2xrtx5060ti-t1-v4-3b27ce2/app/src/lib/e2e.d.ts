import type { GameState } from "./engine/types";

declare global {
	interface Window {
		__xspaceTest?: {
			setNextDice: (dice: readonly [number, number]) => void;
			getState: () => GameState | null;
		};
	}
}
