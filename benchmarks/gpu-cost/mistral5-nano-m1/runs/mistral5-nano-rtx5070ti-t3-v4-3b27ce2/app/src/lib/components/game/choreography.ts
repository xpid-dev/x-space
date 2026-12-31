import type { MovementReceipt } from "$lib/engine/types";

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const STEP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const WARP_EXIT_MS = 180;
export const CAPTURE_MS = 700;
export const EARTH_MS = 600;
export const TURN_INPUT_LOCK_MS = 250;
export const MAX_TURN_MS = 3200;

export type EffectKind = "warp" | "capture" | "earth";
export type WarpEffectPhase = "traverse" | "exit";

export interface ChoreographyEffect {
	readonly kind: EffectKind;
	readonly from: number;
	readonly to: number;
	readonly phase?: WarpEffectPhase;
}

export type ChoreographyEventKind =
	| "dice"
	| "dice-reveal"
	| "step"
	| "warp"
	| "warp-step"
	| "warp-exit"
	| "capture"
	| "earth"
	| "arrival";

export interface ChoreographyEvent {
	readonly kind: ChoreographyEventKind;
	readonly at: number;
	readonly duration: number;
	readonly position?: number;
}

export interface ChoreographyPlan {
	readonly events: readonly ChoreographyEvent[];
	readonly movementEnd: number;
	readonly settledAt: number;
}

interface PendingWait {
	readonly timer: ReturnType<typeof setTimeout>;
	readonly resolve: () => void;
}

/**
 * Warp is a continuous streak, not a sequence of 160ms hops. When Beta's warp
 * crosses Earth, ease through the entry side quickly so the full 600ms flyby
 * still finishes inside the 750ms warp set-piece.
 */
export function warpStepDurations(
	path: readonly number[],
	earthIndex: number | null,
): readonly number[] {
	if (path.length === 0) return [];
	if (earthIndex === null || earthIndex < 0 || earthIndex >= path.length) {
		return path.map(() => WARP_MS / path.length);
	}
	const leadSteps = earthIndex + 1;
	const leadDuration = WARP_MS - EARTH_MS;
	const remainingSteps = path.length - leadSteps;
	return path.map((_, index) =>
		index < leadSteps
			? leadDuration / leadSteps
			: (WARP_MS - leadDuration) / Math.max(1, remainingSteps),
	);
}

/**
 * Pure view-layer timing contract. The dice result locks when the tumble ends;
 * its settle hold and 180ms transform transition finish before flight starts.
 */
export function planChoreography(receipt: MovementReceipt, withDice: boolean): ChoreographyPlan {
	const events: ChoreographyEvent[] = [];
	const flightStart = withDice ? DICE_TUMBLE_MS + DICE_SETTLE_MS : 0;
	let cursor = flightStart;
	let earthStarted = false;

	if (withDice) {
		events.push({ kind: "dice", at: 0, duration: DICE_TUMBLE_MS });
		events.push({
			kind: "dice-reveal",
			at: DICE_TUMBLE_MS,
			duration: DICE_SETTLE_MS,
		});
	}

	const earthAt = (at: number): void => {
		if (receipt.earthGrant <= 0 || earthStarted) return;
		earthStarted = true;
		events.push({ kind: "earth", at, duration: EARTH_MS, position: 0 });
	};

	for (let index = 0; index < receipt.path.length; index += 1) {
		const position = receipt.path[index];
		if (position === undefined) continue;
		const isLast = index === receipt.path.length - 1;
		const warp = receipt.warp;
		events.push({ kind: "step", at: cursor, duration: STEP_MS, position });
		if (position === 0) earthAt(cursor);
		if (receipt.captured && isLast) {
			events.push({ kind: "capture", at: cursor, duration: CAPTURE_MS, position });
		}
		if (isLast && warp !== null) {
			const warpAt = cursor + STEP_MS;
			events.push({ kind: "warp", at: warpAt, duration: WARP_MS, position: warp.from });
			const earthIndex =
				receipt.earthGrant > 0 && !receipt.path.includes(0) ? warp.path.indexOf(0) : -1;
			const durations = warpStepDurations(warp.path, earthIndex >= 0 ? earthIndex : null);
			const warpEnd = warpAt + WARP_MS;
			let warpCursor = warpAt;
			for (let warpIndex = 0; warpIndex < durations.length; warpIndex += 1) {
				const duration = durations[warpIndex];
				const warpPosition = warp.path[warpIndex];
				if (duration === undefined || warpPosition === undefined) continue;
				warpCursor += duration;
				const stepAt = warpIndex === durations.length - 1 ? warpEnd : warpCursor;
				warpCursor = stepAt;
				events.push({
					kind: "warp-step",
					at: stepAt,
					duration: 0,
					position: warpPosition,
				});
				if (warpIndex === earthIndex) earthAt(stepAt);
			}
			events.push({
				kind: "warp-exit",
				at: warpEnd,
				duration: WARP_EXIT_MS,
				position: warp.to,
			});
			cursor = warpEnd;
			break;
		}
		cursor += STEP_MS;
	}

	if (!receipt.warp) {
		events.push({ kind: "arrival", at: cursor, duration: ARRIVAL_MS });
		cursor += ARRIVAL_MS;
	}

	const settledAt = events.reduce(
		(latest, event) => Math.max(latest, event.at + event.duration),
		Math.max(cursor, withDice ? DICE_TUMBLE_MS + DICE_SETTLE_MS : 0),
	);
	return { events, movementEnd: cursor, settledAt };
}

/** Cancels both timers and their promise continuations on reset or unmount. */
export class ChoreographyQueue {
	private generation = 0;
	private nextWait = 0;
	private readonly waits = new Map<number, PendingWait>();

	async wait(duration: number): Promise<boolean> {
		const generation = this.generation;
		if (duration <= 0) return generation === this.generation;
		await new Promise<void>((resolve) => {
			const id = ++this.nextWait;
			const timer = setTimeout(() => {
				this.waits.delete(id);
				resolve();
			}, duration);
			this.waits.set(id, { timer, resolve });
		});
		return generation === this.generation;
	}

	cancel(): void {
		this.generation += 1;
		for (const { timer, resolve } of this.waits.values()) {
			clearTimeout(timer);
			resolve();
		}
		this.waits.clear();
	}
}
