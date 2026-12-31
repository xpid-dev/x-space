import { BeatQueue, playTurn, prefersReducedMotion } from "../choreography/director";
import { createGame, endTurn, rollDiceAndMove } from "../engine/game";
import { mulberry32, parseSeedParam } from "../engine/rng";
import type { DiceRoll, GameState, TurnResult } from "../engine/types";

/**
 * Narrow, typed test seam — installed ONLY when the URL carries `?seed=`.
 * Never monkey-patches Math.random; the seed simply swaps the store RNG for
 * a deterministic mulberry32 stream, and `forceDice` queues exact die faces
 * for upcoming rolls. E2E asserts settled state through `getState`.
 */
export interface XSpaceTestSeam {
	getState(): GameState | null;
	forceDice(d1: number, d2: number): void;
}

declare global {
	interface Window {
		__xspace?: XSpaceTestSeam;
	}
}

/** Flight choreography visibility for the token overlay. */
export interface FlightState {
	playerId: string;
	space: number;
	hopMs: number;
	warping: boolean;
	/** Increments per hop so the token can retrigger its Z-lift animation. */
	seq: number;
}

class GameStore {
	state = $state<GameState | null>(null);
	busy = $state(false);
	lastResult = $state<TurnResult | null>(null);
	dice = $state<DiceRoll | null>(null);
	diceRolling = $state(false);
	flight = $state<FlightState | null>(null);
	/** Increments to retrigger the Black Hole capture flourish. */
	captureSeq = $state(0);
	/** Increments per completed roll — dice-tray retrigger key. */
	rollCount = $state(0);

	#queue: BeatQueue | null = null;
	#rng: () => number = Math.random;
	#forcedDice: Array<[number, number]> = [];
	#flightSeq = 0;

	constructor() {
		if (typeof window !== "undefined") {
			const seed = parseSeedParam(new URLSearchParams(window.location.search).get("seed"));
			if (seed !== null) this.#rng = mulberry32(seed);
			window.__xspace = {
				getState: () => this.state,
				forceDice: (d1, d2) => {
					this.#forcedDice.push([d1, d2]);
				},
			};
		}
	}

	get activePlayer() {
		if (!this.state) return null;
		return this.state.players[this.state.currentPlayerIndex] ?? null;
	}

	get canRoll(): boolean {
		return this.state !== null && !this.busy && this.state.phase === "awaiting-roll";
	}

	get canEndTurn(): boolean {
		return this.state !== null && !this.busy && this.state.phase === "awaiting-end";
	}

	/** Start a fresh match from the Setup screen. */
	start(playerCount: number): void {
		this.#cancelChoreography();
		this.state = createGame(playerCount);
		this.lastResult = null;
		this.dice = null;
		this.diceRolling = false;
		this.flight = null;
		this.#forcedDice = [];
	}

	/** Abort any running choreography and snap visuals to the settled state. */
	#cancelChoreography(): void {
		this.#queue?.cancel();
		this.#queue = null;
		this.busy = false;
		this.diceRolling = false;
		this.flight = null;
	}

	#nextRng(): () => number {
		const forced = this.#forcedDice.shift();
		if (!forced) return this.#rng;
		const [d1, d2] = forced;
		let consumed = 0;
		const faces = [d1, d2];
		return () => {
			const face = faces[Math.min(consumed, 1)] ?? 1;
			consumed += 1;
			return (face - 0.5) / 6;
		};
	}

	/** Roll for the active player, then play the staged choreography. */
	async roll(): Promise<void> {
		if (!this.state || !this.canRoll) return;
		const { state, result } = rollDiceAndMove(this.state, this.#nextRng());
		this.state = state;
		this.lastResult = result;
		this.dice = result.dice;
		this.rollCount += 1;

		this.#cancelChoreography();
		const queue = new BeatQueue();
		this.#queue = queue;
		this.busy = true;
		const scale = prefersReducedMotion() ? 0 : 1;

		await playTurn(
			result,
			queue,
			{
				onDiceRolling: (rolling) => {
					this.diceRolling = rolling;
				},
				onFlight: (space, hopMs, warping) => {
					if (space === null) {
						this.flight = null;
						return;
					}
					this.#flightSeq += 1;
					this.flight = {
						playerId: result.playerId,
						space,
						hopMs,
						warping,
						seq: this.#flightSeq,
					};
				},
				onCapture: () => {
					this.captureSeq += 1;
				},
			},
			scale,
		);
		if (queue.cancelled) return; // a newer run (or reset) took over
		this.#queue = null;
		this.busy = false;
		this.diceRolling = false;
		this.flight = null;
	}

	/** Advance to the next commander (blocked while choreography is running). */
	endTurn(): void {
		if (!this.state || !this.canEndTurn) return;
		this.state = endTurn(this.state);
	}

	/** Return to the Setup screen (New Game), cancelling everything. */
	reset(): void {
		this.#cancelChoreography();
		this.state = null;
		this.lastResult = null;
		this.dice = null;
		this.#forcedDice = [];
	}
}

export const game = new GameStore();
