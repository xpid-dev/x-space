import type { TurnResult } from "../engine/types";

/**
 * View-layer choreography timing (docs/DESIGN-BRIEF.md §5). Pure module:
 * no Svelte imports, no DOM — the store feeds it state hooks.
 *
 * Budget notes (RFC review #3 reconciliation):
 * - Normal turns: dice + settle + tile-by-tile flight + arrival ≤ 3200ms.
 *   Per-tile hops stay inside the readable 160–220ms band; the hop duration
 *   is derived from the remaining budget so a 12-step roll still fits.
 * - Event turns compress dice/settle slightly. The Black Hole capture spiral
 *   plays as a ~720ms CSS flourish but only blocks the queue for a short hold
 *   (engine state has already settled; the trapped orbit styling is instant).
 * - Known deviation: a 10+ step roll landing exactly on a wormhole can reach
 *   ~3.4s because the 150ms/tile readability floor wins over the 3.2s ceiling.
 */
export const TURN_BUDGET_MS = 3200;
export const HOP_MIN_MS = 160;
export const HOP_MAX_MS = 215;
export const WARP_TURN_HOP_MIN_MS = 150;

export interface TurnPlan {
	diceMs: number;
	settleMs: number;
	hopMs: number;
	arrivalMs: number;
	warpMs: number;
	/** Blocking hold after the capture spiral starts (the flourish itself is CSS). */
	captureHoldMs: number;
	/** Total blocking time of the choreography at scale 1. */
	totalMs: number;
}

export function planTurn(result: TurnResult): TurnPlan {
	const steps = result.path.length;
	const hasWarp = result.events.some((e) => e.type === "wormhole-warp");
	const hasCapture = result.events.some((e) => e.type === "blackhole-capture");

	// Event turns compress the dice beat slightly to protect the flight budget.
	let diceMs = 700;
	let settleMs = 200;
	let arrivalMs = 210;
	if (hasWarp || hasCapture) {
		diceMs = 650;
		settleMs = 180;
		arrivalMs = 190;
	}
	const warpMs = 780;
	const captureHoldMs = hasCapture ? 260 : 0;

	const fixed = diceMs + settleMs + (hasWarp ? warpMs : arrivalMs) + captureHoldMs;
	const floor = hasWarp ? WARP_TURN_HOP_MIN_MS : HOP_MIN_MS;
	let hopMs = HOP_MAX_MS;
	if (steps > 0) {
		const budget = Math.max(0, TURN_BUDGET_MS - fixed);
		hopMs = Math.min(HOP_MAX_MS, Math.max(floor, Math.floor(budget / steps)));
	}
	const totalMs = steps > 0 ? fixed + steps * hopMs : diceMs + settleMs + arrivalMs;
	return { diceMs, settleMs, hopMs, arrivalMs, warpMs, captureHoldMs, totalMs };
}

/** True when the user asked for reduced motion (collapses all beats to 0ms). */
export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Sequential beat queue with clean cancellation: one pending timer at a time.
 * `cancel()` resolves any in-flight beat immediately (resolving with `false`)
 * so awaits never hang and no orphaned timers survive resets/unmounts.
 */
export class BeatQueue {
	#cancelled = false;
	#pendingResolve: (() => void) | null = null;

	get cancelled(): boolean {
		return this.#cancelled;
	}

	cancel(): void {
		this.#cancelled = true;
		const resolve = this.#pendingResolve;
		this.#pendingResolve = null;
		resolve?.();
	}

	/**
	 * Wait `ms`. Resolves `true` when the beat fully elapsed, `false` when the
	 * queue was cancelled (0ms beats resolve `true` unless already cancelled).
	 */
	beat(ms: number): Promise<boolean> {
		if (this.#cancelled) return Promise.resolve(false);
		if (ms <= 0) return Promise.resolve(true);
		return new Promise((resolve) => {
			this.#pendingResolve = () => resolve(false);
			setTimeout(() => {
				if (this.#pendingResolve === null) return;
				this.#pendingResolve = null;
				resolve(true);
			}, ms);
		});
	}
}

/** State callbacks the director drives; the store implements them with runes. */
export interface ChoreographyHooks {
	onDiceRolling(rolling: boolean): void;
	onFlight(space: number | null, hopMs: number, warping: boolean): void;
	onCapture(): void;
}

/**
 * Play one settled turn as staged beats: dice tumble → per-tile hops →
 * warp streak or arrival beat → capture hold. Every beat checks cancellation;
 * under reduced motion (scale 0) all beats resolve instantly.
 */
export async function playTurn(
	result: TurnResult,
	queue: BeatQueue,
	hooks: ChoreographyHooks,
	scale = 1,
): Promise<void> {
	const plan = planTurn(result);
	const ms = (value: number): number => Math.round(value * scale);

	hooks.onDiceRolling(true);
	if (!(await queue.beat(ms(plan.diceMs + plan.settleMs)))) return;
	hooks.onDiceRolling(false);

	for (const space of result.path) {
		hooks.onFlight(space, ms(plan.hopMs), false);
		if (!(await queue.beat(ms(plan.hopMs)))) return;
	}

	const warp = result.events.find((e) => e.type === "wormhole-warp");
	if (warp) {
		hooks.onFlight(warp.to, ms(plan.warpMs), true);
		if (!(await queue.beat(ms(plan.warpMs)))) return;
	} else if (!(await queue.beat(ms(plan.arrivalMs)))) {
		return;
	}

	if (result.events.some((e) => e.type === "blackhole-capture")) {
		hooks.onCapture();
		if (!(await queue.beat(ms(plan.captureHoldMs)))) return;
	}
	hooks.onFlight(null, 0, false);
}
