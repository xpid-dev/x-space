import { BLACK_HOLE_MAX_TURNS, FUEL_COST, getSpace } from "$lib/engine/board";
import {
	endTurn as advanceTurn,
	createGame,
	isDiceRoll,
	payFuelToEscape,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { DiceRoll, GameState, MoveResult, Player, PlayerCount } from "$lib/engine/types";

export type Screen = "setup" | "board";

export interface SpaceMonopolyTestApi {
	queueDice(...rolls: DiceRoll[]): void;
}

declare global {
	interface Window {
		__spaceMonopolyTest?: SpaceMonopolyTestApi;
	}
}

/** Rune-backed application state; engine transitions remain synchronous and immutable. */
export class GameController {
	screen = $state<Screen>("setup");
	game = $state.raw<GameState | null>(null);
	/** The last settled snapshot rendered by the board and HUD. */
	viewGame = $state.raw<GameState | null>(null);
	playerCount = $state<PlayerCount>(2);
	actionLocked = $state(false);
	dispatch = $state<string[]>([]);
	private diceQueue: DiceRoll[] = [];
	private pendingDispatch: string[] = [];
	private testMode = false;

	get activePlayer(): Player | null {
		const game = this.game;
		return game ? (game.players[game.currentPlayerIndex] ?? null) : null;
	}

	launch(count: PlayerCount): void {
		this.playerCount = count;
		this.game = createGame(count);
		this.viewGame = this.game;
		this.screen = "board";
		this.actionLocked = false;
		this.dispatch = ["Mission launched · all fleets docked at Earth"];
		this.pendingDispatch = [];
		this.diceQueue = [];
	}

	roll(injectedDice?: DiceRoll): MoveResult | null {
		const game = this.game;
		if (!game || this.actionLocked || game.phase !== "awaiting-roll") return null;
		const queued = this.diceQueue.shift();
		const selected = injectedDice ?? queued;
		const result = rollDiceAndMove(
			game,
			selected,
			selected === undefined ? Math.random : undefined,
		);
		this.game = result.state;
		this.actionLocked = true;
		this.recordMove(result);
		return result;
	}

	payFuel(): MoveResult | null {
		const game = this.game;
		if (!game || this.actionLocked || game.phase !== "black-hole-choice") return null;
		const result = payFuelToEscape(game);
		this.game = result.state;
		this.actionLocked = true;
		this.recordMove(result);
		return result;
	}

	finishAction(): void {
		if (!this.game) return;
		this.viewGame = this.game;
		this.dispatch = [...this.dispatch, ...this.pendingDispatch].slice(-8);
		this.pendingDispatch = [];
		this.actionLocked = false;
	}

	endTurn(): void {
		const game = this.game;
		if (!game || this.actionLocked || game.phase === "awaiting-roll") return;
		this.game = advanceTurn(game);
		this.viewGame = this.game;
	}

	reset(): void {
		this.screen = "setup";
		this.game = null;
		this.viewGame = null;
		this.actionLocked = false;
		this.dispatch = [];
		this.pendingDispatch = [];
		this.diceQueue = [];
	}

	enableTestSeam(): void {
		this.testMode = true;
		window.__spaceMonopolyTest = {
			queueDice: (...rolls: DiceRoll[]) => this.queueDice(...rolls),
		};
	}

	disableTestSeam(): void {
		this.testMode = false;
		this.diceQueue = [];
		delete window.__spaceMonopolyTest;
	}

	private queueDice(...rolls: DiceRoll[]): void {
		if (!this.testMode) throw new Error("Test seam is not enabled");
		if (!rolls.every(isDiceRoll)) throw new Error("Test dice must be valid 1–6 values");
		this.diceQueue.push(...rolls);
	}

	private recordMove(result: MoveResult): void {
		const game = this.game;
		if (!game) return;
		const messages = result.events.map((event) => {
			const name = game.players[event.playerId]?.name ?? "COMMANDER";
			switch (event.type) {
				case "earth":
					return `${name} · Earth Flyby +${event.amount} CR Mission Grant`;
				case "warp":
					return `${name} warped via Sector ${String(event.from).padStart(2, "0")} → ${String(event.to).padStart(2, "0")}`;
				case "capture":
					return `${name} · Event Horizon lock — roll doubles or burn ${FUEL_COST} CR fuel`;
				case "escape":
					return `${name} escaped the Event Horizon · ${event.method === "doubles" ? "doubles confirmed" : "thruster fuel burned"}`;
				case "hold":
					return `${name} remains in the Event Horizon · trapped turn ${event.turns}/${BLACK_HOLE_MAX_TURNS}`;
				default:
					return `${name} · mission telemetry updated`;
			}
		});
		if (messages.length === 0) {
			const player = game.players[game.currentPlayerIndex];
			if (player) messages.push(`${player.name} docked at ${getSpace(result.finalPosition).name}`);
		}
		this.pendingDispatch = messages;
	}
}
