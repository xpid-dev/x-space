import { type AiAction, chooseAiAction } from "$lib/engine/ai";
import { actingPlayer } from "$lib/engine/state";
import type { RandomSource } from "$lib/engine/types";
import type { GameController } from "./game.svelte";
import type { AiSpeed } from "./settings";
import { TradingController } from "./trading-controller";

export interface AiClock {
	setTimeout(callback: () => void, delay: number): unknown;
	clearTimeout(handle: unknown): void;
}

export const systemAiClock: AiClock = {
	setTimeout: (callback, delay) => setTimeout(callback, delay),
	clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface AiControllerOptions {
	readonly clock?: AiClock;
	readonly rng?: RandomSource;
	readonly reducedMotion?: () => boolean;
	readonly speed?: () => AiSpeed;
}

export function dispatchAiAction(controller: GameController, action: AiAction): void {
	const trading = new TradingController(controller);
	switch (action.kind) {
		case "roll":
			controller.roll(action.dice);
			return;
		case "end-turn":
		case "decline-fuel":
			controller.endTurn();
			return;
		case "buy":
			controller.buy();
			return;
		case "pass":
			controller.pass();
			return;
		case "build":
			controller.build();
			return;
		case "skip-upgrade":
			controller.skipUpgrade();
			return;
		case "pay-fuel":
			controller.payFuel();
			return;
		case "use-thrusters":
			controller.useThrusters();
			return;
		case "resolve-card":
			controller.resolveCard(action.keep);
			return;
		case "buy-takeover":
			controller.buyTakeover();
			return;
		case "pass-takeover":
			controller.passTakeover();
			return;
		case "pay-debt":
			controller.payDebt();
			return;
		case "sell":
			controller.sell(action.spaceIndex);
			return;
		case "mortgage":
			controller.mortgage(action.spaceIndex);
			return;
		case "cancel-upgrade":
			controller.cancelUpgrade();
			return;
		case "bankrupt":
			controller.bankrupt();
			return;
		case "auction-bid":
			trading.bid(action.amount);
			return;
		case "auction-drop":
			trading.drop();
			return;
		case "accept-trade":
			trading.accept();
			return;
		case "decline-trade":
			trading.decline();
	}
}

export class AiController {
	private readonly controller: GameController;
	private readonly clock: AiClock;
	private readonly rng: RandomSource;
	private readonly reducedMotion: () => boolean;
	private readonly speed: () => AiSpeed;
	private timer: unknown = null;
	private generation = 0;
	private dispatching = false;
	private syncRequested = false;
	private disposed = false;
	private readonly commitListener: () => void;
	private readonly previousCommitListener: (() => void) | null;

	constructor(controller: GameController, options: AiControllerOptions = {}) {
		this.controller = controller;
		this.clock = options.clock ?? systemAiClock;
		this.rng = options.rng ?? Math.random;
		this.reducedMotion = options.reducedMotion ?? (() => false);
		this.speed = options.speed ?? (() => "normal");
		this.previousCommitListener = controller.onCommit;
		this.commitListener = () => {
			try {
				this.previousCommitListener?.();
			} finally {
				this.sync();
			}
		};
		controller.onCommit = this.commitListener;
		this.sync();
	}

	private cancelTimer(): void {
		this.generation += 1;
		if (this.timer !== null) {
			this.clock.clearTimeout(this.timer);
			this.timer = null;
		}
	}

	sync(): void {
		if (this.disposed) return;
		this.cancelTimer();
		if (this.dispatching) {
			this.syncRequested = true;
			return;
		}
		this.syncRequested = false;
		const state = this.controller.state;
		const actor = state ? actingPlayer(state) : null;
		if (!state || actor?.controller !== "ai" || state.phase.status === "victory") {
			this.controller.setAiLock(false);
			return;
		}
		this.controller.setAiLock(true);
		const generation = this.generation;
		const delay = this.reducedMotion() ? 0 : this.speed() === "fast" ? 250 : 750;
		this.timer = this.clock.setTimeout(() => {
			if (generation !== this.generation) return;
			this.timer = null;
			this.step(generation);
		}, delay);
	}

	private step(generation: number): void {
		if (this.disposed || generation !== this.generation) return;
		const state = this.controller.state;
		const actor = state ? actingPlayer(state) : null;
		if (!state || actor?.controller !== "ai" || state.phase.status === "victory") {
			this.controller.setAiLock(false);
			return;
		}
		if (this.controller.error !== null) {
			this.cancelTimer();
			this.controller.setAiLock(false);
			return;
		}
		if (state.phase.status === "awaiting-roll" && this.controller.diceExhausted) {
			this.controller.error = "No deterministic dice remaining for the AI turn.";
			this.controller.setAiLock(false);
			return;
		}
		try {
			const action = chooseAiAction(
				state,
				this.rng,
				undefined,
				this.controller.nextDice ?? undefined,
				actor.id,
			);
			if (!action) {
				this.controller.setAiLock(false);
				return;
			}
			const previous = this.controller.state;
			let dispatched = false;
			this.dispatching = true;
			try {
				dispatched = this.controller.runAiAction(() => dispatchAiAction(this.controller, action));
			} finally {
				this.dispatching = false;
				if (this.syncRequested) {
					this.syncRequested = false;
					if (!this.controller.error && !this.disposed) this.sync();
				}
			}
			if (!dispatched || this.controller.state === previous) {
				this.cancelTimer();
				if (!this.controller.error)
					this.controller.error = "The AI action could not advance the match.";
				this.controller.setAiLock(false);
			}
		} catch (error) {
			this.cancelTimer();
			this.controller.error = error instanceof Error ? error.message : String(error);
			this.controller.setAiLock(false);
		}
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.cancelTimer();
		this.controller.setAiLock(false);
		if (this.controller.onCommit === this.commitListener) {
			this.controller.onCommit = this.previousCommitListener;
		}
	}
}
