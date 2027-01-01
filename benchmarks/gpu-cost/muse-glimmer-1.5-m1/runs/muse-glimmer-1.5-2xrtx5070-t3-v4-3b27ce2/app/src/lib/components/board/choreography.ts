import type { RollResult } from "$lib/engine/types";

/**
 * Pure choreography planning (no DOM/matchMedia here — the caller injects
 * reducedMotion). Budget: dice 650ms + settle 150ms, steps 180ms (160ms when
 * a warp/capture follows), warp/capture 420ms replacing the 150ms arrival
 * beat. Worst case 12 tiles + warp = 650+150+1920+420 = 3140ms <= 3200ms.
 */
export const DICE_MS = 650;
export const SETTLE_MS = 150;
export const STEP_MS = 180;
export const FAST_STEP_MS = 160;
export const WARP_MS = 420;
export const ARRIVAL_MS = 150;

export type ChoreographyBeat =
	| { type: "dice"; durationMs: number }
	| { type: "step"; to: number; durationMs: number }
	| { type: "warp"; from: number; to: number; durationMs: number }
	| { type: "capture"; durationMs: number }
	| { type: "arrival"; durationMs: number };

export function planChoreography(
	result: RollResult,
	reducedMotion: boolean,
): { beats: ChoreographyBeat[]; totalMs: number } {
	if (reducedMotion) return { beats: [], totalMs: 0 };
	const hasSpecial = result.warped !== null || result.trapped;
	const stepMs = hasSpecial ? FAST_STEP_MS : STEP_MS;
	const beats: ChoreographyBeat[] = [{ type: "dice", durationMs: DICE_MS }];
	for (const to of result.path) beats.push({ type: "step", to, durationMs: stepMs });
	if (result.warped) {
		beats.push({
			type: "warp",
			from: result.warped.from,
			to: result.warped.to,
			durationMs: WARP_MS,
		});
	} else if (result.trapped) {
		beats.push({ type: "capture", durationMs: WARP_MS });
	} else if (result.path.length > 0) {
		beats.push({ type: "arrival", durationMs: ARRIVAL_MS });
	}
	return { beats, totalMs: beats.reduce((sum, b) => sum + b.durationMs, 0) };
}

/** Container rotation that brings `face` to the front. Opposite faces sum to 7. */
export function dieFaceTransform(face: number): { rotateX: number; rotateY: number } {
	switch (face) {
		case 1:
			return { rotateX: 0, rotateY: 0 };
		case 2:
			return { rotateX: 90, rotateY: 0 };
		case 3:
			return { rotateX: 0, rotateY: -90 };
		case 4:
			return { rotateX: 0, rotateY: 90 };
		case 5:
			return { rotateX: -90, rotateY: 0 };
		case 6:
			return { rotateX: 0, rotateY: 180 };
		default:
			throw new RangeError(`Invalid die face: ${face}`);
	}
}

/** Element transform placing `face` on the cube (inverse of dieFaceTransform). */
export function dieFacePlacement(face: number): { rotateX: number; rotateY: number } {
	switch (face) {
		case 1:
			return { rotateX: 0, rotateY: 0 };
		case 2:
			return { rotateX: -90, rotateY: 0 };
		case 3:
			return { rotateX: 0, rotateY: 90 };
		case 4:
			return { rotateX: 0, rotateY: -90 };
		case 5:
			return { rotateX: 90, rotateY: 0 };
		case 6:
			return { rotateX: 0, rotateY: 180 };
		default:
			throw new RangeError(`Invalid die face: ${face}`);
	}
}

/**
 * Generation guard for one-shot transient UI state (e.g. the Earth-flyby
 * badge). A scheduled clear must only act if its token is still the latest
 * claim: coupling expiry to a broader run token lets a newer action
 * invalidate the pending clear and latch the state on forever. Claim a
 * token before scheduling; clear only when `isCurrent(token)`.
 */
export function createExpiryGuard() {
	let generation = 0;
	return {
		claim(): number {
			return ++generation;
		},
		isCurrent(token: number): boolean {
			return token === generation;
		},
		invalidate(): void {
			generation += 1;
		},
	};
}

/** Perimeter geometry: index -> {col,row} in an 8x8 track (row 0 = top). */
export function tileGridPosition(index: number): { col: number; row: number } {
	if (index < 0 || index > 27) throw new RangeError(`Invalid space index: ${index}`);
	if (index <= 7) return { col: 7 - index, row: 7 }; // bottom, right->left
	if (index <= 14) return { col: 0, row: 14 - index }; // left, bottom->top
	if (index <= 21) return { col: index - 14, row: 0 }; // top, left->right
	return { col: 7, row: index - 21 }; // right, top->bottom
}
