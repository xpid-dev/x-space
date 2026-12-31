import type { EffectKind, FlightFrame, MotionPhase } from "$lib/choreography/types";
import {
	createGame,
	endTurn,
	payBlackHoleFuel,
	randomDie,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { Dice, GameState, RollResult } from "$lib/engine/types";

export interface AppStore {
	screen: "setup" | "board";
	/** Authoritative engine state settles synchronously. */
	state: GameState;
	/** Visual state can lag behind state only while the director is flying a ship. */
	displayedState: GameState;
	flight: FlightFrame | null;
	busy: boolean;
	motion: MotionPhase;
	dice: Dice | null;
	effect: EffectKind;
	effectIndex: number | null;
	effectTargetIndex: number | null;
	effectTargetActive: boolean;
	earthPulse: boolean;
	message: string;
	log: string[];
	diceQueue: number[];
}

const initialState = createGame(2);
export const app = $state<AppStore>({
	screen: "setup",
	state: initialState,
	displayedState: structuredClone(initialState),
	flight: null,
	busy: false,
	motion: "idle",
	dice: null,
	effect: "none",
	effectIndex: null,
	effectTargetIndex: null,
	effectTargetActive: false,
	earthPulse: false,
	message: "",
	log: ["Mission control online · 28 sectors ready"],
	diceQueue: [],
});

function installState(state: GameState, resetDice = false, preserveEffects = false): void {
	app.state = state;
	app.displayedState = structuredClone(state);
	app.flight = null;
	app.busy = false;
	app.motion = "idle";
	if (!preserveEffects) {
		app.effect = "none";
		app.effectIndex = null;
		app.effectTargetIndex = null;
		app.effectTargetActive = false;
		app.earthPulse = false;
	}
	app.message = "";
	app.diceQueue = [];
	if (resetDice) app.dice = null;
}

function settleVisualState(preserveEffects = false): void {
	app.displayedState = app.state;
	app.flight = null;
	app.busy = false;
	app.motion = "idle";
	if (!preserveEffects) {
		app.effect = "none";
		app.effectIndex = null;
		app.effectTargetIndex = null;
		app.effectTargetActive = false;
		app.earthPulse = false;
	}
}

export function startGame(playerCount: number): void {
	const state = createGame(playerCount);
	installState(state, true);
	app.screen = "board";
	app.log = ["Mission launched · awaiting first roll"];
}

export function returnToSetup(): void {
	installState(createGame(2), true);
	app.screen = "setup";
	app.log = ["Mission control online · 28 sectors ready"];
}

export function rollGame(): RollResult | null {
	if (app.busy) return null;
	const nextDie = () => app.diceQueue.shift() ?? randomDie();
	const result = rollDiceAndMove(app.state, nextDie);
	app.state = result.state;
	app.busy = true;
	app.motion = "dice";
	app.dice = [result.dice[0], result.dice[1]];
	app.message = "";
	return result;
}

export function settleRoll(preserveEffects = true): void {
	settleVisualState(preserveEffects);
}

export function cancelRoll(): void {
	settleVisualState(false);
}

export function endGameTurn(): void {
	if (app.busy) return;
	const next = endTurn(app.state);
	installState(next, false, true);
}

export function payFuel(): void {
	if (app.busy) return;
	const next = payBlackHoleFuel(app.state);
	installState(next, false, true);
}

export function loadState(state: GameState): void {
	installState(structuredClone(state), true);
	app.screen = "board";
}

export function queueDice(values: readonly number[]): void {
	if (app.busy) throw new Error("Dice cannot be queued during flight.");
	for (const value of values) {
		if (!Number.isInteger(value) || value < 1 || value > 6) {
			throw new Error("Test dice must be integers from 1 to 6.");
		}
	}
	app.diceQueue.push(...values);
}

export function setMessage(message: string): void {
	app.message = message;
}

export function pushLog(entry: string): void {
	app.log = [...app.log, entry].slice(-8);
}
