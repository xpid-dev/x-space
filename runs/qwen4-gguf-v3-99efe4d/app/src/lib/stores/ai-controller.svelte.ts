/**
 * AI turn controller (M6) — the view-layer pacing brain for AI Pilots.
 *
 * Observes the game store's settled state and, whenever the active seat is an
 * AI Pilot, schedules the next `AiAction` from the pure engine (`engine/ai.ts`)
 * onto the store's public actions. The engine stays pure; this module owns
 * every timer, so pacing, speed toggling, reduced motion, and leak-free
 * teardown live in exactly one place.
 *
 * Guarantees (unit-tested with a fake scheduler):
 * - ONE owned `setTimeout` handle at a time; every re-arm cancels first, so
 *   rapid state changes can never double-schedule or act on a stale action.
 * - `stop()` cancels the pending beat and clears the lock — the store calls
 *   it on startMatch / resumeGame / resetToSetup, so a New Game mid-AI-turn
 *   leaves zero orphaned timers.
 * - Speed: "normal" ≈ 1.1s per beat (readable), "fast" ≈ 350ms; under
 *   `prefers-reduced-motion` beats are instant (0ms) but still route through
 *   the real store actions, so dialogs and the activity log stay identical.
 * - The persisted AI Speed preference lives in its own localStorage key —
 *   it never bumps the match envelope (same rule as mute/graphics).
 *
 * Human input safety is a UI-layer concern: `aiActive` (exposed here) drives
 * disabled controls in the HUD and inert action dialogs, while the store's
 * actions stay unguarded — the controller dispatches through those same
 * public methods, so a store-level guard would deadlock the AI itself.
 */
import { type AiAction, type AiTurnContext, chooseAiAction } from "$lib/engine/ai";
import type { LandingDecision } from "$lib/engine/economy";
import type { DrawnCard, GameState, Player, TradeOffer } from "$lib/engine/types";
import { type AiSpeed, loadAiSpeed, persistAiSpeed } from "$lib/stores/persistence";

/** Beat spacing per speed preference (ms); reduced motion overrides to 0. */
export const AI_BEAT_MS: Readonly<Record<AiSpeed, number>> = { normal: 1100, fast: 350 };

/** The settled store facts the controller needs to decide + lock the UI. */
export interface AiTurnSnapshot {
	readonly game: GameState | null;
	readonly phase: "awaitingRoll" | "resolving" | "awaitingEndTurn";
	readonly screen: "setup" | "board";
	readonly pendingDecision: LandingDecision | null;
	readonly pendingCard: DrawnCard | null;
	/** M7: the pending trade offer (envelope state), or null. */
	readonly pendingTrade: TradeOffer | null;
	/** M7: recipients the ACTIVE AI pilot has already proposed to (pitch memo). */
	readonly proposedTo: readonly number[];
}

/**
 * The store's public action surface, adapted 1:1 from `AiAction`. Built once
 * by the page (the controller never imports the store — no import cycle).
 */
export interface AiTurnActions {
	roll(): void;
	dismissCard(): void;
	buy(): void;
	pass(): void;
	build(tier: "outpost" | "starbase"): void;
	declineUpgrade(): void;
	acceptTakeover(): void;
	declineTakeover(): void;
	payFuel(): void;
	endTurn(): void;
	sellUpgradeAt(index: number): void;
	mortgageAt(index: number): void;
	declareBankruptcy(): void;
	// M7 negotiation beats (the store's dispatch is controller-agnostic; the
	// engine gates turn/roster/cash, so these only fire on an AI beat).
	auctionBid(amount: number): void;
	auctionDrop(): void;
	proposeTrade(offer: TradeOffer): void;
	respondTrade(accept: boolean): void;
}

/** Injectable environment for the factory (unit tests fake all of it). */
export interface AiControllerDeps {
	schedule(fn: () => void, delayMs: number): number;
	cancel(handle: number): void;
	loadSpeed(): AiSpeed;
	persistSpeed(speed: AiSpeed): void;
	isReducedMotion(): boolean;
}

/** The reactive AI surface consumed by the view layer. */
export interface AiTurnController {
	/** True while an AI Pilot owns the active turn (drives UI locking). */
	get aiActive(): boolean;
	/** The persisted pacing preference. */
	get speed(): AiSpeed;
	/** Chooses + persists a new pacing preference, re-arming any pending beat. */
	setSpeed(speed: AiSpeed): void;
	/** Feeds the latest settled store facts; schedules (or cancels) the beat. */
	sync(snapshot: AiTurnSnapshot, actions: AiTurnActions): void;
	/** Cancels the pending beat and releases the lock (idempotent). */
	stop(): void;
	/** Test seam: fires the pending beat immediately instead of waiting. */
	stepOnce(): void;
}

/** Stable key for the pending action — identical keys keep the timer alive. */
function actionKey(action: AiAction): string {
	switch (action.kind) {
		case "build":
			return `${action.kind}:${action.index}:${action.tier}`;
		case "buy":
		case "pass":
		case "declineUpgrade":
		case "acceptTakeover":
		case "declineTakeover":
		case "sell":
		case "mortgage":
			return `${action.kind}:${action.index}`;
		case "auctionBid":
			return `auctionBid:${action.amount}`;
		case "proposeTrade":
			return `proposeTrade:${action.offer.fromId}:${action.offer.toId}:${action.offer.proposedTurn}`;
		case "respondTrade":
			return `respondTrade:${action.accept}:${action.offer.fromId}:${action.offer.toId}:${action.offer.proposedTurn}`;
		default:
			return action.kind;
	}
}

/** Builds an isolated AI turn controller from injected dependencies. */
export function createAiTurnController(deps: AiControllerDeps): AiTurnController {
	let active = $state(false);
	let speed = $state<AiSpeed>(deps.loadSpeed());
	// The single owned timer handle + the action it will fire (re-arm on change).
	let timer: number | null = null;
	let pendingKey: string | null = null;
	let pendingAction: AiAction | null = null;
	let lastActions: AiTurnActions | null = null;

	function beatDelay(): number {
		return deps.isReducedMotion() ? 0 : AI_BEAT_MS[speed];
	}

	function clearTimer(): void {
		if (timer !== null) {
			deps.cancel(timer);
			timer = null;
		}
		pendingKey = null;
		pendingAction = null;
	}

	/**
	 * True while an AI Pilot owns the board turn (nothing else may act). M7:
	 * an open auction owns the table too — the ACTOR (whoever they are, not
	 * necessarily the active pilot) decides, so a human-active auction with AI
	 * bidders still gets its beats here while the human bidder's dialog stays live.
	 */
	function aiBeatActor(snapshot: AiTurnSnapshot): Player | null {
		if (snapshot.screen !== "board" || snapshot.game === null) return null;
		if (snapshot.game.winner !== null) return null;
		const auction = snapshot.game.auction;
		if (auction !== null) {
			const actor = snapshot.game.players.find((p) => p.id === auction.turnPlayerId);
			return actor !== undefined && !actor.isEliminated && actor.controller === "ai" ? actor : null;
		}
		const player = snapshot.game.players[snapshot.game.currentPlayerIndex];
		return player !== undefined && !player.isEliminated && player.controller === "ai"
			? player
			: null;
	}

	function dispatch(action: AiAction, actions: AiTurnActions): void {
		timer = null;
		pendingKey = null;
		pendingAction = null;
		switch (action.kind) {
			case "roll":
				actions.roll();
				break;
			case "dismissCard":
				actions.dismissCard();
				break;
			case "buy":
				actions.buy();
				break;
			case "pass":
				actions.pass();
				break;
			case "build":
				actions.build(action.tier);
				break;
			case "declineUpgrade":
				actions.declineUpgrade();
				break;
			case "acceptTakeover":
				actions.acceptTakeover();
				break;
			case "declineTakeover":
				actions.declineTakeover();
				break;
			case "payFuel":
				actions.payFuel();
				break;
			case "endTurn":
				actions.endTurn();
				break;
			case "sell":
				actions.sellUpgradeAt(action.index);
				break;
			case "mortgage":
				actions.mortgageAt(action.index);
				break;
			case "bankrupt":
				actions.declareBankruptcy();
				break;
			case "auctionBid":
				actions.auctionBid(action.amount);
				break;
			case "auctionDrop":
				actions.auctionDrop();
				break;
			case "proposeTrade":
				actions.proposeTrade(action.offer);
				break;
			case "respondTrade":
				actions.respondTrade(action.accept);
				break;
		}
	}

	function arm(action: AiAction, delay: number): void {
		const key = actionKey(action);
		// Same action already in flight — keep the existing timer (no starvation,
		// no double-scheduling); anything else re-arms so stale actions never fire.
		if (timer !== null && pendingKey === key) return;
		clearTimer();
		pendingAction = action;
		pendingKey = key;
		timer = deps.schedule(() => {
			const queued = pendingAction;
			const target = lastActions;
			if (queued === null || target === null) return;
			dispatch(queued, target);
		}, delay);
	}

	return {
		get aiActive() {
			return active;
		},
		get speed() {
			return speed;
		},
		setSpeed(next: AiSpeed) {
			speed = next;
			deps.persistSpeed(next);
			// Re-arm any in-flight beat at the new spacing.
			if (timer !== null && pendingAction !== null && lastActions !== null) {
				const action = pendingAction;
				clearTimer();
				arm(action, beatDelay());
			}
		},
		sync(snapshot: AiTurnSnapshot, actions: AiTurnActions) {
			lastActions = actions;
			if (aiBeatActor(snapshot) === null) {
				clearTimer();
				active = false;
				return;
			}
			active = true;
			const context: AiTurnContext = {
				phase: snapshot.phase,
				pendingDecision: snapshot.pendingDecision,
				pendingCard: snapshot.pendingCard,
				pendingTrade: snapshot.pendingTrade,
				proposedTo: snapshot.proposedTo,
			};
			const action = chooseAiAction(snapshot.game as GameState, context);
			if (action === null) {
				// AI turn, but the engine has nothing to do — hold the lock
				// (the UI stays inert) without scheduling a beat.
				clearTimer();
				return;
			}
			arm(action, beatDelay());
		},
		stop() {
			clearTimer();
			active = false;
			lastActions = null;
		},
		stepOnce() {
			if (timer === null || pendingAction === null || lastActions === null) return;
			const action = pendingAction;
			clearTimer();
			dispatch(action, lastActions);
		},
	};
}

// ---------- browser wiring (production singleton) ----------

const browserDeps: AiControllerDeps = {
	schedule: (fn, delayMs) => window.setTimeout(fn, delayMs),
	cancel: (handle) => window.clearTimeout(handle),
	loadSpeed: () => loadAiSpeed(),
	persistSpeed: (next) => persistAiSpeed(next),
	isReducedMotion: () =>
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

/** The app-wide AI turn controller (module singleton, like the graphics store). */
export const aiController = createAiTurnController(browserDeps);
