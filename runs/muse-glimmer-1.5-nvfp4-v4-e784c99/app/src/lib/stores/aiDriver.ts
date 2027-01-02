import { type AiAction, chooseAiAction } from "$lib/engine/ai";
import type { GameState } from "$lib/engine/types";
import type { AiSpeed } from "./persistence";

/**
 * View-layer AI turn driver. Owns exactly one pending timer at a time and a
 * generation counter: `stop()` (reset / start / resume / destroy / game over)
 * bumps the generation and clears the timer, so no orphaned beat can fire
 * into a newer game. Each beat dispatches at most one `AiAction` through the
 * host's existing store transitions, then waits for flight animation before
 * continuing — humans can follow every AI action.
 */

export interface AiDriverHost {
	getGame(): GameState | null;
	isAnimating(): boolean;
	isBoard(): boolean;
	/** True when the current decision belongs to an AI (bidder during auctions). */
	isAiTurn(): boolean;
	getAiSpeed(): AiSpeed;
	isReducedMotion(): boolean;
	/** Dispatch one action via the host transitions; true when state changed. */
	dispatch(action: AiAction): boolean;
}

export const AI_BEAT_NORMAL_MS = 600;
export const AI_BEAT_FAST_MS = 240;

export class AiDriver {
	private timer: ReturnType<typeof setTimeout> | null = null;
	private generation = 0;
	private running = false;

	constructor(private readonly host: AiDriverHost) {}

	get isRunning(): boolean {
		return this.running;
	}

	/** (Re)enter the AI loop for the current game. */
	kick(): void {
		this.generation += 1;
		this.clearTimer();
		this.running = true;
		this.schedule(this.generation);
	}

	/** Cancel any pending beat permanently (until the next kick). */
	stop(): void {
		this.generation += 1;
		this.running = false;
		this.clearTimer();
	}

	/** Restart pacing after a speed toggle, only if the loop is live. */
	restart(): void {
		if (this.running) this.kick();
	}

	destroy(): void {
		this.stop();
	}

	private clearTimer(): void {
		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}

	private delayMs(): number {
		if (this.host.isReducedMotion()) return 0;
		return this.host.getAiSpeed() === "fast" ? AI_BEAT_FAST_MS : AI_BEAT_NORMAL_MS;
	}

	private schedule(generation: number): void {
		this.timer = setTimeout(() => {
			this.timer = null;
			this.beat(generation);
		}, this.delayMs());
	}

	private beat(generation: number): void {
		if (!this.running || generation !== this.generation) return;
		const game = this.host.getGame();
		if (!game || game.phase === "gameOver") {
			this.running = false;
			return;
		}
		// Help overlay (or any transient off-board screen) pauses the loop;
		// only stop()/null game/gameOver end it. Rescheduling here is what
		// lets an AI turn resume when the player returns to the board.
		if (!this.host.isBoard()) {
			this.schedule(generation);
			return;
		}
		// Wait out ship flight / dice tumble so decisions land readably.
		if (this.host.isAnimating()) {
			this.schedule(generation);
			return;
		}
		const action = chooseAiAction(game, Math.random);
		if (!action) {
			this.running = false;
			return;
		}
		let changed: boolean;
		try {
			changed = this.host.dispatch(action);
		} catch {
			changed = false;
		}
		if (!changed) {
			// Engine no-op: stop instead of looping on an illegal intent.
			this.running = false;
			return;
		}
		const next = this.host.getGame();
		if (!next || next.phase === "gameOver") {
			this.running = false;
			return;
		}
		if (!this.host.isBoard()) {
			this.schedule(generation);
			return;
		}
		// Auctions rotate bidders independently of the turn owner: keep the
		// loop alive while the current bidder (or turn owner) is an AI.
		if (!this.host.isAiTurn()) {
			this.running = false;
			return;
		}
		this.schedule(generation);
	}
}
