/**
 * Pinned choreography timings (DESIGN-BRIEF §5, blocking beats only).
 * Worst case: 650 (dice) + 180 (settle) + 12×160 (steps) + 180 (arrival)
 * = 2.93s ≤ 3.2s. Warp (850ms) / capture (800ms) FX are non-blocking
 * overlays that start on final landing and do not gate input.
 */
export const CHOREO = {
	diceTumbleMs: 650,
	diceSettleMs: 180,
	stepMs: 160,
	arrivalMs: 180,
	warpFxMs: 850,
	captureFxMs: 800,
} as const;

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Cube face → rotation that brings that face to the front. */
export const DICE_FACE_ROTATIONS: Record<number, string> = {
	1: "rotateX(0deg) rotateY(0deg)",
	2: "rotateX(-90deg) rotateY(0deg)",
	3: "rotateX(0deg) rotateY(-90deg)",
	4: "rotateX(0deg) rotateY(90deg)",
	5: "rotateX(90deg) rotateY(0deg)",
	6: "rotateX(0deg) rotateY(180deg)",
};

export interface DiceQueueHook {
	setDiceQueue: (dice: readonly (readonly [number, number])[]) => void;
}

declare global {
	interface Window {
		__XSPACE_TEST__?: DiceQueueHook;
	}
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs `steps` sequentially, awaiting `delayMs` between steps. Returns
 * false if `isCancelled` becomes true (generation counter in the caller).
 */
export async function runSteps(
	steps: readonly (() => void)[],
	delayMs: number,
	isCancelled: () => boolean,
): Promise<boolean> {
	for (const step of steps) {
		if (isCancelled()) return false;
		step();
		await sleep(delayMs);
	}
	return !isCancelled();
}
