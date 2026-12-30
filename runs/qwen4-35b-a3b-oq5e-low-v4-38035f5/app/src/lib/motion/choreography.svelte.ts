/**
 * View-layer choreography director (docs/DESIGN-BRIEF.md §5 pacing spec).
 *
 * The engine settles synchronously; this class animates toward the settled state in
 * staged beats: 3D dice tumble → tile-by-tile ship flight (Z-lift/bank hops) →
 * wormhole warp / black-hole capture set-pieces, with the Earth flyby badge running
 * concurrently. All pacing math lives in the pure ./turn-timing module (unit-tested);
 * worst-case single-turn choreography stays ≤ 3.2s in both graphics modes.
 *
 * Interrupt safety: every run carries a generation id; cancel() clears all timers and
 * resolves pending waits, so rapid input, New Game, or unmount never orphan a timer.
 * prefers-reduced-motion collapses every beat to instant 0ms state updates.
 */

import { SvelteSet } from "svelte/reactivity";
import { play as playSfx } from "$lib/audio/sfx";
import type { TurnEvents, TurnResult } from "$lib/engine/types";
import { EARTH_INDEX } from "$lib/engine/types";
import { graphics, REDUCED_MOTION_QUERY } from "$lib/motion/graphics.svelte";
import { planTurnTiming, type TurnTiming } from "$lib/motion/turn-timing";

export type ChoreoPhase = "idle" | "dice" | "flight" | "warp" | "capture";

export class Choreographer {
	phase = $state<ChoreoPhase>("idle");
	settled = $state(true);
	dice1 = $state(0);
	dice2 = $state(0);
	diceRolling = $state(false);
	diceTumbleMs = $state(0);
	rollTotal = $state(0);
	rollVisible = $state(false);
	/** Player index currently in flight (null when idle). */
	flightPlayer = $state<number | null>(null);
	/** Tile currently occupied by the in-flight ship (null when idle). */
	flightTile = $state<number | null>(null);
	/** Previous tile — brief ion thruster trail glow. */
	trailTile = $state<number | null>(null);
	warp = $state<{ from: number; to: number } | null>(null);
	warpStreak = $state(false);
	captureFlare = $state(false);
	grantFlash = $state(false);
	reduced = $state(false);
	/** M5: the run currently animating with Enhanced Visuals treatments. */
	enhanced = $state(false);

	private runId = 0;
	private timers = new SvelteSet<ReturnType<typeof setTimeout>>();
	private pending: (() => void) | null = null;
	private mq: MediaQueryList | null = null;

	/** Cleanly cancel any in-flight run and snap visuals to idle (no orphan timers). */
	cancel(): void {
		this.runId += 1;
		for (const timer of this.timers) {
			clearTimeout(timer);
		}
		this.timers.clear();
		const resolve = this.pending;
		this.pending = null;
		resolve?.();
		this.resetVisuals();
	}

	private resetVisuals(): void {
		this.phase = "idle";
		this.settled = true;
		this.diceRolling = false;
		this.dice1 = 0;
		this.dice2 = 0;
		this.rollTotal = 0;
		this.rollVisible = false;
		this.flightPlayer = null;
		this.flightTile = null;
		this.trailTile = null;
		this.warp = null;
		this.warpStreak = false;
		this.captureFlare = false;
		this.grantFlash = false;
		this.enhanced = false;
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

	private wait(ms: number): Promise<void> {
		if (this.reduced || ms <= 0) {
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

	/** Fire `fn` after `ms` (tracked for cancellation); concurrent beats only. */
	private later(ms: number, fn: () => void, my: number): void {
		if (this.reduced) {
			return;
		}
		const timer = setTimeout(() => {
			this.timers.delete(timer);
			if (my === this.runId) {
				fn();
			}
		}, ms);
		this.timers.add(timer);
	}

	private dead(my: number): boolean {
		return my !== this.runId;
	}

	/** Play the staged beats for a settled turn result. */
	play(result: TurnResult): void {
		this.ensureMotionPreference();
		this.cancel();
		const my = this.runId;
		// M5: Enhanced Visuals stretches the special set-pieces toward the spec-band
		// ceilings (pure turn-timing caps them inside the 3.2s turn ceiling).
		this.enhanced = !this.reduced && graphics.effective === "enhanced";
		const plan = planTurnTiming(result.events, this.enhanced);
		this.diceTumbleMs = this.reduced ? 0 : plan.tumbleMs;
		void this.run(my, result.events, plan);
	}

	private async run(my: number, events: TurnEvents, plan: TurnTiming): Promise<void> {
		this.settled = false;

		// Beat 1 — 3D dice tumble + settle hold (audio plays even under reduced motion:
		// sound is not motion — deliberate M4 call, docs/DESIGN-BRIEF §7).
		playSfx("dice-tumble");
		this.dice1 = events.roll.dice[0];
		this.dice2 = events.roll.dice[1];
		this.rollTotal = events.roll.total;
		this.rollVisible = false;
		this.diceRolling = !this.reduced;
		this.phase = "dice";
		await this.wait(plan.tumbleMs);
		if (this.dead(my)) {
			return;
		}
		this.diceRolling = false;
		this.rollVisible = true;
		playSfx("dice-lock");
		await this.wait(plan.holdMs);
		if (this.dead(my)) {
			return;
		}

		// Beat 2 — tile-by-tile ship flight (never a teleport).
		if (events.path.length > 0) {
			this.phase = "flight";
			this.flightPlayer = events.playerIndex;
			let step = 0;
			for (const tile of events.path) {
				this.trailTile = this.flightTile;
				this.flightTile = tile;
				playSfx("step", step);
				step += 1;
				if (tile === EARTH_INDEX && events.passedEarth && !this.grantFlash) {
					this.grantFlash = true;
					playSfx("credit");
					this.later(
						plan.grantBadgeMs,
						() => {
							this.grantFlash = false;
						},
						my,
					);
				}
				await this.wait(plan.hopMs);
				if (this.dead(my)) {
					return;
				}
			}
		}

		// Beat 3 — wormhole warp or black-hole capture set-piece.
		if (events.warp) {
			this.phase = "warp";
			playSfx("warp");
			this.warp = events.warp;
			this.warpStreak = !this.reduced;
			await this.wait(plan.warpStreakMs);
			if (this.dead(my)) {
				return;
			}
			this.flightTile = events.warp.to;
			this.trailTile = null;
			this.warpStreak = false;
			await this.wait(plan.specialMs - plan.warpStreakMs);
			if (this.dead(my)) {
				return;
			}
			this.warp = null;
		} else if (events.trapped) {
			this.phase = "capture";
			playSfx("blackhole");
			this.captureFlare = !this.reduced;
			await this.wait(plan.specialMs);
			if (this.dead(my)) {
				return;
			}
			this.captureFlare = false;
		}

		// Arrival beat — let the player read the settled space before control returns.
		this.flightTile = events.landed;
		await this.wait(plan.arrivalMs);
		if (this.dead(my)) {
			return;
		}
		this.phase = "idle";
		this.flightPlayer = null;
		this.flightTile = null;
		this.trailTile = null;
		this.settled = true;
	}
}
