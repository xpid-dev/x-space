import { BOARD_SIZE } from "$lib/engine/board";
import type { RollEvent } from "$lib/engine/types";

/**
 * Choreography budget (DESIGN-BRIEF §5). Normal flights keep the 160-220ms
 * hop floor; when a warp/black-hole beat is also present the hop duration
 * compresses (down to 100ms) so the worst case stays <= 3200ms — the warp
 * set-piece itself is the readable beat in that case. Dice tumble + settle
 * (880ms) and arrival (200ms) are always within their §5 ranges. Earth
 * flyby runs concurrently with the flight and adds no time.
 */
export const MAX_TURN_MS = 3200;
export const DICE_TUMBLE_MS = 700;
export const DICE_SETTLE_MS = 180;
export const ARRIVAL_MS = 200;
export const WARP_MS = 850;
export const BLACK_HOLE_MS = 800;
export const HOP_MIN_MS = 160;
export const HOP_MAX_MS = 220;
export const HOP_COMPRESSED_MIN_MS = 100;

export type ChoreoStep =
	| { kind: "dice"; durationMs: number }
	| { kind: "hop"; durationMs: number; position: number }
	| { kind: "warp"; durationMs: number; from: number; to: number }
	| { kind: "black-hole"; durationMs: number; position: number }
	| { kind: "arrival"; durationMs: number; position: number };

export interface ChoreoPlan {
	steps: ChoreoStep[];
	totalMs: number;
	/** Display positions after each step (dice step keeps `from`). */
}

export function planChoreography(event: RollEvent, reducedMotion = false): ChoreoPlan {
	if (reducedMotion) {
		return {
			steps: [{ kind: "arrival", durationMs: 0, position: event.finalPosition }],
			totalMs: 0,
		};
	}
	const hasSpecial = event.warpedFrom !== null || event.trapped;
	const specialMs = event.warpedFrom !== null ? WARP_MS : event.trapped ? BLACK_HOLE_MS : 0;
	// Hops always walk `from` -> `landedOn` tile by tile, including a fresh
	// capture on 14 (the black-hole step then plays the arrival beat). A
	// failed trapped roll has from === landedOn === 14, so stepCount is
	// already 0 there — no special suppression needed or wanted.
	const hopCount = stepCount(event.from, event.landedOn);
	const budget = MAX_TURN_MS - DICE_TUMBLE_MS - DICE_SETTLE_MS - ARRIVAL_MS - specialMs;
	const hopMs =
		hopCount === 0
			? HOP_MIN_MS
			: Math.max(
					hasSpecial ? HOP_COMPRESSED_MIN_MS : HOP_MIN_MS,
					Math.min(HOP_MAX_MS, Math.floor(budget / hopCount)),
				);
	const steps: ChoreoStep[] = [{ kind: "dice", durationMs: DICE_TUMBLE_MS + DICE_SETTLE_MS }];
	let pos = event.from;
	for (let n = 0; n < hopCount; n++) {
		pos = (pos + 1) % BOARD_SIZE;
		steps.push({ kind: "hop", durationMs: hopMs, position: pos });
	}
	if (event.warpedFrom !== null) {
		steps.push({
			kind: "warp",
			durationMs: WARP_MS,
			from: event.warpedFrom,
			to: event.finalPosition,
		});
	} else if (event.trapped) {
		steps.push({ kind: "black-hole", durationMs: BLACK_HOLE_MS, position: event.landedOn });
	}
	steps.push({ kind: "arrival", durationMs: ARRIVAL_MS, position: event.finalPosition });
	return { steps, totalMs: steps.reduce((sum, s) => sum + s.durationMs, 0) };
}

function stepCount(from: number, to: number): number {
	return (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

/** Display position produced by a step (dice keeps the pre-step position). */
export function stepDisplayPosition(step: ChoreoStep, current: number): number {
	switch (step.kind) {
		case "dice":
			return current;
		case "hop":
		case "black-hole":
		case "arrival":
			return step.position;
		case "warp":
			return step.to;
	}
}

export interface DirectorCallbacks {
	onStep: (step: ChoreoStep) => void;
	onDone: () => void;
}

/**
 * Timer-based sequence runner with an epoch counter: starting a new plan or
 * calling cancel() invalidates every pending timer of the previous run, so
 * New Game / unmount / rapid input never leaves orphaned animations.
 * Reduced-motion plans (totalMs 0) complete synchronously.
 */
export class ChoreographyDirector {
	private epoch = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;

	start(plan: ChoreoPlan, callbacks: DirectorCallbacks): void {
		this.cancel();
		const epoch = ++this.epoch;
		if (plan.totalMs === 0 || plan.steps.length === 0) {
			for (const step of plan.steps) callbacks.onStep(step);
			callbacks.onDone();
			return;
		}
		let i = 0;
		const playNext = (): void => {
			if (epoch !== this.epoch) return;
			const step = plan.steps[i];
			if (!step) {
				callbacks.onDone();
				return;
			}
			callbacks.onStep(step);
			i++;
			this.timer = setTimeout(playNext, step.durationMs);
		};
		playNext();
	}

	cancel(): void {
		this.epoch++;
		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}
}
