import { resetAudioSession } from "$lib/audio/sfx";
import { emitTransitionSfx } from "$lib/audio/transitionSfx";
import type { CardChoice } from "$lib/engine/cardResolution";
import { createGame } from "$lib/engine/game";
import type { DiceRoll, GameState, Player, TradeOffer } from "$lib/engine/types";
import { type ActionBridge, createActionBridge } from "./actionGuard";
import {
	storeBuy,
	storeDeclareBankruptcy,
	storeEndTurn,
	storeMortgage,
	storeResolveCard,
	storeResolveChoice,
	storeResolveTakeover,
	storeRoll,
	storeSellUpgrade,
	storeUpgrade,
} from "./gameActions";
import { GameLogWriter } from "./gameLog";
import { storeBid, storeDropOut, storeProposeTrade, storeRespondTrade } from "./gameTrading";
import type { LogEntry, LogTone } from "./log";
import { clearSave, createSavePayload, loadSave, type SavePayload, writeSave } from "./persistence";
import { configFromState, type ResumeSummary, restoreSession, summarizeSaved } from "./restore";
import type { LastGameConfig, StartGameOptions, TurnAnnouncement } from "./storeTypes";

export type { LogEntry, LogTone } from "./log";
export type { LastGameConfig, StartGameOptions, TurnAnnouncement } from "./storeTypes";

export type Screen = "setup" | "board";

class GameStore {
	screen = $state<Screen>("setup");
	state = $state.raw<GameState | null>(null);
	diceQueue = $state.raw<DiceRoll[]>([]);
	/** Increments whenever a transition emits a new MoveResult. */
	moveId = $state(0);
	/** Increments when the board must remount against a fresh snapshot. */
	sessionKey = $state(0);
	log = $state<LogEntry[]>([]);
	helpOpen = $state(false);
	turnAnnouncement = $state<TurnAnnouncement | null>(null);
	lastConfig: LastGameConfig | null = null;
	resumePrompt = $state(false);
	inspectedSpace = $state<number | null>(null);
	#logger = new GameLogWriter();
	#announcementId = 0;
	#pendingSave: SavePayload | null = null;
	#hydrated = false;
	#aiControlled = false;

	get winner(): Player | null {
		const state = this.state;
		if (!state || state.winnerId === null) return null;
		return state.players.find((player) => player.id === state.winnerId) ?? null;
	}

	get resumeSummary(): ResumeSummary | null {
		return summarizeSaved(this.#pendingSave);
	}

	openHelp(): void {
		this.helpOpen = true;
	}

	hydrate(): void {
		if (this.#hydrated) return;
		this.#hydrated = true;
		const saved = loadSave();
		if (!saved) return;
		if (saved.state.phase === "game-over") {
			clearSave();
			return;
		}
		this.#pendingSave = saved;
		this.resumePrompt = true;
	}

	resumeGame(): void {
		const saved = this.#pendingSave;
		this.#pendingSave = null;
		this.resumePrompt = false;
		if (!saved) return;
		const restored = restoreSession(saved);
		this.resetSession(restored.state);
		this.lastConfig = restored.lastConfig;
		this.log = restored.log;
		this.#logger.setNextId(restored.log.length);
		this.screen = "board";
	}

	discardSavedGame(): void {
		clearSave();
		this.#pendingSave = null;
		this.resumePrompt = false;
		this.resetSession(null);
		this.helpOpen = false;
		this.screen = "setup";
	}

	inspectSpace(index: number): void {
		if (!this.state || !Number.isInteger(index)) return;
		if (index >= 0 && index < this.state.ownership.length) {
			this.inspectedSpace = index;
		}
	}

	closeInspector(): void {
		this.inspectedSpace = null;
	}

	closeHelp(): void {
		this.helpOpen = false;
	}

	startGame(playerCount: 2 | 3 | 4, options: StartGameOptions = {}): void {
		const next = createGame(playerCount, {
			players: options.players,
			modifiers: options.modifiers,
			rng: options.rng,
		});
		this.lastConfig = configFromState(next);
		this.resetSession(next);
		this.addLog(`Mission launched — ${playerCount} commanders at Earth.`, "info");
		if (next.modifiers.quickStart) {
			this.addLog("Quick Start: 2 planets dealt to each commander.", "info");
		}
		this.announceTurn(next);
		this.#pendingSave = null;
		this.resumePrompt = false;
		this.#hydrated = true;
		this.screen = "board";
		this.persist();
	}

	rematch(): void {
		const config = this.lastConfig;
		if (!config) return;
		this.startGame(config.count, {
			players: config.players,
			modifiers: config.modifiers,
		});
	}

	newGame(): void {
		clearSave();
		this.#pendingSave = null;
		this.resumePrompt = false;
		this.resetSession(null);
		this.helpOpen = false;
		this.screen = "setup";
	}

	/** Deterministic E2E seam: load a complete engine snapshot and remount the board. */
	loadState(next: GameState): void {
		this.resetSession(next);
		this.addLog("Mission scenario uplink established.", "info");
		this.#pendingSave = null;
		this.resumePrompt = false;
		this.#hydrated = true;
		this.screen = "board";
		this.persist();
	}

	forceDice(rolls: DiceRoll[]): void {
		this.diceQueue = rolls.map((roll) => [roll[0], roll[1]] as const);
	}

	clearDice(): void {
		this.diceQueue = [];
	}

	/** Authorizes a single controller-issued mutation while an AI seat is active. */
	runAiAction(action: () => void): void {
		this.#aiControlled = true;
		try {
			action();
		} finally {
			this.#aiControlled = false;
		}
	}

	private actionBridge(): ActionBridge {
		return createActionBridge({
			getState: () => this.state,
			isAiControlled: () => this.#aiControlled,
			addLog: (text, tone) => this.addLog(text, tone),
			logEvent: (next, event = next.lastEvent) => {
				this.log = this.#logger.economy(this.log, next, event);
			},
			logDebtCleared: (previous, next) => {
				this.log = this.#logger.debtCleared(this.log, previous, next);
			},
			commit: (next) => this.commit(next),
		});
	}

	bid(amount: number): void {
		storeBid(this.actionBridge(), amount);
	}

	dropOut(): void {
		storeDropOut(this.actionBridge());
	}

	proposeTrade(recipientId: number, offer: TradeOffer): void {
		storeProposeTrade(this.actionBridge(), recipientId, offer);
	}

	respondTrade(accept: boolean): void {
		storeRespondTrade(this.actionBridge(), accept);
	}

	dismissTurnAnnouncement(id: number): void {
		if (this.turnAnnouncement?.id === id) {
			this.turnAnnouncement = null;
		}
	}

	roll(): void {
		const bridge = this.actionBridge();
		if (!bridge.actionFor(["awaiting-roll"])) return;
		const queued = this.diceQueue[0];
		if (queued) {
			this.diceQueue = this.diceQueue.slice(1);
		}
		storeRoll(bridge, queued);
	}

	resolveChoice(action: Parameters<typeof storeResolveChoice>[1]): void {
		storeResolveChoice(this.actionBridge(), action);
	}

	buy(decision: boolean): void {
		storeBuy(this.actionBridge(), decision);
	}

	upgrade(build: boolean): void {
		storeUpgrade(this.actionBridge(), build);
	}

	resolveTakeover(accept: boolean): void {
		storeResolveTakeover(this.actionBridge(), accept);
	}

	resolveCard(choice: CardChoice = "acknowledge"): void {
		storeResolveCard(this.actionBridge(), choice);
	}

	sellUpgrade(index: number): void {
		storeSellUpgrade(this.actionBridge(), index);
	}

	mortgage(index: number): void {
		storeMortgage(this.actionBridge(), index);
	}

	declareBankruptcy(): void {
		storeDeclareBankruptcy(this.actionBridge());
	}

	endTurn(): void {
		storeEndTurn(this.actionBridge());
	}

	private resetSession(next: GameState | null): void {
		resetAudioSession();
		this.state = next;
		this.diceQueue = [];
		this.moveId = 0;
		this.sessionKey += 1;
		this.log = [];
		this.turnAnnouncement = null;
		this.inspectedSpace = null;
	}

	private commit(next: GameState): void {
		const previous = this.state;
		if (next === previous) return;
		this.state = next;
		if (previous && next.lastMove && next.lastMove !== previous.lastMove) {
			this.moveId += 1;
		}
		if (
			previous &&
			next.currentPlayerIndex !== previous.currentPlayerIndex &&
			next.phase !== "game-over"
		) {
			this.announceTurn(next);
		}
		if (previous) emitTransitionSfx(previous, next);
		this.persist();
	}

	private persist(): void {
		if (!this.state) return;
		writeSave(createSavePayload(this.state, this.lastConfig, this.log));
	}

	private announceTurn(state: GameState): void {
		const player = state.players[state.currentPlayerIndex];
		if (!player) return;
		this.#announcementId += 1;
		this.turnAnnouncement = {
			id: this.#announcementId,
			playerId: player.id,
			round: state.round,
		};
	}

	private addLog(text: string, tone: LogTone): void {
		this.log = this.#logger.add(this.log, text, tone);
	}
}

export const gameStore = new GameStore();
