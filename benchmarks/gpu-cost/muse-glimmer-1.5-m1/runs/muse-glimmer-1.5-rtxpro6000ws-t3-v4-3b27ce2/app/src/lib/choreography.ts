import type { LastMove } from "$lib/engine/types";

/** Timing budget (DESIGN-BRIEF §5), reconciled so the worst case (12 hops + warp) stays ≤ 3.2s. */
export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 140;
export const HOP_MS = 165;
export const WARP_MS = 330;
export const CAPTURE_MS = 280;
export const ARRIVAL_MS = 170;

export function worstCaseTurnMs(): number {
	return DICE_TUMBLE_MS + DICE_SETTLE_MS + 12 * HOP_MS + WARP_MS;
}

/** CSS rotation that brings the given face (1–6) to the front. Opposites sum to 7. */
export function faceRotation(face: number): string {
	switch (face) {
		case 2:
			return "rotateX(-90deg)";
		case 3:
			return "rotateY(-90deg)";
		case 4:
			return "rotateY(90deg)";
		case 5:
			return "rotateX(90deg)";
		case 6:
			return "rotateX(180deg)";
		default:
			return "rotateX(0deg) rotateY(0deg)";
	}
}

export function isWarpJump(from: number, to: number): boolean {
	return (to - from + 28) % 28 !== 1;
}

/** Delay before displaying `path[i]` given the previous display position. */
export function stepDelayMs(prev: number | null, next: number): number {
	if (prev === null) return 0;
	if (isWarpJump(prev, next)) return WARP_MS;
	return HOP_MS;
}

export function trailingBeatMs(lastMove: LastMove): number {
	if (lastMove.trapped && !lastMove.stayedInBlackHole) return CAPTURE_MS;
	if (lastMove.path.length === 0) return 0;
	return ARRIVAL_MS;
}
