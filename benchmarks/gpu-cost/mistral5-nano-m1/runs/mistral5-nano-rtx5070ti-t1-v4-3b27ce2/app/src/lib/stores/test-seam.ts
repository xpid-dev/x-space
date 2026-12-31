import type { GameState } from "$lib/engine/types";

export interface SpaceMonopolyTestHook {
	start: (playerCount: number) => void;
	loadState: (state: GameState) => void;
	queueDice: (values: readonly number[]) => void;
	getState: () => GameState;
	getDisplayedState: () => GameState;
	fastForward: () => void;
}

interface TestSeamActions {
	start: (playerCount: number) => void;
	loadState: (state: GameState) => void;
	queueDice: (values: readonly number[]) => void;
	getState: () => GameState;
	getDisplayedState: () => GameState;
	fastForward: () => void;
}

declare global {
	interface Window {
		__SPACE_MONOPOLY_TEST__?: SpaceMonopolyTestHook;
	}
}

/** Opt-in only: production players never receive a state or dice control surface. */
export function installTestSeam(actions: TestSeamActions): () => void {
	if (new URLSearchParams(window.location.search).get("test") !== "1") return () => {};
	const hook: SpaceMonopolyTestHook = {
		start: actions.start,
		loadState: actions.loadState,
		queueDice: actions.queueDice,
		getState: () => structuredClone(actions.getState()),
		getDisplayedState: () => structuredClone(actions.getDisplayedState()),
		fastForward: actions.fastForward,
	};
	window.__SPACE_MONOPOLY_TEST__ = hook;
	return () => {
		if (window.__SPACE_MONOPOLY_TEST__ === hook) {
			delete window.__SPACE_MONOPOLY_TEST__;
		}
	};
}
