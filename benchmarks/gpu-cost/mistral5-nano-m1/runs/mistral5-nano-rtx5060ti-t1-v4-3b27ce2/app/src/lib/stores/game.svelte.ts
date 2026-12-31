import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, getSpace } from "$lib/engine/board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, PlayerCount, RollResult } from "$lib/engine/types";

export type Screen = "setup" | "board";
export type E2EScenario = "wrap" | "alpha" | "beta" | "black-hole" | "black-hole-release";

export interface E2EHook {
	queueDice: (rolls: readonly (readonly [number, number])[]) => void;
	loadScenario: (scenario: E2EScenario) => void;
}

declare global {
	interface Window {
		__SPACE_MONOPOLY_E2E__?: E2EHook;
	}
}

export interface DispatchEntry {
	id: number;
	text: string;
	tone: "ion" | "mint" | "amber" | "crimson" | "violet";
}

function e2eEnabled(): boolean {
	return (
		typeof window !== "undefined" && new URLSearchParams(window.location.search).get("e2e") === "1"
	);
}

function sectorLabel(index: number): string {
	return `${String(index).padStart(2, "0")} ${getSpace(index).name}`;
}

export class GameController {
	screen = $state<Screen>("setup");
	playerCount = $state<PlayerCount>(2);
	state = $state<GameState>(createGame(2));
	viewState = $state<GameState>(createGame(2));
	busy = $state(false);
	lastResult = $state<RollResult | null>(null);
	dispatch = $state<DispatchEntry[]>([]);

	private rngQueue: number[] = [];
	private dispatchId = 0;

	startMission(count: PlayerCount): void {
		this.playerCount = count;
		this.state = createGame(count);
		this.viewState = this.state;
		this.screen = "board";
		this.busy = false;
		this.lastResult = null;
		this.rngQueue = [];
		this.dispatch = [];
		this.addDispatch("Mission launched · fleet docked at Earth", "ion");
	}

	reset(): void {
		this.screen = "setup";
		this.state = createGame(this.playerCount);
		this.viewState = this.state;
		this.busy = false;
		this.lastResult = null;
		this.rngQueue = [];
		this.dispatch = [];
	}

	roll(): RollResult | null {
		if (this.busy || this.state.turn.phase !== "awaiting-roll") return null;
		const result = rollDiceAndMove(this.state, () => this.nextRandom());
		this.state = result.state;
		this.lastResult = result;
		this.busy = true;
		return result;
	}

	payEscape(): RollResult | null {
		if (this.busy || this.state.turn.phase !== "escape-choice") return null;
		const result = payBlackHoleEscape(this.state);
		this.state = result.state;
		this.lastResult = result;
		this.busy = true;
		return result;
	}

	endTurn(): void {
		if (this.busy || this.state.turn.phase === "awaiting-roll") return;
		this.state = endTurn(this.state);
		this.viewState = this.state;
		this.lastResult = null;
	}

	setViewPosition(playerId: number, position: number): void {
		if (position < 0 || position >= BOARD_SIZE) return;
		this.viewState = {
			...this.viewState,
			players: this.viewState.players.map((player) =>
				player.id === playerId ? { ...player, position } : player,
			),
		};
	}

	completeRoll(): void {
		this.settleRoll();
	}

	cancelRoll(): void {
		this.settleRoll();
	}

	private settleRoll(): void {
		if (!this.busy || !this.lastResult) return;
		const result = this.lastResult;
		this.viewState = this.state;
		this.busy = false;
		this.addDispatch(
			this.describe(result),
			result.escape?.method === "paid" ? "amber" : this.resultTone(result),
		);
	}

	queueDice(rolls: readonly (readonly [number, number])[]): void {
		if (!e2eEnabled() || this.screen !== "board") {
			throw new Error("The deterministic dice seam is only available after Setup with ?e2e=1.");
		}
		for (const [first, second] of rolls) {
			if (!this.validDie(first) || !this.validDie(second)) {
				throw new RangeError("E2E dice must be integers from 1 to 6.");
			}
			this.rngQueue.push((first - 1) / 6, (second - 1) / 6);
		}
	}

	loadScenario(scenario: E2EScenario): void {
		if (!e2eEnabled() || this.screen !== "board" || this.busy) {
			throw new Error("Named scenarios require a settled mission after Setup with ?e2e=1.");
		}
		const positions: Record<E2EScenario, number> = {
			wrap: 26,
			alpha: 5,
			beta: 19,
			"black-hole": 12,
			"black-hole-release": 14,
		};
		const trapped = scenario === "black-hole-release";
		this.state = {
			...this.state,
			players: this.state.players.map((player, index) =>
				index === this.state.currentPlayerIndex
					? { ...player, position: positions[scenario], inBlackHole: trapped, blackHoleTurns: 0 }
					: player,
			),
			turn: { phase: "awaiting-roll" },
		};
		this.viewState = this.state;
		this.lastResult = null;
		this.rngQueue = [];
	}

	private validDie(value: number): boolean {
		return Number.isInteger(value) && value >= 1 && value <= 6;
	}

	private nextRandom(): number {
		const queued = this.rngQueue.shift();
		return queued ?? Math.random();
	}

	private addDispatch(text: string, tone: DispatchEntry["tone"]): void {
		this.dispatchId += 1;
		this.dispatch = [{ id: this.dispatchId, text, tone }, ...this.dispatch].slice(0, 8);
	}

	private describe(result: RollResult): string {
		const player = result.state.players[result.state.currentPlayerIndex];
		const callsign = player?.callsign ?? "Fleet";
		if (result.escape?.method === "doubles")
			return `${callsign} · doubles burn the Event Horizon lock`;
		if (result.escape?.method === "paid")
			return `${callsign} · ${BLACK_HOLE_ESCAPE_COST} CR thruster burn · escape vector locked`;
		if (result.escape?.method === "auto")
			return `${callsign} · automatic ${BLACK_HOLE_ESCAPE_COST} CR thruster burn`;
		const warp = result.events.find((event) => event.type === "warp");
		if (warp?.type === "warp")
			return `${callsign} warped ${sectorLabel(warp.from)} → ${sectorLabel(warp.to)}`;
		if (result.events.some((event) => event.type === "black-hole")) {
			return `${callsign} · Event Horizon lock · roll doubles or burn ${BLACK_HOLE_ESCAPE_COST} CR`;
		}
		if (result.events.some((event) => event.type === "earth")) {
			return `Earth Flyby: +200 CR Mission Grant credited · ${callsign}`;
		}
		return `${callsign} rolled ${result.dice.total} · ${sectorLabel(result.to)}`;
	}

	private resultTone(result: RollResult): DispatchEntry["tone"] {
		if (result.events.some((event) => event.type === "black-hole")) return "crimson";
		if (result.events.some((event) => event.type === "warp")) return "violet";
		if (result.events.some((event) => event.type === "earth")) return "mint";
		return "ion";
	}
}

export const game = new GameController();
