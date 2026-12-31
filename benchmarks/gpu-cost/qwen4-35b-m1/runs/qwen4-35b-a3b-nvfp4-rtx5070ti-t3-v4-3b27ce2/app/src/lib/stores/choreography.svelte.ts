/**
 * View-layer choreography director (Svelte 5 runes store).
 *
 * The engine settles synchronously; this store plays staged 3D beats toward
 * the settled state: dice tumble → tile-by-tile flight → wormhole warp /
 * Black Hole capture set-pieces → arrival. Fully interruptible: `cancel()`
 * wakes pending delays, bumps the generation counter (every beat re-checks
 * it), and clears all tracked timers — zero orphaned timers on reset or
 * unmount. `prefers-reduced-motion` collapses every beat to an instant
 * state update.
 */
import { computeFlightTiming, MOTION } from "$lib/components/board/motion";
import type { Player } from "$lib/engine/types";

export type ChoreoPhase = "idle" | "dice" | "flight" | "warp" | "capture";

export interface TurnPlan {
	playerId: number;
	dice: [number, number];
	/** Tiles to hop through in order (empty = no movement this turn). */
	path: readonly number[];
	/** Wormhole set-piece: entry tile → exit tile. */
	warp: { from: number; to: number } | null;
	/** True when this turn ends with a Black Hole capture. */
	captured: boolean;
	/** Earth grant amount for the flyby badge (0 = no grant). */
	grant: number;
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

class ChoreographyStore {
	phase = $state<ChoreoPhase>("idle");
	rolling = $state(false);
	dice = $state<[number, number] | null>(null);
	/** Visual tile per player (mid-flight this differs from the engine pos). */
	viewPos = $state<Record<number, number>>({});
	hopMs = $state<number>(MOTION.hopMaxMs);
	/** Increments per hop so tile pulse animations replay. */
	hopNonce = $state(0);
	warpingPlayerId = $state<number | null>(null);
	warp = $state<{ from: number; to: number } | null>(null);
	/** Exit-tile shockwave marker, cleared shortly after the warp beat. */
	warpArrival = $state<{ playerId: number; tile: number; nonce: number } | null>(null);
	capturedPlayerId = $state<number | null>(null);
	/** Earth flyby badge marker (nonce-keyed so consecutive grants replay). */
	grant = $state<{ playerId: number; amount: number; nonce: number } | null>(null);

	private generation = 0;
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private wakeups: (() => void)[] = [];
	private warpArrivalNonce = 0;
	private grantNonce = 0;

	get settled(): boolean {
		return this.phase === "idle" && !this.rolling;
	}

	/** Jump every token to its engine position with no animation. */
	snapTo(players: readonly Player[]): void {
		this.cancel();
		const next: Record<number, number> = {};
		for (const player of players) {
			next[player.id] = player.pos;
		}
		this.viewPos = next;
		this.dice = null;
	}

	/** Abort all queued beats; pending awaits resolve so callers can unwind. */
	cancel(): void {
		this.generation += 1;
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
		const pending = this.wakeups;
		this.wakeups = [];
		for (const wake of pending) wake();
		this.phase = "idle";
		this.rolling = false;
		this.warpingPlayerId = null;
		this.warp = null;
		this.capturedPlayerId = null;
		this.warpArrival = null;
		this.grant = null;
	}

	private delay(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.timers.delete(timer);
				this.wakeups = this.wakeups.filter((wake) => wake !== resolve);
				resolve();
			}, ms);
			this.timers.add(timer);
			this.wakeups.push(resolve);
		});
	}

	private fireAndForget(ms: number): void {
		const timer = setTimeout(() => this.timers.delete(timer), ms);
		this.timers.add(timer);
	}

	async playTurn(plan: TurnPlan): Promise<void> {
		if (prefersReducedMotion()) {
			this.dice = [plan.dice[0], plan.dice[1]];
			const finalTile = plan.warp
				? plan.warp.to
				: plan.path.length > 0
					? plan.path[plan.path.length - 1]
					: this.viewPos[plan.playerId];
			if (finalTile !== undefined) {
				this.viewPos = { ...this.viewPos, [plan.playerId]: finalTile };
			}
			this.phase = "idle";
			this.rolling = false;
			return;
		}

		const gen = this.generation;
		const timing = computeFlightTiming(Math.max(plan.path.length, 1), plan.warp !== null);
		this.hopMs = timing.hopMs;
		this.dice = [plan.dice[0], plan.dice[1]];

		// Beat 1 — 3D dice tumble + settle hold.
		this.phase = "dice";
		this.rolling = true;
		await this.delay(MOTION.diceTumbleMs);
		if (this.generation !== gen) return;
		this.rolling = false;
		await this.delay(MOTION.diceHoldMs);
		if (this.generation !== gen) return;

		// Beat 2 — tile-by-tile ship flight with Z-lift/banking per hop.
		this.phase = "flight";
		for (const tile of plan.path) {
			this.hopNonce += 1;
			this.viewPos = { ...this.viewPos, [plan.playerId]: tile };
			await this.delay(this.hopMs);
			if (this.generation !== gen) return;
		}

		// Earth flyby badge runs concurrently with the arrival beat.
		if (plan.grant > 0) {
			this.grantNonce += 1;
			this.grant = { playerId: plan.playerId, amount: plan.grant, nonce: this.grantNonce };
			this.fireAndForget(MOTION.grantMs + 120);
		}

		// Beat 3 — wormhole warp set-piece (additive; ceiling-exempt).
		if (plan.warp) {
			this.phase = "warp";
			this.warpingPlayerId = plan.playerId;
			this.warp = plan.warp;
			await this.delay(MOTION.warpMs);
			if (this.generation !== gen) return;
			this.viewPos = { ...this.viewPos, [plan.playerId]: plan.warp.to };
			this.warpArrivalNonce += 1;
			this.warpArrival = {
				playerId: plan.playerId,
				tile: plan.warp.to,
				nonce: this.warpArrivalNonce,
			};
			this.fireAndForget(600);
			this.warpingPlayerId = null;
			this.warp = null;
		}

		// Beat 4 — Black Hole capture spiral (additive; ceiling-exempt).
		if (plan.captured) {
			this.phase = "capture";
			this.capturedPlayerId = plan.playerId;
			await this.delay(MOTION.captureMs);
			if (this.generation !== gen) return;
			this.capturedPlayerId = null;
		}

		// Arrival beat — brief landing pulse before the turn hands over.
		this.phase = "idle";
		if (plan.path.length > 0) {
			await this.delay(MOTION.arrivalMs);
			if (this.generation !== gen) return;
		}
	}
}

export const choreography = new ChoreographyStore();
