import { createGame, endTurn, rollDiceAndMove } from "$lib/engine/game";
import type {
	GameState,
	HullId,
	Player,
	PlayerConfig,
	SpeedModifiers,
	TradeOffer,
} from "$lib/engine/types";

export interface LaunchConfig {
	configs: PlayerConfig[];
	modifiers: SpeedModifiers;
}

export interface Handoff {
	key: number;
	playerId: string;
	name: string;
	hull: HullId;
	color: string;
	round: number;
}

import {
	closeAudio,
	playBlackHole,
	playCredits,
	playDice,
	playWarp,
	setMuted,
} from "$lib/audio/sfx";
import type { AiAction } from "$lib/engine/ai";
import { GraphicsState } from "$lib/graphics/graphicsState.svelte";
import { dispatchAi as dispatchAiTo } from "./aiDispatch";
import { AiDriver } from "./aiDriver";
import { parseDiceQueue, randomDie } from "./choreography";
import {
	doAcceptTakeover,
	doAcceptTrade,
	doAcknowledgeCard,
	doAuctionBid,
	doAuctionDrop,
	doAuctionQuickBid,
	doBankrupt,
	doBuild,
	doBuy,
	doDecline,
	doDeclineTakeover,
	doDeclineTrade,
	doMortgage,
	doPass,
	doPayFuel,
	doProposeTrade,
	doSell,
} from "./decisionActions";
import { describeSettled } from "./describe";
import { playFlight, type WarpEffect } from "./flight";
import {
	type AiSpeed,
	clearSave,
	loadAiSpeed,
	loadGame,
	loadMuted,
	saveAiSpeed,
	saveGame,
	saveMuted,
} from "./persistence";

export class GameStore {
	screen = $state<"setup" | "board" | "help">("setup");
	returnTo = $state<"setup" | "board">("setup");
	game = $state<GameState | null>(null);
	displayPositions = $state<Record<string, number>>({});
	animating = $state(false);
	diceFace = $state<readonly [number, number] | null>(null);
	diceKey = $state(0);
	flyingPlayerId = $state<string | null>(null);
	arrivingPlayerId = $state<string | null>(null);
	warpEffect = $state<WarpEffect | null>(null);
	captureEffect = $state<string | null>(null);
	earthEffect = $state<string | null>(null);
	private graphics = new GraphicsState();
	get enhancedVisuals(): boolean {
		return this.graphics.enhancedVisuals;
	}
	get graphicsMode(): string {
		return this.graphics.graphicsMode;
	}
	toggleGraphics(): void {
		this.graphics.toggle();
	}
	log = $state<string[]>([]);
	handoff = $state<Handoff | null>(null);
	/** Valid saved game found on load, not yet active. Resume or Start New Game. */
	savedGame = $state<GameState | null>(null);
	muted = $state(false);
	aiSpeed = $state<AiSpeed>("normal");
	private aiDispatching = false;
	private aiDriver: AiDriver;
	private handoffKey = 0;

	private timers: number[] = [];
	private diceQueue: number[][];

	constructor() {
		this.diceQueue = typeof window !== "undefined" ? parseDiceQueue(window.location.search) : [];
		this.savedGame = loadGame();
		this.muted = loadMuted();
		setMuted(this.muted);
		this.aiSpeed = loadAiSpeed();
		this.aiDriver = new AiDriver({
			getGame: () => this.game,
			isAnimating: () => this.animating,
			isBoard: () => this.screen === "board",
			isAiTurn: () => this.aiActive,
			getAiSpeed: () => this.aiSpeed,
			isReducedMotion: () => this.graphics.reducedMotion,
			dispatch: (action) => this.dispatchAi(action),
		});
	}

	get reducedMotion(): boolean {
		return this.graphics.reducedMotion;
	}

	/** True while an AI Pilot holds the console (gameOver clears it). During an
	 *  Orbital Auction the console is held by the current bidder, not the
	 *  turn owner, so the bidder decides. */
	get aiActive(): boolean {
		if (!this.game || this.screen !== "board" || this.game.phase === "gameOver") return false;
		const pending = this.game.pendingAction;
		if (this.game.phase === "awaitingAuction" && pending?.kind === "auction") {
			return this.game.players.find((p) => p.id === pending.currentBidderId)?.controller === "ai";
		}
		return this.game.players[this.game.currentPlayerIndex]?.controller === "ai";
	}

	/** Human input is unsafe while animating or during an AI turn. */
	blocked(): boolean {
		return this.animating || (this.aiActive && !this.aiDispatching);
	}

	private maybeStartAi(): void {
		if (this.aiDispatching) return;
		if (this.aiActive) this.aiDriver.kick();
	}

	/** DecisionHost hook: restart the AI driver after a human auction action. */
	kickAi(): void {
		this.maybeStartAi();
	}

	toggleAiSpeed(): void {
		this.aiSpeed = this.aiSpeed === "normal" ? "fast" : "normal";
		saveAiSpeed(this.aiSpeed);
		this.aiDriver.restart();
	}

	/** Persist the current game after a transition; gameOver clears the save. */
	persist(): void {
		if (this.game && this.game.phase !== "gameOver") saveGame(this.game);
		else clearSave();
	}

	/** Host hook for decisionActions: replace the game and persist it. */
	commit(next: GameState): void {
		this.game = next;
		this.persist();
	}

	/** Host hook for decisionActions: append one dispatch-log line. */
	appendLog(line: string): void {
		this.log = [...this.log, line];
	}

	toggleMute(): void {
		this.muted = !this.muted;
		setMuted(this.muted);
		saveMuted(this.muted);
	}

	/** Restore the saved game as the active match (save kept until next transition). */
	resume(): void {
		if (!this.savedGame) return;
		this.aiDriver.stop();
		this.cancelTimers();
		this.game = this.savedGame;
		this.savedGame = null;
		this.screen = "board";
		this.returnTo = "board";
		this.displayPositions = Object.fromEntries(this.game.players.map((p) => [p.id, p.position]));
		this.clearTransient();
		this.log = ["Mission resumed — the console picks up where you left it."];
		// Rewriting the resumed (possibly migrated v1) save as v2.
		this.persist();
		this.maybeStartAi();
	}

	schedule(delay: number, fn: () => void): void {
		const id = window.setTimeout(() => {
			this.timers = this.timers.filter((t) => t !== id);
			fn();
		}, delay);
		this.timers.push(id);
	}

	private cancelTimers(): void {
		for (const id of this.timers) window.clearTimeout(id);
		this.timers = [];
	}

	destroy(): void {
		this.aiDriver.destroy();
		this.cancelTimers();
		this.graphics.destroy();
		closeAudio();
	}

	private clearTransient(): void {
		this.diceFace = null;
		this.animating = false;
		this.flyingPlayerId = null;
		this.arrivingPlayerId = null;
		this.warpEffect = null;
		this.captureEffect = null;
		this.earthEffect = null;
	}

	start(launch: LaunchConfig): void {
		this.aiDriver.stop();
		this.cancelTimers();
		this.game = createGame(launch.configs.length, {
			configs: launch.configs,
			modifiers: launch.modifiers,
			rng: Math.random,
		});
		this.screen = "board";
		this.returnTo = "board";
		this.displayPositions = Object.fromEntries(this.game.players.map((p) => [p.id, p.position]));
		this.clearTransient();
		const first = this.game.players[0];
		this.log = first
			? [
					`Mission launched — ${launch.configs.length} commanders on the ring. ${first.name} rolls first.`,
				]
			: [];
		if (first && first.controller !== "ai") this.showHandoff(first);
		this.savedGame = null;
		this.persist();
		this.maybeStartAi();
	}

	showHelp(): void {
		if (this.screen !== "help") this.returnTo = this.screen === "board" ? "board" : "setup";
		this.screen = "help";
	}

	closeHelp(): void {
		this.screen = this.returnTo;
		// Help pauses (not ends) an AI turn; re-kick so a loop that was
		// stopped while the overlay was open resumes on return.
		this.maybeStartAi();
	}

	private showHandoff(player: Player): void {
		this.handoffKey += 1;
		const key = this.handoffKey;
		this.handoff = {
			key,
			playerId: player.id,
			name: player.name,
			hull: player.hull,
			color: player.color,
			round: this.game?.round ?? 1,
		};
		// 320ms in + 1600ms hold (DESIGN-BRIEF §5 beat 9); dismissible.
		this.schedule(1920, () => {
			if (this.handoff?.key === key) this.handoff = null;
		});
	}

	dismissHandoff(): void {
		this.handoff = null;
	}

	reset(): void {
		this.aiDriver.stop();
		this.cancelTimers();
		this.screen = "setup";
		this.game = null;
		this.savedGame = null;
		this.displayPositions = {};
		this.clearTransient();
		this.log = [];
		this.handoff = null;
		clearSave();
	}

	settle(state: GameState): void {
		this.displayPositions = Object.fromEntries(state.players.map((p) => [p.id, p.position]));
		this.flyingPlayerId = null;
		this.arrivingPlayerId = null;
		this.warpEffect = null;
		this.captureEffect = null;
		this.earthEffect = null;
		this.animating = false;
	}

	pushLog(state: GameState): void {
		this.log = [...this.log, ...describeSettled(state)];
	}

	logLine(line: string): void {
		this.log = [...this.log, line];
	}

	apply(next: GameState): boolean {
		if (this.blocked() || !this.game || next === this.game) return false;
		this.game = next;
		this.persist();
		return true;
	}

	roll(): void {
		const game = this.game;
		if (this.blocked() || game?.phase !== "awaitingRoll") return;
		const queued = this.diceQueue.shift();
		const dice: [number, number] =
			queued && queued.length === 2 ? [queued[0] ?? 1, queued[1] ?? 1] : [randomDie(), randomDie()];
		const next = rollDiceAndMove(game, dice, undefined, Math.random);
		if (next === game) return;
		this.game = next;
		this.persist();
		playDice();
		this.diceFace = dice;
		this.diceKey += 1;
		this.animating = true;
		const move = next.lastMove;
		const player: Player | undefined = next.players.find((p) => p.id === move?.playerId);
		if (!move || !player) {
			this.settle(next);
			return;
		}
		const reduced = this.reducedMotion;
		if (reduced || move.steps.length === 0) {
			// Reduced motion: one cue per event, no step loop.
			if (move.trapped) playBlackHole();
			else if (move.warpedFrom !== undefined) playWarp();
			else if (move.passedEarth) playCredits();
			this.settle(next);
			this.pushLog(next);
			return;
		}
		playFlight(this, next, dice, move, player);
	}

	endTurn(): void {
		if (this.blocked() || !this.game) return;
		const beforeIndex = this.game.currentPlayerIndex;
		const next = endTurn(this.game);
		if (next !== this.game) {
			this.game = next;
			this.persist();
			const active = next.players[next.currentPlayerIndex];
			if (active && next.currentPlayerIndex !== beforeIndex && active.controller !== "ai")
				this.showHandoff(active);
		}
		this.maybeStartAi();
	}

	/** Map one pure AI intent onto the existing transitions; true on state change. */
	dispatchAi(action: AiAction): boolean {
		const before = this.game;
		this.aiDispatching = true;
		try {
			dispatchAiTo(this, action);
		} finally {
			this.aiDispatching = false;
		}
		return this.game !== before;
	}
	acknowledgeCard(): void {
		doAcknowledgeCard(this);
	}

	acceptTakeover(spaceIndex: number): void {
		doAcceptTakeover(this, spaceIndex);
	}

	declineTakeover(spaceIndex: number): void {
		doDeclineTakeover(this, spaceIndex);
	}

	payFuel(): void {
		doPayFuel(this);
	}

	buy(spaceIndex: number): void {
		doBuy(this, spaceIndex);
	}

	pass(spaceIndex: number): void {
		doPass(this, spaceIndex);
	}

	build(spaceIndex: number): void {
		doBuild(this, spaceIndex);
	}

	decline(spaceIndex: number): void {
		doDecline(this, spaceIndex);
	}

	sell(spaceIndex: number): void {
		doSell(this, spaceIndex);
	}

	mortgageProperty(spaceIndex: number): void {
		doMortgage(this, spaceIndex);
	}

	bankrupt(): void {
		doBankrupt(this);
	}

	auctionBid(amount: number): void {
		doAuctionBid(this, amount);
	}

	auctionQuickBid(): void {
		doAuctionQuickBid(this);
	}

	auctionDrop(): void {
		doAuctionDrop(this);
	}

	proposeTrade(offer: TradeOffer): void {
		doProposeTrade(this, offer);
	}

	acceptTrade(): void {
		doAcceptTrade(this);
	}

	declineTrade(): void {
		doDeclineTrade(this);
	}
}
