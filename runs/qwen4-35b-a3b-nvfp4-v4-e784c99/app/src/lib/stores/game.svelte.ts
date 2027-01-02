/**
 * Reactive Svelte 5 store wrapper around the pure engine (docs/ENGINEERING.md §1).
 * Owns the live RNG, the economy/card/takeover action surface, the Resume
 * boot choice, the staged dispatch log, the turn-handoff cue, and the typed
 * E2E test seam (registered from test-seam.svelte.ts). The settled-outcome
 * pipeline lives in outcome.svelte.ts; choreography in choreography.ts;
 * shared reactive state in store-state.svelte.ts.
 */
import { playSfx, setMuted } from "$lib/audio/sfx";
import { commitPendingCard, drawPendingCard as drawPendingCardEngine } from "$lib/engine/cards";
import {
	acceptTakeover as acceptTakeoverEngine,
	build as buildTier,
	buy as buySector,
	declineTakeover as declineTakeoverEngine,
	type PendingAction,
	pass as passSector,
	pendingAction,
	skipUpgrade,
} from "$lib/engine/economy";
import {
	declareBankruptcy,
	mortgageProperty,
	sellStructure,
} from "$lib/engine/economy-liquidation";
import {
	type CreateGameOptions,
	createGame,
	endTurn,
	resolveBlackHole,
	rollDiceAndMove,
	rollTwoDice,
} from "$lib/engine/game";
import type {
	DiceRoll,
	GameState,
	Player,
	TradeOffer,
	TradeSide,
	TurnEvent,
} from "$lib/engine/types";
import { cancelAiTurn, kickAiTurn, registerAiDriver } from "./ai.svelte";
import { clearHandoff, releaseCardRevealTimer, stageCardLines } from "./card-cues.svelte";
import {
	cancelChoreography,
	playCardBeat,
	playTurn,
	resetDiceView,
	resetView,
} from "./choreography";
import { aiSeatLocked, market } from "./market.svelte";
import {
	advanceTurn,
	applyOutcome,
	landingAction,
	liquidationAction,
	persist,
	releaseBuildFxTimer,
	runEscapeFlight,
	settleLanding,
} from "./outcome.svelte";
import { clearSave, loadGame } from "./persistence";
import { type Screen, state } from "./store-state.svelte";
import { registerTestSeam, rollQueue } from "./test-seam.svelte";

export type { Screen };

function nextRoll(): DiceRoll {
	const seeded = rollQueue.rolls.shift();
	if (seeded) return seeded;
	return rollTwoDice(Math.random);
}

export const gameStore = {
	get screen(): Screen {
		return state.screen;
	},
	get helpFrom(): Exclude<Screen, "help"> {
		return state.helpFrom;
	},
	get game(): GameState | null {
		return state.game;
	},
	get busy(): boolean {
		return state.busy;
	},
	get diceRoll(): DiceRoll | null {
		return state.diceRoll;
	},
	get diceTumbling(): boolean {
		return state.diceTumbling;
	},
	get diceSettled(): boolean {
		return state.diceSettled;
	},
	get displayPos(): Record<number, number> {
		return state.displayPos;
	},
	get flyingId(): number | null {
		return state.flyingId;
	},
	get hopTick(): number {
		return state.hopTick;
	},
	get hopMs(): number {
		return state.hopMs;
	},
	get fx(): "warp" | "capture" | null {
		return state.fx;
	},
	get warpPair(): { from: number; to: number } | null {
		return state.warpPair;
	},
	get captureAt(): number | null {
		return state.captureAt;
	},
	get flybyActive(): boolean {
		return state.flybyActive;
	},
	get lastEvents(): readonly TurnEvent[] {
		return state.lastEvents;
	},
	/** Log lines revealed to the view (staged behind the arrival beat). */
	get visibleLog(): readonly string[] {
		return state.stagedLog;
	},
	get buildFx(): { tile: number; tier: "outpost" | "starbase" } | null {
		return state.buildFx;
	},
	get handoff(): { playerId: number; seq: number } | null {
		return state.handoff;
	},
	/** Tile under the Sector Tactical Dossier (M4); null when closed. */
	get inspectedTile(): number | null {
		return state.inspectedTile;
	},
	/** Reactive mirror of the persistent sfx mute preference. */
	get muted(): boolean {
		return state.muted;
	},
	/** Derived prompt for the action dialogs (never stored, always fresh). */
	get pending(): PendingAction {
		return state.game ? pendingAction(state.game) : { kind: "none" };
	},
	// M7 market face — the market module owns the guards and commits.
	get auctionCursor(): Player | null {
		return market.auctionCursor;
	},
	get pendingTrade(): TradeOffer | null {
		return market.pendingTrade;
	},
	get tradeVerdict(): "accepted" | "declined" | null {
		return state.tradeVerdict;
	},
	get canTrade(): boolean {
		return market.canTrade;
	},

	startGame(playerCount: number, options: CreateGameOptions = {}): void {
		cancelChoreography();
		cancelAiTurn();
		releaseBuildFxTimer();
		releaseCardRevealTimer();
		rollQueue.rolls = [];
		const game = createGame(playerCount, { ...options, rng: Math.random });
		state.game = game;
		state.screen = "board";
		state.handoff = null;
		state.inspectedTile = null;
		state.pendingTrade = null;
		state.tradeVerdict = null;
		state.stagedLog = game.log;
		state.lastEvents = [];
		resetView(game);
		persist();
		// All-AI (or AI-first seat) matches have no preceding settle/advance to
		// kick the loop — seat 0's first roll needs the explicit kick here.
		kickAiTurn();
	},

	openHelp(): void {
		if (state.screen !== "help") state.helpFrom = state.screen;
		// Beats must never fire off-board: the loop suspends here and
		// closeHelp re-kicks it when the commander returns to the board.
		cancelAiTurn();
		state.screen = "help";
	},

	closeHelp(): void {
		state.screen = state.helpFrom;
		kickAiTurn();
	},

	/** M4: commit the restored save candidate and return to the board. */
	resumeGame(): void {
		if (state.screen !== "resume" || !state.game) return;
		state.screen = "board";
		kickAiTurn();
	},

	/** M4: persistent mute toggle (sfx.ts owns the preference). */
	toggleMute(): void {
		const next = !state.muted;
		setMuted(next);
		state.muted = next;
		if (!next) playSfx("ui");
	},

	/**
	 * M4 Sector Tactical Dossier: opens read-only over the settled state.
	 * Guarded off during choreography and any open decision phase so the
	 * inspector never fights the flight beats or a modal dialog.
	 */
	openDossier(tile: number): void {
		// Clicking the open subject tile again dismisses the dossier.
		if (state.inspectedTile === tile) {
			state.inspectedTile = null;
			return;
		}
		if (aiSeatLocked()) return;
		const game = state.game;
		if (!game || state.busy) return;
		if (game.phase !== "rolling" && game.phase !== "gameOver") return;
		state.inspectedTile = tile;
	},

	closeDossier(): void {
		state.inspectedTile = null;
	},

	async roll(): Promise<void> {
		if (aiSeatLocked()) return;
		const game = state.game;
		if (!game || state.busy || game.phase !== "rolling") return;
		const roll = nextRoll();
		const outcome = rollDiceAndMove(game, roll);
		// QA-3: withhold the new dispatch lines until the arrival beat.
		state.stagedLog = game.log;
		state.game = outcome.state;
		state.lastEvents = outcome.events;
		// Persist parity (rfc-review M4 #1): deliberately NO persist() here.
		// rollDiceAndMove leaves phase "rolling" with the ship moved but the
		// landing unresolved; saving that half-played state would let a
		// mid-flight refresh skip rent/buy. The last save stays the pre-roll
		// settled state, which restores phase-consistently.
		state.busy = true;
		try {
			await playTurn(game, outcome.events, roll);
		} finally {
			state.busy = false;
		}
		settleLanding();
	},

	async payFuel(): Promise<void> {
		if (aiSeatLocked()) return;
		await runEscapeFlight("fuel");
	},

	/** M3: spend a kept Escape Thrusters card — free escape + pending-roll move. */
	async useThruster(): Promise<void> {
		if (aiSeatLocked()) return;
		await runEscapeFlight("thruster");
	},

	holdOrbit(): void {
		if (aiSeatLocked()) return;
		const game = state.game;
		if (!game || state.busy || game.phase !== "awaitingBlackHoleChoice") return;
		advanceTurn(game, endTurn(resolveBlackHole(game, "hold").state));
	},

	endTurn(): void {
		if (aiSeatLocked()) return;
		const game = state.game;
		if (!game || state.busy || game.phase !== "rolling") return;
		// Turn-limit decisions end the match — the Victory debrief takes over.
		advanceTurn(game, endTurn(game));
	},

	dismissHandoff(): void {
		clearHandoff();
	},

	/** M2 economy actions — guarded by the engine's phase checks + the AI lock. */
	buy(): void {
		if (aiSeatLocked()) return;
		landingAction(buySector);
	},

	pass(): void {
		if (aiSeatLocked()) return;
		landingAction(passSector);
	},

	/** Closes the Upgrade prompt without constructing. */
	skipUpgrade(): void {
		if (aiSeatLocked()) return;
		landingAction(skipUpgrade);
	},

	// M7 market face — delegates to the market module (guards + commits).
	bid: (amount: number) => market.bid(amount),
	auctionDrop: () => market.auctionDrop(),
	claimAuction: () => market.claimAuction(),
	proposeTrade: (toId: number, give: TradeSide, receive: TradeSide) =>
		market.proposeTrade(toId, give, receive),
	acceptPendingTrade: () => market.acceptPendingTrade(),
	declinePendingTrade: () => market.declinePendingTrade(),
	cancelPendingTrade: () => market.cancelPendingTrade(),
	clearTradeVerdict: () => market.clearTradeVerdict(),

	/** Upgrades keep the landing phase open so multiple builds are allowed. */
	build(tier: "outpost" | "starbase"): void {
		if (aiSeatLocked()) return;
		landingAction((game) => buildTier(game, tier));
	},

	/** M3 Hostile Takeover: ACCEPT buys the rival sector for 2× base price; */
	/** DECLINE falls back to normal rent. */
	acceptTakeover(): void {
		if (aiSeatLocked()) return;
		landingAction(acceptTakeoverEngine);
	},

	declineTakeover(): void {
		if (aiSeatLocked()) return;
		landingAction(declineTakeoverEngine);
	},

	/**
	 * M3 card draw: reveals one card as `pendingCard` (idempotent — a second
	 * call while one is revealed is a no-op, so refresh/restore never
	 * re-draws). Dispatch lines stay staged until the flip reveal lands.
	 */
	drawPendingCard(): void {
		const game = state.game;
		if (game?.phase !== "awaitingCard" || game.pendingCard !== null) return;
		const prevLog = state.stagedLog;
		const outcome = drawPendingCardEngine(game, Math.random);
		state.game = outcome.state;
		state.lastEvents = outcome.events;
		stageCardLines(prevLog, outcome.state.log, "draw");
		playSfx("cardFlip");
		persist();
	},

	/**
	 * M3 card commit: applies the revealed effect exactly once, then settles.
	 * M6: returns the beat promise so the AI controller can await the card
	 * movement before its next decision (no overlapping displayPos writers).
	 */
	async acknowledgeCard(): Promise<void> {
		if (aiSeatLocked()) return;
		const game = state.game;
		if (!game || state.busy || game.phase !== "awaitingCard" || game.pendingCard === null) {
			return;
		}
		const prev = game;
		const prevLog = state.stagedLog;
		const outcome = commitPendingCard(game);
		applyOutcome(outcome);
		stageCardLines(prevLog, outcome.state.log, "commit");
		const moving = outcome.events.some((e) => e.type === "cardMove" || e.type === "capture");
		if (moving) {
			const playerId = prev.currentPlayerIndex;
			const prevPos = prev.players[playerId]?.pos ?? 0;
			state.busy = true;
			try {
				await playCardBeat(playerId, prevPos, outcome.events);
			} finally {
				state.busy = false;
			}
		}
	},

	mortgage(tile: number): void {
		if (aiSeatLocked()) return;
		liquidationAction((game) => mortgageProperty(game, tile));
	},

	sell(tile: number, tier: "outpost" | "starbase"): void {
		if (aiSeatLocked()) return;
		liquidationAction((game) => sellStructure(game, tile, tier));
	},

	bankrupt(): void {
		if (aiSeatLocked()) return;
		liquidationAction(declareBankruptcy);
	},

	newGame(): void {
		cancelChoreography();
		cancelAiTurn();
		releaseBuildFxTimer();
		releaseCardRevealTimer();
		rollQueue.rolls = [];
		clearSave();
		state.game = null;
		state.screen = "setup";
		state.handoff = null;
		state.inspectedTile = null;
		state.pendingTrade = null;
		state.tradeVerdict = null;
		state.stagedLog = [];
		state.lastEvents = [];
		resetDiceView();
		state.displayPos = {};
		state.flyingId = null;
		state.fx = null;
		state.warpPair = null;
		state.captureAt = null;
		state.flybyActive = false;
		state.buildFx = null;
		state.busy = false;
	},
};

/**
 * M4 boot: a valid save restores into the Resume choice screen (the saved
 * match stays parked in state.game until the commander commits). Corrupt,
 * partial, or foreign saves decode to null and boot to Setup untouched.
 */
function restore(): void {
	const saved = loadGame();
	if (!saved) return;
	cancelChoreography();
	cancelAiTurn();
	releaseCardRevealTimer();
	state.game = saved;
	state.screen = "resume";
	state.handoff = null;
	state.pendingTrade = null;
	state.tradeVerdict = null;
	state.stagedLog = saved.log;
	resetView(saved);
}

restore();

/** Typed E2E seam — registered unconditionally (static SPA, no build env gating). */
registerTestSeam();

/**
 * M6: hand the gameStore face to the AI controller (dependency inversion —
 * ai.svelte.ts never imports this module, so the store↔controller edge stays
 * one-way). The controller drives AI turns through these exact actions.
 */
registerAiDriver(gameStore);
