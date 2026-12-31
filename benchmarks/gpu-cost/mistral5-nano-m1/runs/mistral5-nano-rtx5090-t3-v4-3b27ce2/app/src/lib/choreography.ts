import { EARTH_INDEX } from "$lib/engine/types";

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 700;
export const FLYBY_MS = 650;
export const WARP_EXIT_MS = 180;
export const SPECIAL_OVERLAP_HOPS = 2;

export type SpecialEffect =
	| {
			type: "warp";
			playerId: string;
			from: 7 | 21;
			to: 7 | 21;
			nonce: number;
			approachMs: number;
			travelMs: number;
			duration: number;
			exitDelay: number;
	  }
	| {
			type: "capture";
			playerId: string;
			position: 14;
			nonce: number;
			approachMs: number;
			duration: number;
	  };

export type FlightSpecialInput =
	| { type: "warp"; from: 7 | 21; to: 7 | 21 }
	| { type: "capture"; position: 14 };

export interface FlightMotion {
	readonly playerId: string;
	readonly nonce: number;
	readonly startPosition: number;
	readonly path: readonly number[];
	readonly finalPosition: number;
	readonly special: SpecialEffect | null;
	readonly specialStart: number;
	/** Total movement time after the dice, including arrival or the special beat. */
	readonly duration: number;
}

export interface FlightPlanInput {
	readonly playerId: string;
	readonly nonce: number;
	readonly startPosition: number;
	readonly finalPosition: number;
	readonly path: readonly number[];
	readonly special: FlightSpecialInput | null;
}

/**
 * The last two ordinary approach hops are part of a special beat. Warp time is
 * approach + travel + exit: the ship holds at the paired dock while the exit
 * shockwave plays. This keeps a 12-hop warp within 3.2s without shortening any
 * individual tile hop.
 */
export function planFlight(input: FlightPlanInput): FlightMotion {
	const specialStart = input.special ? Math.max(0, input.path.length - SPECIAL_OVERLAP_HOPS) : -1;
	const approachMs = input.special ? (input.path.length - specialStart) * HOP_MS : 0;
	const specialDuration =
		input.special?.type === "warp" ? WARP_MS : input.special?.type === "capture" ? CAPTURE_MS : 0;
	let special: SpecialEffect | null = null;
	if (input.special?.type === "warp") {
		const travelMs = Math.max(1, specialDuration - approachMs - WARP_EXIT_MS);
		special = {
			...input.special,
			playerId: input.playerId,
			nonce: input.nonce,
			approachMs,
			travelMs,
			duration: specialDuration,
			exitDelay: approachMs + travelMs,
		};
	} else if (input.special?.type === "capture") {
		special = {
			...input.special,
			playerId: input.playerId,
			nonce: input.nonce,
			approachMs,
			duration: specialDuration,
		};
	}
	return {
		playerId: input.playerId,
		nonce: input.nonce,
		startPosition: input.startPosition,
		path: input.path,
		finalPosition: input.finalPosition,
		special,
		specialStart,
		duration: input.special
			? specialStart * HOP_MS + specialDuration
			: input.path.length * HOP_MS + ARRIVAL_MS,
	};
}

/** Delay after the approach hops at which a warp crosses Earth. */
export function warpFlybyDelay(
	warpPath: readonly number[],
	special: SpecialEffect | null,
): number | null {
	if (special?.type !== "warp") return null;
	const earthIndex = warpPath.indexOf(EARTH_INDEX);
	if (earthIndex < 0 || warpPath.length === 0) return null;
	return Math.round((special.travelMs * (earthIndex + 1)) / warpPath.length);
}

/** A small cancellable timer queue. Resolving cancelled waits lets callers exit cleanly. */
export class ChoreographyQueue {
	private generation = 0;
	private waits = new Map<ReturnType<typeof setTimeout>, (completed: boolean) => void>();

	cancel(): void {
		this.generation += 1;
		for (const [timer, resolve] of this.waits) {
			clearTimeout(timer);
			resolve(false);
		}
		this.waits.clear();
	}

	isCurrent(generation: number): boolean {
		return generation === this.generation;
	}

	delay(milliseconds: number): Promise<boolean> {
		const generation = this.generation;
		if (milliseconds <= 0) return Promise.resolve(this.isCurrent(generation));
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.waits.delete(timer);
				resolve(this.isCurrent(generation));
			}, milliseconds);
			this.waits.set(timer, resolve);
		});
	}
}
