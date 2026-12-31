import { browser } from "$app/environment";
import type { FlightMotion, SpecialEffect } from "$lib/choreography";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	ChoreographyQueue,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	FLYBY_MS,
	HOP_MS,
	planFlight,
	WARP_MS,
	warpFlybyDelay,
} from "$lib/choreography";
import { createGame, endTurn, makeDice, payFuelAndEscape, rollDiceAndMove } from "$lib/engine/game";
import type {
	Dice,
	DiceInput,
	GameEvent,
	GameState,
	MovementResult,
	Player,
	PlayerCount,
} from "$lib/engine/types";

export type { FlightMotion, SpecialEffect };
export { ARRIVAL_MS, CAPTURE_MS, DICE_SETTLE_MS, DICE_TUMBLE_MS, FLYBY_MS, HOP_MS, WARP_MS };

export interface FlybyEffect {
	playerId: string;
	nonce: number;
}

type SpecialEvent = Extract<GameEvent, { type: "wormhole-warp" | "black-hole-capture" }>;

function resultPlayer(result: MovementResult): Player {
	const player = result.state.players[result.state.currentPlayerIndex];
	if (!player) throw new Error("Movement result has no active player");
	return player;
}

function isFace(value: number | undefined): value is 1 | 2 | 3 | 4 | 5 | 6 {
	return value !== undefined && Number.isInteger(value) && value >= 1 && value <= 6;
}

/** Query-param dice are a narrow deterministic browser test seam, never a global RNG patch. */
function readDiceSequence(): DiceInput[] {
	if (!browser) return [];
	const raw = new URLSearchParams(window.location.search).get("dice");
	if (!raw) return [];
	const sequence: DiceInput[] = [];
	for (const pair of raw.split(";")) {
		const [first, second] = pair.split(",").map(Number);
		if (isFace(first) && isFace(second)) sequence.push(makeDice(first, second));
	}
	return sequence;
}

function randomDie(): 1 | 2 | 3 | 4 | 5 | 6 {
	const value = Math.floor(Math.random() * 6) + 1;
	if (!isFace(value)) throw new Error("Random die face out of range");
	return value;
}

export class GameController {
	screen = $state<"setup" | "board">("setup");
	game = $state.raw<GameState | null>(null);
	visualPositions = $state<Record<string, number>>({});
	settled = $state(true);
	busy = $state(false);
	dice = $state<Dice | null>(null);
	tumbling = $state(false);
	flight = $state<FlightMotion | null>(null);
	special = $state<SpecialEffect | null>(null);
	flyby = $state<FlybyEffect | null>(null);
	error = $state<string | null>(null);

	private motion = new ChoreographyQueue();
	private diceSequence: DiceInput[] = [];
	private runId = 0;
	private effectNonce = 0;
	private flybyTimer: ReturnType<typeof setTimeout> | null = null;

	start(playerCount: PlayerCount): void {
		this.beginRun();
		this.game = createGame(playerCount);
		this.screen = "board";
		this.diceSequence = readDiceSequence();
		this.dice = null;
		this.tumbling = false;
		this.settled = true;
		this.busy = false;
		this.error = null;
		this.clearEffects();
		this.clearFlyby();
		this.resetVisualPositions();
	}

	reset(): void {
		this.beginRun();
		this.screen = "setup";
		this.game = null;
		this.visualPositions = {};
		this.dice = null;
		this.diceSequence = [];
		this.settled = true;
		this.busy = false;
		this.error = null;
		this.clearEffects();
		this.clearFlyby();
	}

	private beginRun(): number {
		this.motion.cancel();
		this.tumbling = false;
		this.runId += 1;
		return this.runId;
	}

	private isRun(run: number): boolean {
		return run === this.runId;
	}

	private clearEffects(): void {
		this.flight = null;
		this.special = null;
	}

	private clearFlyby(): void {
		if (this.flybyTimer !== null) clearTimeout(this.flybyTimer);
		this.flybyTimer = null;
		this.flyby = null;
	}

	private resetVisualPositions(): void {
		const positions: Record<string, number> = {};
		for (const player of this.game?.players ?? []) positions[player.id] = player.position;
		this.visualPositions = positions;
	}

	private setVisualPosition(playerId: string, position: number): void {
		this.visualPositions = { ...this.visualPositions, [playerId]: position };
	}

	private reducedMotion(): boolean {
		return browser && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	private nextDice(): DiceInput {
		const injected = this.diceSequence.shift();
		if (injected) return injected;
		return { first: randomDie(), second: randomDie() };
	}

	private showFlyby(playerId: string): void {
		this.clearFlyby();
		const nonce = ++this.effectNonce;
		this.flyby = { playerId, nonce };
		// Flyby lifetime belongs to the effect, not to the end of the turn.
		this.flybyTimer = setTimeout(() => {
			if (this.flyby?.nonce === nonce) this.flyby = null;
			this.flybyTimer = null;
		}, FLYBY_MS);
	}

	private async playMovement(
		result: MovementResult,
		run: number,
		animate: boolean,
		startPosition: number,
	): Promise<void> {
		if (!this.isRun(run)) return;
		const player = resultPlayer(result);
		const specialEvent = result.events.find(
			(event): event is SpecialEvent =>
				event.type === "wormhole-warp" || event.type === "black-hole-capture",
		);
		const flight = planFlight({
			playerId: player.id,
			nonce: ++this.effectNonce,
			startPosition,
			finalPosition: player.position,
			path: result.path,
			special: specialEvent
				? specialEvent.type === "wormhole-warp"
					? { type: "warp", from: specialEvent.from, to: specialEvent.to }
					: { type: "capture", position: specialEvent.position }
				: null,
		});
		if (!animate) {
			this.setVisualPosition(player.id, player.position);
			this.clearEffects();
			this.settled = true;
			this.busy = false;
			return;
		}

		this.flight = flight;
		this.special = flight.specialStart === 0 ? flight.special : null;
		for (let index = 0; index < result.path.length; index += 1) {
			if (!this.isRun(run)) return;
			const position = result.path[index];
			if (position === undefined) return;
			if (flight.special && index === flight.specialStart) this.special = flight.special;
			this.setVisualPosition(player.id, position);
			if (position === 0) this.showFlyby(player.id);
			if (!(await this.motion.delay(HOP_MS)) || !this.isRun(run)) return;
		}

		if (flight.special) {
			const remaining = Math.max(0, flight.special.duration - flight.special.approachMs);
			const flybyDelay = warpFlybyDelay(result.warpPath, flight.special);
			if (flybyDelay !== null) {
				if (flybyDelay > 0 && !(await this.motion.delay(flybyDelay))) return;
				if (!this.isRun(run)) return;
				this.showFlyby(player.id);
				if (remaining > flybyDelay && !(await this.motion.delay(remaining - flybyDelay))) return;
			} else if (remaining > 0 && !(await this.motion.delay(remaining))) {
				return;
			}
		} else if (!(await this.motion.delay(ARRIVAL_MS))) {
			return;
		}

		if (!this.isRun(run)) return;
		this.setVisualPosition(player.id, player.position);
		this.clearEffects();
		this.settled = true;
		this.busy = false;
	}

	async roll(): Promise<void> {
		const state = this.game;
		if (!state || this.busy || state.phase !== "awaitingRoll") return;
		const startPosition = state.players[state.currentPlayerIndex]?.position;
		if (startPosition === undefined) return;
		let result: MovementResult;
		try {
			result = rollDiceAndMove(state, this.nextDice());
		} catch {
			this.error = "Dice telemetry rejected · use a valid 2d6 roll";
			return;
		}
		const run = this.beginRun();
		this.game = result.state;
		this.dice = result.dice;
		this.tumbling = true;
		this.settled = false;
		this.busy = true;
		this.error = null;
		this.clearEffects();
		if (this.reducedMotion()) {
			this.tumbling = false;
			await this.playMovement(result, run, false, startPosition);
			return;
		}
		if (!(await this.motion.delay(DICE_TUMBLE_MS)) || !this.isRun(run)) return;
		this.tumbling = false;
		if (!(await this.motion.delay(DICE_SETTLE_MS)) || !this.isRun(run)) return;
		await this.playMovement(result, run, true, startPosition);
	}

	async payFuel(): Promise<void> {
		const state = this.game;
		if (!state || this.busy || state.phase !== "awaitingEscape") return;
		const startPosition = state.players[state.currentPlayerIndex]?.position;
		if (startPosition === undefined) return;
		let result: MovementResult;
		try {
			result = payFuelAndEscape(state);
		} catch {
			this.error = "Thruster fuel payment unavailable";
			return;
		}
		const run = this.beginRun();
		this.game = result.state;
		this.settled = false;
		this.busy = true;
		this.error = null;
		this.clearEffects();
		await this.playMovement(result, run, !this.reducedMotion(), startPosition);
	}

	endTurn(): void {
		const state = this.game;
		if (!state || this.busy || state.phase === "awaitingRoll") return;
		this.beginRun();
		this.game = endTurn(state);
		this.settled = true;
		this.busy = false;
		this.error = null;
		this.clearEffects();
	}
}

export const gameController = new GameController();
