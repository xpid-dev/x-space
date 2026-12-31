import type { E2EPrepare, GameController, GameSnapshot } from "$lib/stores/game.svelte";

declare global {
	interface Window {
		__XSPACE_E2E__?: {
			prepare(scenario: E2EPrepare): void;
			snapshot(): GameSnapshot;
		};
	}
}

export function installE2E(controller: GameController): () => void {
	if (new URLSearchParams(window.location.search).get("e2e") !== "1") return () => {};
	controller.enableE2E();
	window.__XSPACE_E2E__ = {
		prepare: (scenario) => controller.prepareE2E(scenario),
		snapshot: () => controller.snapshot(),
	};
	return () => {
		delete window.__XSPACE_E2E__;
		controller.disableE2E();
	};
}
