import type { MoveRecord } from "$lib/engine/types";

/**
 * Pinned choreography timing (DESIGN-BRIEF §5, reconciled with the ≤3.2s
 * worst-case ceiling). Standard roll: 650 + 120 + 12*180 + 200 = 3130ms.
 * Warp variant (warp leg replaces a hop): 550 + 90 + 12*150 + 600 + 160 = 3200ms.
 * Black Hole variant: 600 + 100 + 12*150 + 500 + 160 = 3160ms.
 */
export const DICE_MS = 650;
export const DICE_SETTLE_MS = 120;
export const HOP_MS = 180;
export const ARRIVAL_MS = 200;
export const WARP_MS = 750;
export const BLACK_HOLE_MS = 800;
export const MAX_TURN_MS = 3200;

export interface ChoreographyPlan {
	diceMs: number;
	diceSettleMs: number;
	hopMs: number;
	arrivalMs: number;
	warpMs: number;
	blackHoleMs: number;
	totalMs: number;
}

export function planFor(record: MoveRecord): ChoreographyPlan {
	const hasWarp = record.warp !== null;
	const hasHops = record.path.length > 0;
	let diceMs = DICE_MS;
	let diceSettleMs = DICE_SETTLE_MS;
	let hopMs = HOP_MS;
	let warpMs = WARP_MS;
	let arrivalMs = hasHops ? ARRIVAL_MS : 0;
	let blackHoleMs = 0;
	if (hasWarp) {
		// The warp leg replaces one hop; compress the other beats to stay ≤3.2s.
		diceMs = 550;
		diceSettleMs = 90;
		hopMs = 150;
		warpMs = 600;
		arrivalMs = 160;
	} else if (record.trapped) {
		diceMs = 600;
		diceSettleMs = 100;
		hopMs = 150;
		arrivalMs = 160;
		blackHoleMs = 500;
	}
	// The final path element of a warp is the warp leg itself, not a hop.
	const hopCount = record.path.length - (hasWarp ? 1 : 0);
	const totalMs =
		diceMs + diceSettleMs + hopCount * hopMs + (hasWarp ? warpMs : 0) + blackHoleMs + arrivalMs;
	return { diceMs, diceSettleMs, hopMs, arrivalMs, warpMs, blackHoleMs, totalMs };
}

/**
 * Timer-based choreography director. The engine has already settled; this
 * animates a separate display-position map through the recorded path.
 * Generation counter cancels all queued beats on reset/unmount.
 */
export class ChoreographyDirector {
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private generation = 0;

	cancel(): void {
		this.generation += 1;
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
	}

	private schedule(fn: () => void, delay: number): void {
		const id = setTimeout(() => {
			this.timers.delete(id);
			fn();
		}, delay);
		this.timers.add(id);
	}

	/**
	 * Plays the record. `onStep` receives each display position in order,
	 * `onDone` fires when the choreography settles (or immediately under
	 * reduced motion, where every beat collapses to 0ms).
	 */
	play(
		record: MoveRecord,
		reducedMotion: boolean,
		onStep: (position: number) => void,
		onDone: () => void,
	): void {
		this.cancel();
		const generation = this.generation;
		if (reducedMotion || record.path.length === 0) {
			if (record.path.length > 0) onStep(record.to);
			onDone();
			return;
		}
		const plan = planFor(record);
		let elapsed = plan.diceMs + plan.diceSettleMs;
		const warpAt = record.warp !== null ? record.path.length - 1 : -1;
		record.path.forEach((position, index) => {
			// The warp leg is the *next* step after the entry tile, so the
			// gap before it costs warpMs (not a hop). Advancing by the kind
			// of the following step makes the destination actually wait.
			const delay = elapsed;
			elapsed += index + 1 === warpAt ? plan.warpMs : plan.hopMs;
			this.schedule(() => {
				if (this.generation !== generation) return;
				onStep(position);
				if (index === record.path.length - 1) {
					const doneDelay = plan.arrivalMs + plan.blackHoleMs;
					this.schedule(() => {
						if (this.generation !== generation) return;
						onDone();
					}, doneDelay);
				}
			}, delay);
		});
	}
}
