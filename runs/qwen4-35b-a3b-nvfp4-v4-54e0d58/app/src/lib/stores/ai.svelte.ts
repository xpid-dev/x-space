import { type AiAction, chooseAiAction } from "$lib/engine/ai";
import { auctionCursorPlayer } from "$lib/engine/auction";
import type { PlayerState } from "$lib/engine/types";
import { auction as auctionStore } from "./auction.svelte";
import { game } from "./game.svelte";
import { graphics } from "./graphics.svelte";
import { type AiSpeedId, loadAiSpeed, writeAiSpeed } from "./persistence";

export type { AiSpeedId };

/** Readable spectator pacing (docs/7-milestone-ai-opponents.md §3). */
export const AI_STEP_NORMAL_MS = 900;
export const AI_STEP_FAST_MS = 350;

/**
 * View-layer AI turn controller: drives AI seats through the GameStore's
 * public actions only (never the engine directly), over the pure decision
 * engine in engine/ai.ts.
 *
 * Step-loop contract (pinned by ai.spec.ts + ai controller tests):
 * - `sync()` is the BoardScreen effect entry point; it engages the driver
 *   while an AI seat is up OR an Orbital Auction cursor sits on an AI seat
 *   (M7: auctions outlive the turn that opened them). Effect cleanup calls
 *   `stop()`, so seat changes, auction changes, and unmounts always cancel
 *   pending steps (leak-free).
 * - The timer callback SELF-RESCHEDULES after every action: multi-step turns
 *   (build chains, liquidation, reveal → prompt → end-turn) keep pacing
 *   without depending on store markers re-firing the effect. Exactly one
 *   handle is ever pending (`schedule` guards), and a generation token drops
 *   stale callbacks after any stop/re-engage.
 * - `prefers-reduced-motion` steps instantly (0 ms); Normal/Fast pace the
 *   steps otherwise. Speed changes re-pace a pending step immediately.
 */
class AiTurnController {
	/** Persisted pacing preference (shared `xspace-prefs` record, M6 field). */
	speed = $state<AiSpeedId>("normal");
	/** True while the driver is engaged on an AI seat. */
	busy = $state(false);
	/** Seat id currently being driven (diagnostics + HUD indicator). */
	activeSeatId = $state<string | null>(null);

	private handle: ReturnType<typeof setTimeout> | null = null;
	private generation = 0;
	private rng: () => number = Math.random;

	constructor() {
		// Lenient read (defaults "normal"); typeof-guarded, so Node stays safe.
		this.speed = loadAiSpeed();
	}

	/**
	 * True while the active seat is an AI pilot mid-turn — or an Orbital
	 * Auction cursor sits on an AI seat (M7). Seat-based (not timer-based),
	 * so human controls lock for the whole AI turn with no gap between steps.
	 */
	get acting(): boolean {
		if (game.screen !== "board" || game.gameOver) return false;
		const bidder = this.drivenBidder();
		if (bidder) return bidder.controller === "ai";
		return game.active?.controller === "ai";
	}

	get stepDelayMs(): number {
		if (graphics.reduceMotion) return 0;
		return this.speed === "fast" ? AI_STEP_FAST_MS : AI_STEP_NORMAL_MS;
	}

	/** Effect entry point: engage the driver when an AI seat (or auction cursor) is up. */
	sync(): void {
		if (!this.shouldDrive()) return;
		this.busy = true;
		const bidder = this.drivenBidder();
		this.activeSeatId = bidder?.id ?? game.active?.id ?? null;
		this.schedule();
	}

	setSpeed(speed: AiSpeedId): void {
		this.speed = speed;
		writeAiSpeed(speed);
		// Re-pace a pending step so the toggle is felt immediately.
		if (this.handle !== null) {
			this.cancel();
			if (this.shouldDrive()) this.schedule();
		}
	}

	toggleSpeed(): void {
		this.setSpeed(this.speed === "fast" ? "normal" : "fast");
	}

	/** Teardown (effect cleanup / unmount): kill the loop for good. */
	stop(): void {
		this.generation += 1;
		this.cancel();
		this.busy = false;
		this.activeSeatId = null;
	}

	/**
	 * The seat the driver acts for right now: the auction cursor bidder when
	 * an auction is live (M7 — auctions outlive the opening turn), otherwise
	 * the active seat. Null when no auction is running.
	 */
	private drivenBidder(): PlayerState | null {
		const auction = game.auction;
		const state = game.state;
		if (!auction || !state) return null;
		return auctionCursorPlayer(state, auction);
	}

	private shouldDrive(): boolean {
		if (game.screen !== "board" || game.gameOver) return false;
		const bidder = this.drivenBidder();
		if (bidder) return bidder.controller === "ai" && !bidder.bankrupt;
		const active = game.active;
		return active !== null && active.controller === "ai" && !active.bankrupt;
	}

	private cancel(): void {
		if (this.handle !== null) {
			clearTimeout(this.handle);
			this.handle = null;
		}
	}

	/** True while a step is queued (diagnostics: leak-free teardown checks). */
	get pendingStep(): boolean {
		return this.handle !== null;
	}

	private schedule(): void {
		if (this.handle !== null) return; // exactly one pending handle
		const generation = this.generation;
		this.handle = setTimeout(() => {
			this.handle = null;
			if (generation !== this.generation) return; // stale generation
			this.runStep();
		}, this.stepDelayMs);
	}

	/** One decision + one store action, then self-reschedule until the turn ends. */
	private runStep(): void {
		if (!this.shouldDrive()) {
			this.finish();
			return;
		}
		// Card reveal is presentation-only: dismiss it without consulting the
		// decision engine (the landing prompt underneath appears next step).
		if (game.cardReveal !== null) {
			game.dismissCard();
			this.continueLoop();
			return;
		}
		const state = game.state;
		if (!state) {
			this.finish();
			return;
		}
		const action = chooseAiAction(
			{ state, decision: game.decision, hasRolled: game.hasRolled },
			this.rng,
		);
		const before = this.fingerprint();
		this.execute(action);
		if (this.fingerprint() === before) {
			// Defensive: the store refused the action (ai.ts mirrors the store
			// guards, so this should be unreachable). Break any retry loop.
			this.stop();
			return;
		}
		this.continueLoop();
	}

	private continueLoop(): void {
		if (this.shouldDrive()) this.schedule();
		else this.finish();
	}

	private finish(): void {
		this.cancel();
		this.busy = false;
		this.activeSeatId = null;
	}

	/**
	 * Cheap observability fingerprint of the turn: every legal store action
	 * moves at least one component (credits, cursor, turn count, prompt,
	 * reveal, debt). Identical fingerprints mean the action was a no-op.
	 */
	private fingerprint(): string {
		const state = game.state;
		if (!state) return "none";
		const seats = state.players
			.map((p) => `${p.credits}:${p.inBlackHole ? 1 : 0}:${p.bankrupt ? 1 : 0}`)
			.join(",");
		return [
			state.currentPlayerIndex,
			state.turnCount,
			state.winnerId ?? "-",
			game.hasRolled,
			game.decision?.kind ?? "-",
			game.cardReveal !== null,
			game.pendingDebt?.amount ?? "-",
			game.auction
				? `${game.auction.spaceIndex}:${game.auction.cursor}:${game.auction.currentBid}:${game.auction.highBidderId ?? "-"}:${game.auction.dropped.length}`
				: "-",
			seats,
			Object.keys(state.ownership).length,
		].join("|");
	}

	private execute(action: AiAction): void {
		switch (action.kind) {
			case "roll":
				game.roll();
				break;
			case "buy":
				game.buy();
				break;
			case "pass-buy":
				game.pass();
				break;
			case "build":
				game.build(action.structure);
				break;
			case "skip-upgrade":
				game.skipUpgrade();
				break;
			case "takeover-accept":
				game.acceptTakeover();
				break;
			case "takeover-decline":
				game.passTakeover();
				break;
			case "escape-thrusters":
				game.useThrusters();
				break;
			case "escape-fuel":
				game.payFuel();
				break;
			case "sell":
				game.sell(action.spaceIndex);
				break;
			case "mortgage":
				game.mortgage(action.spaceIndex);
				break;
			case "redeem":
				game.redeem(action.spaceIndex);
				break;
			case "bankrupt":
				game.bankrupt();
				break;
			case "auction-bid":
				auctionStore.bid(action.amount);
				break;
			case "auction-drop":
				auctionStore.drop();
				break;
			case "end-turn":
				game.endTurn();
				break;
		}
	}
}

export const aiTurn = new AiTurnController();
