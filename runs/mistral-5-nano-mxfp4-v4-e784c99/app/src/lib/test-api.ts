import { CARD_CATALOG, isCardId } from "$lib/engine/cards";
import { isDiceRoll } from "$lib/engine/game";
import { validateGameState as validateState } from "$lib/engine/save-validation";
import type { DiceRoll, GameState } from "$lib/engine/types";

export interface SpaceMonopolyTestApi {
	queueDice(rolls: readonly DiceRoll[]): void;
	loadGame(state: unknown, rolls?: readonly DiceRoll[]): void;
}

declare global {
	interface Window {
		__spaceMonopolyE2E?: SpaceMonopolyTestApi;
	}
}

export function installTestApi(api: SpaceMonopolyTestApi): () => void {
	if (new URLSearchParams(window.location.search).get("e2e") !== "1") return () => undefined;
	window.__spaceMonopolyE2E = api;
	return () => {
		if (window.__spaceMonopolyE2E === api) delete window.__spaceMonopolyE2E;
	};
}

export function validateDiceFixture(rolls: readonly DiceRoll[]): void {
	if (!rolls.every((roll) => isDiceRoll(roll))) throw new Error("Invalid dice fixture");
}

/** Compatibility shim for deterministic E2E fixtures, not the save loader. */
export function validateGameState(value: unknown): GameState {
	return validateState(value, { legacy: true });
}

export const CARD_FIXTURE_IDS = CARD_CATALOG.filter((card) => isCardId(card.id)).map(
	(card) => card.id,
);
