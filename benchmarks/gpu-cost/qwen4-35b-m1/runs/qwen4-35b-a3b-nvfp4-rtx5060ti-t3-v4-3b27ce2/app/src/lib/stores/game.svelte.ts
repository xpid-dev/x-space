/**
 * Reactive Svelte 5 store wrapping the pure engine (docs/ENGINEERING.md §1).
 *
 * Engine state settles synchronously; this store gates the turn flow
 * (ROLL → choreography → END TURN), feeds dice through the injectable RNG
 * (test seam queue first, then Math.random), and translates GameEvents into
 * Orbitral Operations Dispatch log copy.
 */

import { BOARD_SIZE, FUEL_COST, STARTING_CREDITS } from "$lib/engine/board";
import {
	createGame,
	endTurn as engineEndTurn,
	payFuelCredits as enginePayFuel,
	rollDiceAndMove as engineRollDiceAndMove,
} from "$lib/engine/game";
import type { DiceRng, DieFace, GameEvent, GameState, PlayerState } from "$lib/engine/types";
import { choreographer } from "$lib/motion/choreography.svelte";

export type Phase = "setup" | "board";

export type DispatchTone = "system" | "grant" | "warp" | "hazard" | "info";

export interface DispatchEntry {
	readonly id: number;
	readonly text: string;
	readonly tone: DispatchTone;
	readonly player: string | null;
}

const DISPATCH_LIMIT = 48;

function dieFace(): DieFace {
	return (Math.floor(Math.random() * 6) + 1) as DieFace;
}

function isValidDieFace(value: number): value is DieFace {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

function defaultDiceRng(): DiceRng {
	return () => [dieFace(), dieFace()];
}

class GameStore {
	phase = $state<Phase>("setup");
	game = $state<GameState | null>(null);
	busy = $state(false);
	rolledThisTurn = $state(false);
	dispatch = $state<DispatchEntry[]>([]);

	private queuedFaces: (readonly [DieFace, DieFace])[] = [];
	private dispatchId = 0;
	private settledWaiters: (() => void)[] = [];

	get activePlayer(): PlayerState | null {
		const state = this.game;
		if (!state) return null;
		return state.players[state.currentPlayerIndex] ?? null;
	}

	get isBusy(): boolean {
		return this.busy;
	}

	get canRoll(): boolean {
		return this.phase === "board" && !this.busy && !this.rolledThisTurn && this.game !== null;
	}

	get canEndTurn(): boolean {
		return this.phase === "board" && !this.busy && this.rolledThisTurn;
	}

	get canBurnFuel(): boolean {
		const player = this.activePlayer;
		return Boolean(
			this.phase === "board" &&
				!this.busy &&
				!this.rolledThisTurn &&
				player?.inBlackHole &&
				player.credits >= FUEL_COST,
		);
	}

	start(playerCount: 2 | 3 | 4): void {
		choreographer.cancel();
		this.game = createGame(playerCount);
		choreographer.syncFromState(this.game);
		this.phase = "board";
		this.busy = false;
		this.rolledThisTurn = false;
		this.dispatch = [];
		this.queuedFaces = [];
		this.pushDispatch(
			"system",
			null,
			`Mission start — ${String(playerCount)} fleets docked at Earth. ${STARTING_CREDITS.toLocaleString("en-US")} CR reserves authorized.`,
		);
	}

	reset(): void {
		choreographer.cancel();
		this.game = null;
		this.phase = "setup";
		this.busy = false;
		this.rolledThisTurn = false;
		this.dispatch = [];
		this.queuedFaces = [];
		this.flushSettled();
	}

	async roll(): Promise<void> {
		const state = this.game;
		if (!state || this.phase !== "board" || this.busy || this.rolledThisTurn) return;
		const outcome = engineRollDiceAndMove(state, this.diceRng());
		this.pushEvents(outcome.events);
		this.game = outcome.state;
		this.rolledThisTurn = true;
		this.busy = true;
		try {
			await choreographer.playTurn(outcome.state, outcome.events);
		} finally {
			this.busy = false;
			this.flushSettled();
		}
	}

	endTurn(): void {
		const state = this.game;
		if (!state || this.busy || !this.rolledThisTurn) return;
		const outcome = engineEndTurn(state);
		this.pushEvents(outcome.events);
		this.game = outcome.state;
		this.rolledThisTurn = false;
	}

	burnFuel(): void {
		const state = this.game;
		if (!state || this.busy || this.rolledThisTurn) return;
		const player = this.activePlayer;
		if (!player?.inBlackHole || player.credits < FUEL_COST) return;
		const outcome = enginePayFuel(state);
		this.pushEvents(outcome.events);
		this.game = outcome.state;
		choreographer.releasePlayer(player.id);
	}

	// ---- Test-seam surface (only reachable via ?xspace-test=1) ----

	queueDiceFaces(faces: readonly (readonly [number, number])[]): void {
		const validated: (readonly [DieFace, DieFace])[] = [];
		for (const [first, second] of faces) {
			if (!isValidDieFace(first) || !isValidDieFace(second)) {
				throw new Error("Queued dice faces must be integers 1–6");
			}
			validated.push([first, second]);
		}
		this.queuedFaces.push(...validated);
	}

	/** Scenario setup: relocate a player between rolls (idle only). */
	setPlayerPosition(playerId: string, space: number): void {
		const state = this.game;
		if (!state || this.phase !== "board" || this.busy) return;
		if (!Number.isInteger(space) || space < 0 || space >= BOARD_SIZE) return;
		this.game = {
			...state,
			players: state.players.map((player) =>
				player.id === playerId
					? { ...player, position: space, inBlackHole: false, blackHoleTurns: 0 }
					: player,
			),
		};
		choreographer.syncVisuals(this.game);
	}

	whenSettled(): Promise<void> {
		if (!this.busy) return Promise.resolve();
		return new Promise((resolve) => {
			this.settledWaiters.push(resolve);
		});
	}

	private diceRng(): DiceRng {
		const queued = this.queuedFaces.shift();
		if (queued) return () => queued;
		return defaultDiceRng();
	}

	private pushEvents(events: readonly GameEvent[]): void {
		for (const event of events) {
			switch (event.type) {
				case "dice": {
					const [first, second] = event.faces;
					this.pushDispatch(
						"info",
						event.player,
						`${this.callsign(event.player)} rolls ${String(first)} + ${String(second)} = ${String(event.total).padStart(2, "0")}`,
					);
					break;
				}
				case "earthGrant":
					this.pushDispatch(
						"grant",
						event.player,
						`Earth Flyby: +${String(event.amount)} CR Mission Grant credited`,
					);
					break;
				case "warp":
					this.pushDispatch(
						"warp",
						event.player,
						`${this.callsign(event.player)} warped via ${event.corner === "wormhole-alpha" ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${String(event.to).padStart(2, "0")}`,
					);
					break;
				case "blackHoleCapture":
					this.pushDispatch(
						"hazard",
						event.player,
						`Event Horizon lock — ${this.callsign(event.player)} trapped in the Black Hole`,
					);
					break;
				case "blackHoleEscape":
					if (event.via === "doubles") {
						this.pushDispatch(
							"info",
							event.player,
							`Doubles! ${this.callsign(event.player)} escapes the Event Horizon`,
						);
					} else if (event.via === "fuel") {
						this.pushDispatch(
							"info",
							event.player,
							`Thruster fuel burned (−${String(event.paid)} CR) — ${this.callsign(event.player)} released`,
						);
					} else {
						this.pushDispatch(
							"grant",
							event.player,
							`Emergency fuel burn (−${String(event.paid)} CR) — ${this.callsign(event.player)} released`,
						);
					}
					break;
				case "turnEnded":
					this.pushDispatch(
						"system",
						event.nextPlayer,
						`${this.callsign(event.nextPlayer)} assumes command — Turn ${String(event.turn).padStart(2, "0")}`,
					);
					break;
				case "move":
					// The flight choreography shows the path; the dice line covers the roll.
					break;
			}
		}
	}

	private pushDispatch(tone: DispatchTone, player: string | null, text: string): void {
		this.dispatchId += 1;
		this.dispatch = [...this.dispatch, { id: this.dispatchId, tone, player, text }].slice(
			-DISPATCH_LIMIT,
		);
	}

	private callsign(playerId: string): string {
		return this.game?.players.find((player) => player.id === playerId)?.callsign ?? playerId;
	}

	private flushSettled(): void {
		const waiters = this.settledWaiters;
		this.settledWaiters = [];
		for (const resolve of waiters) {
			resolve();
		}
	}
}

export const gameStore = new GameStore();
