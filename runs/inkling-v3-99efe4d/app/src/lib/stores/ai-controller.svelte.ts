/**
 * AI turn controller — the View-layer driver for AI Pilot seats.
 *
 * Reads the deterministic decisions from the engine's pure AI layer
 * (decideAiAction) and dispatches each one through the game store's
 * canonical transitions (never through engine internals), so AI seats
 * play exactly like human seats. Pacing is readable (delay per action,
 * reduced-motion instant), persisted via the AI Speed toggle, and torn
 * down on match reset / unmount — no leaked timers.
 *
 * One action per tick. Match state is only read inside async timer
 * callbacks (never synchronously from the controller's entry points), so
 * the loop's callers — the +page $effect — never re-run on every store
 * transition. That effect is the ONLY thing that starts the loop; every
 * tick afterwards is self-scheduled from the callback.
 *
 * The loop is guarded twice: the per-tick seat/winner checks stop an
 * obsolete loop, and a per-turn action cap rejects a runaway turn
 * instead of spinning forever (mirrors the headless sim's 96-iteration
 * guard). A failed transition is handled explicitly: declines are
 * recorded in the decision memory so the next decision cannot revisit
 * the same invalid action.
 */

import {
	type AiAction,
	type AiMemory,
	anchorAiMemory,
	decideAiAction,
	freshAiMemory,
	isAnchored,
} from "$lib/engine/ai";
import { aiSpeedStore } from "./ai-speed.svelte";
import { gameStore } from "./game.svelte";

/**
 * Per-turn action cap — a diagnostic bound for a runaway turn (a hung
 * AI), mirroring the headless sim's guard. Not a game rule: legitimate
 * turns need a handful of actions.
 */
const MAX_TURN_ACTIONS = 96;

class AiController {
	/** Per-turn decision memory — reset on a fresh turn or on reset/unmount. */
	#memory: AiMemory = freshAiMemory();
	#timer: ReturnType<typeof setTimeout> | null = null;
	#generation = 0;
	/** Actions dispatched in the current turn (reset on a fresh anchor). */
	#turnActions = 0;

	/**
	 * Begin (or re-begin) the loop. Call whenever the match should keep
	 * going. Reads no match state synchronously — the caller subscribes
	 * to the controller, never to the store.
	 */
	start(): void {
		this.#stopTimer();
		this.#schedule();
	}

	/** Tear the loop down — reset memory and cancel any pending timer. */
	stop(): void {
		this.#stopTimer();
		this.#memory = freshAiMemory();
		this.#turnActions = 0;
	}

	#stopTimer(): void {
		this.#generation += 1;
		if (this.#timer !== null) {
			clearTimeout(this.#timer);
			this.#timer = null;
		}
	}

	#schedule(): void {
		const generation = this.#generation;
		this.#timer = setTimeout(() => {
			if (generation !== this.#generation) return;
			this.#step();
		}, aiSpeedStore.stepDelay);
	}

	#step(): void {
		this.#timer = null;

		const state = gameStore.state;
		if (gameStore.phase !== "playing" || !state) return;
		if (state.winnerIndex !== null) return;
		const seat = gameStore.seats[state.currentPlayerIndex];
		if (seat?.kind !== "ai") return;

		// A fresh anchor = a fresh turn/move — reset the memory and the
		// per-turn action counter together (mirrors the sim's fresh start).
		if (!isAnchored(state, this.#memory)) {
			this.#memory = freshAiMemory();
			this.#turnActions = 0;
		}

		const action = decideAiAction(state, seat, this.#memory);
		if (!action) return;

		this.#dispatch(action);

		this.#turnActions += 1;
		if (this.#turnActions > MAX_TURN_ACTIONS) {
			// Diagnostic guard — mirrors settleAiTurn's cap — for a runaway turn.
			console.warn(
				`[ai-controller] turn exceeded the per-turn action cap (${MAX_TURN_ACTIONS}) — stopping the loop`,
			);
			this.#stopTimer();
			this.#memory = freshAiMemory();
			this.#turnActions = 0;
			return;
		}

		this.#schedule();
	}

	/**
	 * Dispatch one decision through the store's canonical transitions.
	 * A transition that the engine rejects (no state change) is treated as
	 * a decline so the next decision cannot revisit the same invalid action;
	 * skip actions are memory-only declines by construction.
	 */
	#dispatch(action: AiAction): void {
		switch (action.type) {
			case "roll": {
				gameStore.roll();
				const rolled = gameStore.state;
				if (rolled) this.#memory = anchorAiMemory(rolled);
				break;
			}
			case "dismissCard":
				gameStore.dismissCard();
				break;
			case "thrusters":
				if (!gameStore.useEscapeThrusters()) this.#endInvalid();
				break;
			case "payFuel":
				if (!gameStore.payFuel()) this.#endInvalid();
				break;
			case "buy":
				if (!gameStore.buyLastSpace()) this.#memory.buyDeclined = true;
				break;
			case "skipBuy":
				this.#memory.buyDeclined = true;
				break;
			case "upgrade":
				if (!gameStore.upgradeLastSpace("auto")) this.#memory.upgradeSkipped = true;
				break;
			case "skipUpgrade":
				this.#memory.upgradeSkipped = true;
				break;
			case "takeover":
				if (!gameStore.takeoverLastSpace()) this.#memory.takeoverDeclined = true;
				break;
			case "skipTakeover":
				this.#memory.takeoverDeclined = true;
				break;
			case "settle": {
				const outcome = gameStore.settleLanding(false);
				this.#memory.rentPaid = outcome === "paid";
				break;
			}
			case "sellUpgrades":
				if (!gameStore.sellAllUpgradesAt(action.index)) this.#endInvalid();
				break;
			case "mortgage":
				if (!gameStore.mortgageAt(action.index)) this.#endInvalid();
				break;
			case "bankrupt":
				if (!gameStore.declareBankruptcy()) this.#endInvalid();
				break;
			case "endTurn":
				gameStore.endTurn();
				break;
		}
	}

	/**
	 * A write transition the engine rejected cannot be represented as a
	 * decline (the decision memory has no flag for it) — end the turn, the
	 * same bail-out a human takes when an action cannot apply. The turn is
	 * guaranteed not to have advanced (a rejected transition is a no-op), so
	 * ending it cannot skip a game state the engine already moved past.
	 */
	#endInvalid(): void {
		console.warn("[ai-controller] transition rejected by the engine — ending the turn");
		gameStore.endTurn();
	}
}

export const aiController = new AiController();
