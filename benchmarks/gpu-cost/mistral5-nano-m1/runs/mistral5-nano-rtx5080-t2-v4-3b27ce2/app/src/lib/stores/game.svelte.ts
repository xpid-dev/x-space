import { getSpace } from "$lib/engine/board";
import { createGame, endTurn, getActivePlayer, payFuel, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, PlayerCount, RollResult } from "$lib/engine/types";

export interface TestScenario {
	position: number;
	credits?: number;
	inBlackHole?: boolean;
	blackHoleTurns?: number;
}

/** Reactive owner of canonical game state. RNG is injected at this view boundary. */
export class GameStore {
	state = $state<GameState | null>(null);
	#queuedDice: number[] = [];

	start(playerCount: PlayerCount): void {
		this.#queuedDice = [];
		this.state = createGame(playerCount);
	}

	reset(): void {
		this.#queuedDice = [];
		this.state = null;
	}

	roll(): RollResult | null {
		const state = this.state;
		if (!state) return null;
		const result = rollDiceAndMove(state, () => this.#nextRandom());
		this.state = result.state;
		return result;
	}

	payFuel(): RollResult | null {
		const state = this.state;
		if (!state) return null;
		const result = payFuel(state);
		this.state = result.state;
		return result;
	}

	endTurn(): GameState | null {
		const state = this.state;
		if (!state) return null;
		this.state = endTurn(state);
		return this.state;
	}

	queueDice(...dice: number[]): void {
		if (dice.some((die) => !Number.isInteger(die) || die < 1 || die > 6)) {
			throw new RangeError("Test dice must be integers from 1 to 6");
		}
		this.#queuedDice = [...dice];
	}

	setTestScenario(scenario: TestScenario): void {
		const state = this.state;
		if (!state) throw new Error("Launch a mission before configuring a test scenario");
		getSpace(scenario.position);
		const player = getActivePlayer(state);
		const players = state.players.map((candidate) => {
			if (candidate.id !== player.id) return candidate;
			return {
				...candidate,
				position: scenario.position,
				credits: scenario.credits ?? candidate.credits,
				inBlackHole: scenario.inBlackHole ?? false,
				blackHoleTurns: scenario.blackHoleTurns ?? 0,
			};
		});
		this.#queuedDice = [];
		this.state = { ...state, players, phase: "awaitingRoll", pendingDice: null };
	}

	#nextRandom(): number {
		const die = this.#queuedDice.shift();
		if (die !== undefined) return (die - 1) / 6;
		return Math.random();
	}
}

export const game = new GameStore();
