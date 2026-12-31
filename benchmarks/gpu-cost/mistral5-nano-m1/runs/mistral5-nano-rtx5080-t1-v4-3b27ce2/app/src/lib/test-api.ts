import type { BlackHoleState, DicePair, GameState } from "./engine/types";

export interface TestScenario {
	playerId?: number;
	position?: number;
	credits?: number;
	blackHole?: BlackHoleState;
}

/** Opt-in browser seam used only by the production-build Playwright suite. */
export interface SpaceMonopolyTestApi {
	queueDice(dice: DicePair): void;
	setScenario(scenario: TestScenario): void;
	getState(): GameState | null;
	isAnimating(): boolean;
}
