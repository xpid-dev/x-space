import { type AiDecision, aiActorId, chooseAiAction } from "$lib/engine/ai";
import type { GameStore } from "$lib/stores/game.svelte";
import {
	auctionBid as negotiationBid,
	auctionDrop as negotiationDrop,
	resolveTrade,
} from "$lib/stores/negotiation.svelte";
import { type AiSpeed, browserStorage, loadAiSpeed, writeAiSpeed } from "$lib/stores/persistence";

/**
 * Milestone 6 — the view-layer AI turn controller. Pure decisions live in
 * `src/lib/engine/ai.ts`; this module owns only pacing, dispatch, and timer
 * hygiene. `AiDirector.svelte` hosts the `$effect` that calls `follow(game)`
 * on every observable game change; the returned cleanup cancels the pending
 * timer, so quit / reset / screen switch / unmount never leak a loop.
 *
 * Control locking is view-only (RFC review blocking #1): the HUD and dialogs
 * disable their buttons while `game.activeIsAi`, but the engine methods stay
 * callable — the controller dispatches through the same `game.*` verbs a
 * human click would, and nothing gates them on `aiBusy`.
 */

/** Pacing between AI actions (ms). Reduced motion collapses these to 0. */
const DELAYS: Record<AiSpeed, number> = { normal: 900, fast: 320 };

/** Dispatch ceiling: a dispatch that changes nothing must not spin forever. */
const MAX_STALLS = 4;

function prefersReducedMotion(): boolean {
	try {
		return (
			typeof window !== "undefined" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		);
	} catch {
		return false;
	}
}

/** Maps one AI decision onto the store verb a human click would fire. */
function dispatch(decision: AiDecision, game: GameStore, actor: number): void {
	switch (decision.kind) {
		case "roll":
			game.roll();
			break;
		case "fuel":
			game.burnFuel();
			break;
		case "end-turn":
			game.advance();
			break;
		case "buy":
			game.buy();
			break;
		case "pass":
			game.pass();
			break;
		case "upgrade":
			game.buildUpgrade();
			break;
		case "decline-upgrade":
			game.skipUpgrade();
			break;
		case "continue-card":
			game.continueCard();
			break;
		case "takeover":
			if (decision.accept) game.acceptTakeover();
			else game.declineTakeover();
			break;
		case "sell-upgrade":
			game.sellUpgrade(decision.index);
			break;
		case "mortgage":
			game.mortgage(decision.index);
			break;
		case "settle":
			game.settle();
			break;
		case "bankrupt":
			game.bankrupt();
			break;
		// Milestone 7: negotiations act for the bidder / recipient, not the
		// active pilot — the actor seat is passed in explicitly.
		case "auction-bid":
			negotiationBid(game, actor);
			break;
		case "auction-drop":
			negotiationDrop(game, actor);
			break;
		case "trade-response":
			resolveTrade(game, decision.accept);
			break;
	}
}

/**
 * True when the seat the AI is being asked for is an AI Pilot: the bidder at
 * the auction pointer, the recipient of a pending trade, or otherwise the
 * active pilot. (Milestone 7 — auctions and trade replies can involve AI
 * seats that are not flying the turn.)
 */
function actorIsAi(game: GameStore): boolean {
	const state = game.state;
	if (state === null) return false;
	if (state.auction !== null || state.pendingTrade !== null) {
		return game.controllerOf(aiActorId(state)) === "ai";
	}
	return game.activeIsAi;
}

class AiController {
	/** Persisted pacing preference (Normal vs Fast). */
	speed = $state<AiSpeed>("normal");
	/** True only while a dispatch is in flight — observability, never a gate. */
	aiBusy = $state(false);

	#timer: ReturnType<typeof setTimeout> | undefined;
	#generation = -1;
	#inFlight = false;
	#stalls = 0;
	#lastState: unknown = null;
	/** Bumped after every dispatch so the effect re-runs and reschedules. */
	#nudge = $state(0);

	constructor() {
		this.speed = loadAiSpeed(browserStorage()) ?? "normal";
	}

	/** Sets the pacing preference and persists it (best-effort). */
	setSpeed(speed: AiSpeed): void {
		this.speed = speed;
		writeAiSpeed(browserStorage(), speed);
	}

	/** Flips Normal ⇄ Fast and persists the choice. */
	toggleSpeed(): void {
		this.setSpeed(this.speed === "fast" ? "normal" : "fast");
	}

	/** Cancels the pending pacing timer (idempotent). */
	cancel(): void {
		if (this.#timer !== undefined) {
			clearTimeout(this.#timer);
			this.#timer = undefined;
		}
	}

	/**
	 * Called from the AiDirector `$effect` on every relevant game change.
	 * Reads every reactive dependency up front (state, prompt, animation
	 * gate, generation, speed, nudge) so the effect re-runs on each of them,
	 * then schedules at most one pacing timer. Returns the effect cleanup.
	 */
	follow(game: GameStore): () => void {
		// Reactive reads — these subscriptions are what re-trigger the effect.
		const state = game.state;
		const prompt = game.prompt;
		const animations = game.animations;
		const generation = game.generation;
		const speed = this.speed;
		const nudge = this.#nudge;
		void prompt;
		void nudge;

		// A lifecycle change (start/quit/resume/load/victory) invalidates any
		// in-flight work: stale timers can never dispatch into a new match.
		if (generation !== this.#generation) {
			this.#generation = generation;
			this.#inFlight = false;
			this.#stalls = 0;
			this.#lastState = null;
		}
		if (state !== this.#lastState) {
			this.#lastState = state;
			this.#stalls = 0;
		}

		const settled = state !== null && state.phase === "playing" && animations === 0;
		if (!actorIsAi(game) || !settled || this.#inFlight || this.#stalls >= MAX_STALLS) {
			return () => this.cancel();
		}

		// Reduced motion wins: instant stepping, no pacing wait.
		const delay = prefersReducedMotion() ? 0 : DELAYS[speed];
		this.cancel();
		const generationAtSchedule = generation;
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			if (game.generation !== generationAtSchedule) return;
			this.#inFlight = true;
			this.aiBusy = true;
			try {
				this.#step(game);
			} finally {
				this.#inFlight = false;
				this.aiBusy = false;
			}
		}, delay);
		return () => this.cancel();
	}

	/** One AI action: pure decision → store verb → stall guard → reschedule. */
	#step(game: GameStore): void {
		const state = game.state;
		if (state === null || state.phase !== "playing") return;
		const beforeState = game.state;
		const beforePrompt = game.prompt;
		// Milestone 7: the actor is the bidder / recipient when a negotiation
		// is in flight — its profile drives the decision, not the flyer's.
		const actor = aiActorId(state);
		const decision = chooseAiAction(state, {
			profile: game.profileOf(actor),
			rng: Math.random,
			prompt: game.prompt,
		});
		dispatch(decision, game, actor);
		if (game.state === beforeState && game.prompt === beforePrompt) this.#stalls += 1;
		this.#nudge += 1;
	}
}

/** The browser singleton (mirrors the `game` / `graphics` singletons). */
export const ai = new AiController();
