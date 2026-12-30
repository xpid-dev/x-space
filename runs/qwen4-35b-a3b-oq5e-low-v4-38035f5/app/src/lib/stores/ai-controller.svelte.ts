/**
 * View-layer AI turn controller (docs/7-milestone-ai-opponents.md §3).
 *
 * Drives autonomous AI Pilot turns over the pure engine with deliberate, readable
 * pacing (see ./turn-timing aiBeatMs): every beat re-validates the live state before
 * acting, so a mid-turn New Game, Resume, or screen switch can never orphan a timer
 * or double-execute a transition. Mirrors the Choreographer's generation-id + tracked
 * timer pattern: cancel() clears every handle, resolves pending waits, and the running
 * loop exits at its next checkpoint. `prefers-reduced-motion` collapses the decision
 * pauses to 0ms (instant stepping — still one state transition per beat).
 *
 * Human input safety: while `aiActive` the GameStore guards roll/decision/end-turn
 * calls, so clicks on the bridge can never corrupt an executing AI turn.
 */
import { type AiAction, type AiSeatConfig, decideAiAction, decideAiAuction } from "$lib/engine/ai";
import type { GameState, Rng } from "$lib/engine/types";
import { REDUCED_MOTION_QUERY } from "$lib/motion/graphics-core";
import { aiBeatMs } from "$lib/motion/turn-timing";
import { type AiSpeed, loadAiSpeed, saveAiSpeed } from "$lib/stores/persistence";

/** The narrow slice of the GameStore the controller drives (structural — no circular
 * import; GameStore implements this by passing `this` to attach()). */
export interface AiTurnHost {
	/** Live match state (null when no match is running). */
	aiState(): GameState | null;
	/** True when the choreography director reports the arrival beat settled. */
	aiSettled(): boolean;
	/** Per-seat controller/profile config (index-aligned to players). */
	seatConfigs(): readonly AiSeatConfig[];
	/** The AI decision stream (null ⇒ ambient tie-breaks on Math.random). */
	aiRngStream(): Rng | null;
	/** Execute one decided action through the store's unguarded transitions. */
	aiExecute(action: AiAction): void;
}

/** Poll interval while waiting for choreography to settle (one frame-ish). */
const SETTLE_POLL_MS = 48;

class AiController {
	/** True while an AI Pilot holds the bridge — human input is locked. */
	aiActive = $state(false);
	/** Persisted pacing preference (x-space.ai-speed.v1). */
	speed = $state<AiSpeed>("normal");
	/** Live `prefers-reduced-motion` state (shared MQ query with the Choreographer). */
	reduced = $state(false);

	private host: AiTurnHost | null = null;
	private runId = 0;
	private running = false;
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private pending: (() => void) | null = null;
	private mq: MediaQueryList | null = null;

	constructor() {
		// SSR-safe: loadAiSpeed guards on `typeof window`.
		this.speed = loadAiSpeed();
	}

	/** Bind the driving host (called once by the GameStore) and start listening. */
	attach(host: AiTurnHost): void {
		this.host = host;
		this.ensureMotionPreference();
	}

	/** Persist + apply a pacing preference; the live loop picks it up next beat. */
	setSpeed(speed: AiSpeed): void {
		this.speed = speed;
		saveAiSpeed(speed);
	}

	toggleSpeed(): void {
		this.setSpeed(this.speed === "normal" ? "fast" : "normal");
	}

	/** Cancel every queued beat and hand control back (New Game / Resume / reset). */
	cancel(): void {
		this.runId += 1;
		for (const timer of this.timers) {
			clearTimeout(timer);
		}
		this.timers.clear();
		const resolve = this.pending;
		this.pending = null;
		resolve?.();
		this.running = false;
		this.aiActive = false;
	}

	/** True when the given state's current seat is an AI Pilot. */
	private isAiTurn(state: GameState): boolean {
		const seat = this.host?.seatConfigs()[state.currentPlayerIndex];
		return seat?.controller === "ai";
	}

	/** M7: true when the acting Orbital Auction bidder is an AI Pilot (auctions run
	 * across seats — any solvent bidder may act, not just the landing commander). */
	private isAuctionAiTurn(state: GameState): boolean {
		const auction = state.auction;
		if (auction === null) {
			return false;
		}
		const seat = this.host?.seatConfigs()[auction.toActId];
		return seat?.controller === "ai";
	}

	/**
	 * Called by the GameStore after every transition and screen change. Starts the
	 * driving loop when — and only when — the current seat is an AI Pilot or the
	 * acting auction bidder is an AI Pilot, and no loop is live. The loop re-checks
	 * liveness every beat, so stale calls are no-ops.
	 */
	notify(): void {
		const host = this.host;
		if (host === null || this.running) {
			return;
		}
		const state = host.aiState();
		if (
			state === null ||
			state.winnerId !== null ||
			(!this.isAiTurn(state) && !this.isAuctionAiTurn(state))
		) {
			return;
		}
		void this.run(++this.runId);
	}

	private ensureMotionPreference(): void {
		if (this.mq || typeof window === "undefined") {
			return;
		}
		this.mq = window.matchMedia(REDUCED_MOTION_QUERY);
		this.reduced = this.mq.matches;
		this.mq.addEventListener("change", this.onMotionPreference);
	}

	private onMotionPreference = (event: MediaQueryListEvent): void => {
		this.reduced = event.matches;
	};

	private dead(my: number): boolean {
		return my !== this.runId;
	}

	/** Tracked wait — resolved early by cancel() so no timer survives a reset. */
	private wait(ms: number, my: number): Promise<void> {
		if (this.dead(my) || ms <= 0) {
			return Promise.resolve();
		}
		return new Promise<void>((resolve) => {
			const timer = setTimeout(() => {
				this.timers.delete(timer);
				this.pending = null;
				resolve();
			}, ms);
			this.timers.add(timer);
			this.pending = () => {
				this.timers.delete(timer);
				resolve();
			};
		});
	}

	private async run(my: number): Promise<void> {
		this.running = true;
		this.aiActive = true;
		try {
			for (;;) {
				if (this.dead(my)) {
					return;
				}
				const host = this.host;
				const state = host?.aiState() ?? null;
				if (host === null || state === null || state.winnerId !== null) {
					// Match over or teardown.
					return;
				}
				// M7: an active auction outranks the turn loop — the acting bidder
				// (any solvent seat) decides; hand the gavel to a human bidder.
				const auction = state.auction;
				const auctionSeat = auction === null ? undefined : host.seatConfigs()[auction.toActId];
				const auctionIsAi = auction !== null && auctionSeat?.controller === "ai";
				if (!auctionIsAi && !this.isAiTurn(state)) {
					// Handoff: human bridge (and human auction gavel), or no AI work.
					return;
				}
				if (!host.aiSettled()) {
					await this.wait(SETTLE_POLL_MS, my);
					continue;
				}
				if (auction !== null) {
					if (!auctionIsAi) {
						return; // human bidder holds the gavel
					}
					// auctionIsAi true ⇒ auctionSeat is defined (narrowed via the alias).
					const action = decideAiAuction(state, auctionSeat.profile);
					if (action === null) {
						return;
					}
					host.aiExecute(action);
				} else {
					const seat = host.seatConfigs()[state.currentPlayerIndex];
					const action = decideAiAction(
						state,
						seat?.profile ?? "conservative",
						host.aiRngStream() ?? Math.random,
					);
					if (action === null) {
						return;
					}
					host.aiExecute(action);
				}
				if (this.dead(my)) {
					return;
				}
				const beat = aiBeatMs(this.speed, this.reduced);
				if (beat > 0) {
					await this.wait(beat, my);
				}
			}
		} finally {
			if (my === this.runId) {
				this.running = false;
				this.aiActive = false;
			}
		}
	}
}

export const aiController = new AiController();
