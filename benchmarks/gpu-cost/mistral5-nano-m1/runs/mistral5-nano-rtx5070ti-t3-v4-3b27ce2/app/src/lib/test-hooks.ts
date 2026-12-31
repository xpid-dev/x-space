import { BLACK_HOLE_INDEX } from "$lib/engine/board";
import { createGame, isValidDice } from "$lib/engine/game";
import type { Dice, GameState } from "$lib/engine/types";

export const E2E_SCENARIOS = [
	"wrap",
	"wormhole-alpha",
	"wormhole-beta",
	"black-hole",
	"black-hole-choice",
	"rotation",
] as const;

export type E2EScenario = (typeof E2E_SCENARIOS)[number];

export interface E2EHook {
	getState: () => GameState | null;
	setScenario: (scenario: E2EScenario) => void;
	setNextDice: (dice: Dice) => void;
}

declare global {
	interface Window {
		__SPACE_MONOPOLY_E2E__?: E2EHook;
	}
}

let queuedDice: Dice | null = null;

export function isE2EScenario(value: unknown): value is E2EScenario {
	return typeof value === "string" && E2E_SCENARIOS.some((scenario) => scenario === value);
}

export function createE2EScenario(scenario: E2EScenario): GameState {
	if (!isE2EScenario(scenario)) throw new RangeError("Unknown E2E scenario.");
	const base = createGame(2);
	let position = 0;
	let trapped = false;
	let turns = 0;
	switch (scenario) {
		case "wrap":
			position = 26;
			break;
		case "wormhole-alpha":
			position = 5;
			break;
		case "wormhole-beta":
			position = 19;
			break;
		case "black-hole":
			position = 12;
			break;
		case "black-hole-choice":
			position = BLACK_HOLE_INDEX;
			trapped = true;
			turns = 1;
			break;
		case "rotation":
			break;
	}
	const players = base.players.map((player, index) =>
		index === 0 ? { ...player, position, inBlackHole: trapped, blackHoleTurns: turns } : player,
	);
	return { ...base, players };
}

export function queueDice(dice: Dice): void {
	if (!isValidDice(dice)) throw new RangeError("E2E dice must contain two integers from 1 to 6.");
	queuedDice = [dice[0], dice[1]];
}

export function takeQueuedDice(): Dice | null {
	const dice = queuedDice;
	queuedDice = null;
	return dice;
}

export function clearQueuedDice(): void {
	queuedDice = null;
}

export function installE2EHook(hook: E2EHook): () => void {
	window.__SPACE_MONOPOLY_E2E__ = hook;
	return () => {
		if (window.__SPACE_MONOPOLY_E2E__ === hook) delete window.__SPACE_MONOPOLY_E2E__;
	};
}
