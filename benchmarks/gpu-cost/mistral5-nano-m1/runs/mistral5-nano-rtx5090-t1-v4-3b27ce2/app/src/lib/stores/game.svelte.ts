import { getSpace } from "$lib/engine/board";
import { createGame } from "$lib/engine/game";
import type { DiceResult, GameState, PlayerCount, PlayerStatus } from "$lib/engine/types";

export interface E2EStage {
	playerIndex?: number;
	currentPlayerIndex?: number;
	position?: number;
	credits?: number;
	/** A number stages a trapped commander; null stages an active commander. */
	failedRolls?: number | null;
}

export interface E2EHook {
	stage(input: E2EStage): void;
	queueDice(...rolls: DiceResult[]): void;
}

declare global {
	interface Window {
		__spaceMonopolyE2E?: E2EHook;
	}
}

export const gameStore = $state<{
	current: GameState | null;
	screen: "setup" | "board";
}>({ current: null, screen: "setup" });

let queuedDice: DiceResult[] = [];

export function startGame(playerCount: PlayerCount, seed?: number): void {
	queuedDice = [];
	gameStore.current = createGame(playerCount, seed);
	gameStore.screen = "board";
}

export function resetGame(): void {
	queuedDice = [];
	gameStore.current = null;
	gameStore.screen = "setup";
}

export function updateGame(state: GameState): void {
	gameStore.current = state;
}

export function stageGame(input: E2EStage): void {
	const state = gameStore.current;
	if (!state) return;
	const playerIndex = input.playerIndex ?? state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player) throw new RangeError("Invalid fixture player");
	if (input.position !== undefined) getSpace(input.position);
	if (input.credits !== undefined && (!Number.isFinite(input.credits) || input.credits < 0)) {
		throw new RangeError("Fixture credits must be non-negative");
	}
	if (
		input.failedRolls !== undefined &&
		input.failedRolls !== null &&
		(!Number.isInteger(input.failedRolls) || input.failedRolls < 0 || input.failedRolls > 3)
	) {
		throw new RangeError("Fixture failure counter must be from 0 to 3");
	}
	const currentPlayerIndex = input.currentPlayerIndex ?? playerIndex;
	if (!state.players[currentPlayerIndex]) throw new RangeError("Invalid fixture turn");
	let status: PlayerStatus = player.status;
	if (input.failedRolls === null) status = { kind: "active" };
	if (input.failedRolls !== undefined && input.failedRolls !== null) {
		status = { kind: "black-hole", failedRolls: input.failedRolls };
	}
	const players = state.players.map((candidate, index) =>
		index === playerIndex
			? {
					...candidate,
					position: input.position ?? candidate.position,
					credits: input.credits ?? candidate.credits,
					status,
				}
			: candidate,
	);
	gameStore.current = {
		...state,
		players,
		currentPlayerIndex,
		turnPhase: { kind: "ready" },
		lastRoll: null,
		lastMove: null,
	};
}

export function queueDice(...rolls: DiceResult[]): void {
	queuedDice.push(...rolls.map((roll) => ({ ...roll })));
}

export function takeQueuedDice(): DiceResult | null {
	return queuedDice.shift() ?? null;
}
