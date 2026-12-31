/**
 * View-layer choreography director: plays a `TurnPlan` as staged beats toward
 * already-settled engine state. DOM-adjacent (timers only — element animation
 * lives in the components), fully interruptible via an AbortSignal, and never
 * used under `prefers-reduced-motion` (the caller skips straight to settled
 * state there).
 */

import type { DiceRoll } from "$lib/engine/types";

import { PACE, type TurnPlan } from "./timing";

export interface ChoreographyHooks {
	onDiceTumble(roll: DiceRoll): void;
	onDiceSettled(roll: DiceRoll): void;
	onStep(playerId: number, tile: number, stepIndex: number, totalSteps: number): void;
	/** Portal/accretion flare opens one hop before landing (overlapped beat). */
	onSpecialFlareOpen(plan: TurnPlan): void;
	onWarpEnter(playerId: number, from: number): void;
	onWarpExit(playerId: number, to: number): void;
	onCaptureSpiral(playerId: number): void;
	onEarthGrant(playerId: number): void;
	onArrival(playerId: number, space: number): void;
	onFinished(): void;
}

export interface DirectorOptions {
	readonly signal: AbortSignal;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted || ms <= 0) {
			resolve();
			return;
		}
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		function onAbort(): void {
			clearTimeout(timer);
			resolve();
		}
		signal.addEventListener("abort", onAbort, { once: true });
	});
}

/**
 * Plays the full turn sequence. Returns early (silently) when the signal
 * aborts — the caller's `finally` block owns UI reset, so no beat leaks.
 */
export async function playTurn(
	plan: TurnPlan,
	hooks: ChoreographyHooks,
	{ signal }: DirectorOptions,
): Promise<void> {
	const alive = (): boolean => !signal.aborted;

	// — Beat 1: 3D dice tumble + settle hold (hold overlaps the first hop). —
	hooks.onDiceTumble(plan.roll);
	await sleep(PACE.diceTumbleMs, signal);
	if (!alive()) return;
	hooks.onDiceSettled(plan.roll);

	// — Beat 2: tile-by-tile ship flight. —
	const steps = plan.path.length;
	const special = plan.warp !== null || plan.capture;
	for (let i = 0; i < steps; i += 1) {
		const tile = plan.path[i];
		if (tile === undefined || !alive()) return;
		if (i === steps - 1 && special) {
			hooks.onSpecialFlareOpen(plan);
		}
		hooks.onStep(plan.playerId, tile, i, steps);
		await sleep(plan.hopMs, signal);
		if (!alive()) return;
	}

	if (steps === 0) {
		// Trapped ship held position — dice beat was the whole turn.
		hooks.onFinished();
		return;
	}

	// — Beat 3/4: special landing set-pieces (flare already opened one hop early). —
	if (plan.warp) {
		await sleep(120, signal);
		if (!alive()) return;
		hooks.onWarpEnter(plan.playerId, plan.warp.from);
		await sleep(280, signal);
		if (!alive()) return;
		hooks.onWarpExit(plan.playerId, plan.warp.to);
		if (plan.earthGrant) {
			hooks.onEarthGrant(plan.playerId);
		}
		await sleep(PACE.warpBeatMs - 160 - 120 - 280, signal);
		if (!alive()) return;
		hooks.onArrival(plan.playerId, plan.destination);
	} else if (plan.capture) {
		hooks.onCaptureSpiral(plan.playerId);
		await sleep(PACE.captureBeatMs - 160, signal);
		if (!alive()) return;
		hooks.onArrival(plan.playerId, plan.destination);
	} else {
		if (plan.earthGrant) {
			hooks.onEarthGrant(plan.playerId);
		}
		await sleep(PACE.arrivalBeatMs, signal);
		if (!alive()) return;
		hooks.onArrival(plan.playerId, plan.destination);
	}

	hooks.onFinished();
}
