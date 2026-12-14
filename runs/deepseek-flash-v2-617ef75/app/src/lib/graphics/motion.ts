/**
 * Pure timing helpers for ship movement on the board. Shared by the baseline
 * Classic HUD animation and the Enhanced Visuals staged movement so both paths
 * agree on warp weighting and duration bounds.
 */
import { WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "$lib/engine/board";
import type { MoveSummary } from "$lib/engine/types";

export interface MoveTiming {
	readonly weights: readonly number[];
	readonly totalWeight: number;
	readonly duration: number;
	readonly warpStepIndex: number | null;
	readonly warpFrom: number | null;
	readonly warpTo: number | null;
}

type MoveShape = Pick<MoveSummary, "from" | "to" | "path" | "warp">;

export function warpEndpoints(move: Pick<MoveSummary, "warp">): {
	from: number | null;
	to: number | null;
} {
	if (move.warp === "alpha") {
		return { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX };
	}
	if (move.warp === "beta") {
		return { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX };
	}
	return { from: null, to: null };
}

export function computeMoveTiming(move: MoveShape, enhanced = false): MoveTiming {
	const { from: warpFrom, to: warpTo } = warpEndpoints(move);
	const warpWeight = enhanced ? 3.2 : 2.8;
	const stepWeight = enhanced ? 82 : 72;
	const maxDuration = enhanced ? 1280 : 1150;
	const minDuration = enhanced ? 240 : 220;

	const weights: number[] = [];
	let warpStepIndex: number | null = null;
	for (let i = 0; i < move.path.length; i++) {
		const previous = i === 0 ? move.from : (move.path[i - 1] ?? move.from);
		const current = move.path[i] ?? move.to;
		const isWarp =
			warpFrom !== null && warpTo !== null && previous === warpFrom && current === warpTo;
		if (isWarp) warpStepIndex = i;
		weights.push(isWarp ? warpWeight : 1);
	}
	const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
	const duration = Math.min(maxDuration, Math.max(minDuration, totalWeight * stepWeight));
	return {
		weights,
		totalWeight,
		duration,
		warpStepIndex,
		warpFrom,
		warpTo,
	};
}
