import type { GameState } from "./engine/types";

declare global {
	interface Window {
		__XSPACE__?: {
			setNextRoll(d1: number, d2: number): void;
			getState(): GameState | null;
			getDisplayPositions(): Record<number, number>;
		};
	}
}
