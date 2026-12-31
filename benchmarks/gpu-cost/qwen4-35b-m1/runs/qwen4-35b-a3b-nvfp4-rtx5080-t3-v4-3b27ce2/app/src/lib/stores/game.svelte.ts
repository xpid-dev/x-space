/**
 * Game store (view layer): Svelte 5 runes state over the pure engine.
 * Owns screen flow (Setup → Board), turn actions, the mission dispatch log,
 * and the deterministic dice seam for E2E. All animation is delegated to the
 * choreography director, which plays beats over already-settled state.
 */

import { fleetSlot } from "../components/board/fleet";
import { pad2 } from "../components/board/geometry";
import { AUTO_PAY_TURN, FUEL_COST, spaceAt } from "../engine/board";
import {
	createGame,
	endTurn as engineEndTurn,
	payFuelEscape,
	rollDiceAndMove,
} from "../engine/game";
import type { GameEvent, GameState, Rng } from "../engine/types";
import {
	choreography,
	playEvents,
	playRoll,
	reset as resetChoreography,
	settled,
} from "./choreography.svelte";

export type Screen = "setup" | "board";
export type LogTone = "ion" | "mint" | "amber" | "crimson" | "violet";

export interface LogEntry {
	id: number;
	turn: number;
	text: string;
	tone: LogTone;
}

interface GameStateShape {
	screen: Screen;
	game: GameState | null;
	playerCount: 2 | 3 | 4;
	/** True once the active player has rolled; gates END TURN. */
	awaitingEnd: boolean;
	log: LogEntry[];
}

export const gameStore = $state<GameStateShape>({
	screen: "setup",
	game: null,
	playerCount: 2,
	awaitingEnd: false,
	log: [],
});

let diceQueue: Array<readonly [number, number]> = [];
let pendingDice: number[] = [];
let logSeq = 0;

function pushLog(turn: number, text: string, tone: LogTone): void {
	logSeq += 1;
	gameStore.log = [...gameStore.log.slice(-29), { id: logSeq, turn, text, tone }];
}

/** RNG adapter: consumes queued E2E dice first, else Math.random. */
const rng: Rng = () => {
	if (pendingDice.length === 0 && diceQueue.length > 0) {
		const pair = diceQueue.shift();
		if (pair) pendingDice = [pair[0], pair[1]];
	}
	const next = pendingDice.shift();
	if (next !== undefined) return (next - 0.5) / 6;
	return Math.random();
};

function activePlayer(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("gameStore: no active player");
	return player;
}

function describe(events: readonly GameEvent[], state: GameState): void {
	for (const event of events) {
		switch (event.type) {
			case "moved": {
				const slot = fleetSlot(event.playerId);
				pushLog(
					state.turn,
					`${slot.callsign} flies to Sector ${pad2(event.to)} — ${spaceAt(event.to).name}.`,
					"ion",
				);
				break;
			}
			case "earth-grant": {
				const slot = fleetSlot(event.playerId);
				const via =
					event.via === "warp-pass"
						? "warp leg crossed Earth"
						: event.via === "land"
							? "Earth flyby"
							: "Earth pass";
				pushLog(
					state.turn,
					`${via}: +${event.amount} CR Mission Grant → ${slot.callsign}.`,
					"mint",
				);
				break;
			}
			case "warp": {
				const slot = fleetSlot(event.playerId);
				pushLog(
					state.turn,
					`${slot.callsign} warped via ${spaceAt(event.from).name} → Sector ${pad2(event.to)}.`,
					"violet",
				);
				break;
			}
			case "blackhole-capture": {
				const slot = fleetSlot(event.playerId);
				pushLog(
					state.turn,
					`Event Horizon lock — ${slot.callsign} trapped at Sector 14.`,
					"crimson",
				);
				break;
			}
			case "blackhole-held": {
				const slot = fleetSlot(event.playerId);
				pushLog(
					state.turn,
					`${slot.callsign} strains against the Event Horizon (attempt ${event.turns}/${AUTO_PAY_TURN}) — roll doubles or burn ${FUEL_COST} CR fuel.`,
					"amber",
				);
				break;
			}
			case "blackhole-freed": {
				const slot = fleetSlot(event.playerId);
				const text =
					event.method === "doubles"
						? `Doubles lock — ${slot.callsign} breaks the Event Horizon!`
						: event.method === "fuel"
							? `Thruster fuel burned — ${slot.callsign} escapes with ${FUEL_COST} CR.`
							: `Auto-reserve fuel burned — ${slot.callsign} escapes the Event Horizon.`;
				pushLog(state.turn, text, "mint");
				break;
			}
		}
	}
}

export function startGame(playerCount: 2 | 3 | 4): void {
	gameStore.game = createGame(playerCount);
	gameStore.playerCount = playerCount;
	gameStore.screen = "board";
	gameStore.awaitingEnd = false;
	gameStore.log = [];
	logSeq = 0;
	resetChoreography(playerCount);
	const names = Array.from({ length: playerCount }, (_, id) => fleetSlot(id).callsign).join(" · ");
	pushLog(1, `Mission start — ${playerCount} ships docked at Earth: ${names}.`, "ion");
}

export function roll(): void {
	const game = gameStore.game;
	if (!game || choreography.busy || gameStore.awaitingEnd) return;
	const outcome = rollDiceAndMove(game, rng);
	gameStore.game = outcome.state;
	describe(outcome.events, outcome.state);
	gameStore.awaitingEnd = true;
	playRoll(outcome.dice, outcome.events);
}

export function payFuel(): void {
	const game = gameStore.game;
	if (!game || choreography.busy || gameStore.awaitingEnd) return;
	const outcome = payFuelEscape(game);
	if (outcome.events.length === 0) return;
	gameStore.game = outcome.state;
	describe(outcome.events, outcome.state);
	playEvents(outcome.events);
}

export function endTurn(): void {
	const game = gameStore.game;
	if (!game || choreography.busy || !gameStore.awaitingEnd) return;
	gameStore.game = engineEndTurn(game);
	gameStore.awaitingEnd = false;
	const next = activePlayer(gameStore.game);
	pushLog(
		gameStore.game.turn,
		`Turn handoff — ${fleetSlot(next.id).callsign}, you have the con at Sector ${pad2(next.pos)}.`,
		"ion",
	);
}

export function reset(): void {
	resetChoreography(gameStore.playerCount);
	diceQueue = [];
	pendingDice = [];
	gameStore.screen = "setup";
	gameStore.game = null;
	gameStore.awaitingEnd = false;
	gameStore.log = [];
}

export function setDiceQueue(rolls: readonly (readonly [number, number])[]): void {
	diceQueue = [...rolls];
	pendingDice = [];
}

export function snapshot(): GameState {
	const game = gameStore.game;
	if (!game) throw new Error("snapshot: no active game");
	return structuredClone(game);
}

export function settledNow(): Promise<void> {
	return settled();
}
