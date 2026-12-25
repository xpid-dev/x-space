import { activeActorId } from "$lib/engine/actor";
import { type AiAction, chooseAiAction } from "$lib/engine/ai";
import type { GamePhase, GameState } from "$lib/engine/types";
import { gameStore, type Screen } from "$lib/stores/game.svelte";
import { graphicsStore } from "$lib/stores/graphics.svelte";
import { type AiSpeed, aiTurnDelayMs, loadAiSpeed, normalizeAiSpeed, saveAiSpeed } from "./aiPrefs";
import type { StorageLike } from "./persistence";

export class AiPrefsStore {
	speed = $state<AiSpeed>("normal");
	#storage: StorageLike | null;

	constructor(options: { storage?: StorageLike | null; initial?: AiSpeed } = {}) {
		this.#storage =
			options.storage === undefined
				? typeof localStorage === "undefined"
					? null
					: localStorage
				: options.storage;
		this.speed = options.initial ?? loadAiSpeed(this.#storage);
	}

	setSpeed(speed: AiSpeed): void {
		const next = normalizeAiSpeed(speed);
		this.speed = next;
		saveAiSpeed(next, this.#storage);
	}

	toggle(): void {
		this.setSpeed(this.speed === "normal" ? "fast" : "normal");
	}
}

export const aiPrefs = new AiPrefsStore();

export interface AiTurnView {
	screen: Screen;
	state: GameState | null;
	sessionKey: number;
	speed: AiSpeed;
	reducedMotion: boolean;
}

export interface AiTurnDeps {
	getView: () => AiTurnView;
	execute: (action: AiAction) => void;
	schedule: (callback: () => void, delayMs: number) => unknown;
	cancel: (handle: unknown) => void;
	rng?: () => number;
}

function actionableState(view: AiTurnView): GameState | null {
	if (view.screen !== "board") return null;
	const state = view.state;
	if (!state || state.phase === "game-over") return null;
	const player = state.players[activeActorId(state)];
	if (player?.controller !== "ai") return null;
	return state;
}

/**
 * Single scheduling path for AI turns. `sync()` is idempotent: it invalidates
 * any prior generation/timer before scheduling the next step. Callers (the
 * board screen effect) must return `cancel` from their cleanup.
 */
export class AiTurnController {
	busy = $state(false);
	pending = $state(false);
	pendingPhase = $state<GamePhase | null>(null);
	#deps: AiTurnDeps;
	#timer: unknown = null;
	#generation = 0;

	constructor(deps: AiTurnDeps) {
		this.#deps = deps;
	}

	#clearTimer(): void {
		if (this.#timer !== null) {
			this.#deps.cancel(this.#timer);
			this.#timer = null;
		}
		this.pending = false;
	}

	sync(): void {
		this.#generation += 1;
		this.#clearTimer();
		const view = this.#deps.getView();
		const state = actionableState(view);
		if (!state) {
			this.busy = false;
			this.pendingPhase = null;
			return;
		}
		const generation = this.#generation;
		this.busy = true;
		this.pendingPhase = state.phase;
		this.pending = true;
		const baseDelay = aiTurnDelayMs(view.speed, view.reducedMotion);
		const fastPhase = state.phase === "auction" || state.phase === "trade-review";
		const delay = fastPhase ? Math.min(baseDelay, 220) : baseDelay;
		this.#timer = this.#deps.schedule(() => this.#step(generation), delay);
	}

	#step(generation: number): void {
		if (generation !== this.#generation) return;
		this.#timer = null;
		this.pending = false;
		const view = this.#deps.getView();
		const state = actionableState(view);
		if (!state) {
			this.busy = false;
			this.pendingPhase = null;
			return;
		}
		const action = chooseAiAction(state, this.#deps.rng);
		this.#deps.execute(action);
		const nextView = this.#deps.getView();
		const nextState = actionableState(nextView);
		if (!nextState || nextView.state === state) {
			this.busy = false;
			this.pendingPhase = null;
			return;
		}
		this.sync();
	}

	cancel(): void {
		this.#generation += 1;
		this.#clearTimer();
		this.busy = false;
		this.pendingPhase = null;
	}
}

function executeStoreAction(action: AiAction): void {
	switch (action.type) {
		case "roll":
			gameStore.roll();
			return;
		case "black-hole":
			gameStore.resolveChoice(action.action);
			return;
		case "buy":
			gameStore.buy(action.buy);
			return;
		case "upgrade":
			gameStore.upgrade(action.build);
			return;
		case "takeover":
			gameStore.resolveTakeover(action.accept);
			return;
		case "auction-bid":
			gameStore.bid(action.amount);
			return;
		case "auction-drop":
			gameStore.dropOut();
			return;
		case "trade":
			gameStore.respondTrade(action.accept);
			return;
		case "card":
			gameStore.resolveCard(action.choice);
			return;
		case "sell-upgrade":
			gameStore.sellUpgrade(action.index);
			return;
		case "mortgage":
			gameStore.mortgage(action.index);
			return;
		case "bankruptcy":
			gameStore.declareBankruptcy();
			return;
		case "end-turn":
			gameStore.endTurn();
			return;
		case "game-over":
			return;
	}
}

const defaultDeps: AiTurnDeps = {
	getView: () => ({
		screen: gameStore.screen,
		state: gameStore.state,
		sessionKey: gameStore.sessionKey,
		speed: aiPrefs.speed,
		reducedMotion: graphicsStore.reducedMotion,
	}),
	execute: (action) => gameStore.runAiAction(() => executeStoreAction(action)),
	schedule: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
	cancel: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
	rng: () => Math.random(),
};

export const aiTurn = new AiTurnController(defaultDeps);
