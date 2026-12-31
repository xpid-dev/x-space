/**
 * Reactive game store — the only Svelte-aware layer over the pure engine.
 * Wraps engine transitions with the view-layer choreography director and
 * keeps the Mission Dispatch Log in Orbitral Operations Dispatch voice.
 *
 * Test seam: `?seed=<int>` swaps the roll RNG for a deterministic
 * mulberry32 stream (never monkey-patched globals — docs/ENGINEERING.md §3).
 */
import { spaceAt } from "$lib/engine/board";
import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "$lib/engine/game";
import { mulberry32 } from "$lib/engine/rng";
import type { GameEvent, GameState, Player, Rng } from "$lib/engine/types";
import { choreography, playTurn, resetChoreography } from "./choreography.svelte";

export type Screen = "setup" | "board";

const MAX_LOG_LINES = 24;

interface StoreState {
	screen: Screen;
	game: GameState | null;
	log: string[];
}

const state = $state<StoreState>({ screen: "setup", game: null, log: [] });

let rollRng: Rng = Math.random;

function sectorLabel(index: number): string {
	return `Sector ${String(index).padStart(2, "0")}`;
}

function playerName(gameState: GameState, index: number): string {
	const player = gameState.players[index];
	return player ? player.name : "UNKNOWN HULL";
}

function formatEvent(gameState: GameState, event: GameEvent): string | null {
	switch (event.type) {
		case "rolled":
			return `${playerName(gameState, event.player)} rolled ${String(event.dice[0])} + ${String(event.dice[1])} = ${String(event.total)}`;
		case "moved":
			return `${playerName(gameState, event.player)} charted to ${sectorLabel(event.to)} · ${spaceAt(event.to).name}`;
		case "earth-grant":
			return `Earth flyby: +${String(event.amount)} CR mission grant credited`;
		case "wormhole-warp": {
			const portal = event.from === 7 ? "Alpha" : "Beta";
			return `${playerName(gameState, event.player)} warped via Wormhole ${portal} → ${sectorLabel(event.to)}`;
		}
		case "blackhole-capture":
			return `Event horizon lock — ${playerName(gameState, event.player)} caught in the Black Hole`;
		case "blackhole-escape":
			return event.method === "doubles"
				? `${playerName(gameState, event.player)} broke the event horizon on doubles`
				: `${playerName(gameState, event.player)} escaped under thruster burn`;
		case "fuel-paid":
			return `Thruster fuel burned: −${String(event.amount)} CR`;
		case "orbit-held":
			return `${playerName(gameState, event.player)} holds orbit within the event horizon`;
		case "turn-ended":
			return null;
	}
}

function appendLog(gameState: GameState): void {
	const lines = gameState.events
		.map((event) => formatEvent(gameState, event))
		.filter((line): line is string => line !== null);
	if (lines.length > 0) {
		state.log = [...state.log, ...lines].slice(-MAX_LOG_LINES);
	}
}

function commit(previous: GameState, next: GameState): void {
	state.game = next;
	appendLog(next);
	void playTurn(previous, next);
}

function activePlayer(gameState: GameState): Player {
	const player = gameState.players[gameState.currentPlayerIndex];
	if (!player) {
		throw new RangeError(`No active player at index ${gameState.currentPlayerIndex}`);
	}
	return player;
}

/** Read-only reactive views for components. */
export const gameStore = {
	get screen(): Screen {
		return state.screen;
	},
	get game(): GameState | null {
		return state.game;
	},
	get log(): readonly string[] {
		return state.log;
	},
	get animating(): boolean {
		return choreography.animating;
	},
};

/** Launch a match from the Setup screen; `?seed=` pins the dice RNG. */
export function beginMatch(playerCount: number): void {
	const match = /(?:^|[?&])seed=(\d+)/.exec(window.location.search);
	const seed = match?.[1] !== undefined ? Number.parseInt(match[1], 10) : Number.NaN;
	rollRng = Number.isInteger(seed) ? mulberry32(seed) : Math.random;
	resetChoreography();
	state.game = createGame(playerCount);
	state.log = [`MISSION START · ${String(playerCount)} HULLS STANDING BY AT EARTH`];
	state.screen = "board";
}

/** Return to the Setup screen, cancelling any queued choreography. */
export function newGame(): void {
	resetChoreography();
	state.game = null;
	state.log = [];
	state.screen = "setup";
}

export async function performRoll(): Promise<void> {
	const current = state.game;
	if (current?.phase !== "await-roll" || choreography.animating) return;
	const next = rollDiceAndMove(current, rollRng);
	commit(current, next);
}

export async function performFuelEscape(): Promise<void> {
	const current = state.game;
	if (current?.phase !== "blackhole-choice" || choreography.animating) return;
	const next = escapeBlackHole(current);
	commit(current, next);
}

export async function performEndTurn(): Promise<void> {
	const current = state.game;
	if (current?.phase !== "await-end" && current?.phase !== "blackhole-choice" && current !== null) {
		return;
	}
	if (current === null || choreography.animating) return;
	const next = endTurn(current);
	commit(current, next);
}

/** Dispatch-voice phase hint for the Command Deck. */
export function phaseHint(gameState: GameState): string {
	const name = playerName(gameState, gameState.currentPlayerIndex);
	switch (gameState.phase) {
		case "await-roll":
			return `AWAITING ROLL — ${name}`;
		case "await-end":
			return `${name} HOLDS ${sectorLabel(activePlayer(gameState).pos)} — END TURN WHEN READY`;
		case "blackhole-choice":
			return "EVENT HORIZON LOCK — ROLL DOUBLES OR BURN 50 CR FUEL";
	}
}
