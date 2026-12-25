import { EARTH_INDEX } from "$lib/engine/board";
import type { MoveResult } from "$lib/engine/types";

export interface Point {
	x: number;
	y: number;
}

export interface TokenSize {
	width: number;
	height: number;
}

export interface TokenGeometry {
	centers: Record<string, Point>;
	sizes: Record<number, TokenSize>;
}

export interface MoveTiming {
	durationMs: number;
	steps: number;
	/** Time the ship reaches the pre-warp landing (equals duration when no warp). */
	travelMs: number;
	/** Time the hyperspace jump begins, or null for ordinary moves. */
	warpMs: number | null;
	arrivalMs: number;
	earthMs: number;
	stepMs: number;
}

export interface TrailStop {
	transform: string;
	delayMs: number;
	durationMs: number;
}

export interface MoveAnimationPlan {
	frames: Keyframe[];
	durationMs: number;
	timing: MoveTiming;
	trail: TrailStop[];
}

export const SLOT_COUNT = 4;

export const NO_MOVE_TIMING: MoveTiming = {
	durationMs: 0,
	steps: 0,
	travelMs: 0,
	warpMs: null,
	arrivalMs: 0,
	earthMs: 0,
	stepMs: 0,
};

export function centerKey(space: number, slot: number): string {
	return `${space}:${slot}`;
}

export function tokenTransformFor(
	playerId: number,
	space: number,
	geometry: TokenGeometry,
	scale = "",
): string | null {
	const center = geometry.centers[centerKey(space, playerId)];
	const size = geometry.sizes[playerId];
	if (!center || !size) return null;
	const x = center.x - size.width / 2;
	const y = center.y - size.height / 2;
	const extra = scale ? ` ${scale}` : "";
	return `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)${extra}`;
}

/**
 * Shared timeline used by both the token WAAPI animation and event effects.
 * Keeping one timing source prevents cue/arrival drift.
 */
export function buildMoveTiming(move: MoveResult, enhanced: boolean): MoveTiming {
	const steps = Math.max(1, move.steps.length);
	const earthStep = move.steps.indexOf(EARTH_INDEX);
	if (!move.warp) {
		const durationMs = enhanced
			? Math.min(1500, Math.max(360, steps * 104))
			: Math.min(1250, Math.max(300, steps * 92));
		const stepMs = durationMs / steps;
		const earthMs = move.earthGrants > 0 && earthStep >= 0 ? (earthStep + 1) * stepMs : durationMs;
		return {
			durationMs,
			steps,
			travelMs: durationMs,
			warpMs: null,
			arrivalMs: durationMs,
			earthMs,
			stepMs,
		};
	}
	const durationMs = enhanced
		? Math.min(1650, Math.max(460, steps * 96 + 340))
		: Math.min(1400, Math.max(420, steps * 88 + 320));
	const totalWeight = steps + 2;
	const travelMs = (durationMs * steps) / totalWeight;
	const earthMs =
		move.earthGrants > 0
			? earthStep >= 0
				? ((earthStep + 1) / steps) * durationMs
				: durationMs
			: durationMs;
	return {
		durationMs,
		steps,
		travelMs,
		warpMs: travelMs,
		arrivalMs: durationMs,
		earthMs,
		stepMs: durationMs / steps,
	};
}

export function buildMoveAnimationPlan(
	move: MoveResult,
	geometry: TokenGeometry,
	enhanced: boolean,
): MoveAnimationPlan | null {
	const prePath = [move.from, ...move.steps];
	const preTransforms: string[] = [];
	for (const space of prePath) {
		const transform = tokenTransformFor(move.playerId, space, geometry);
		if (!transform) return null;
		preTransforms.push(transform);
	}
	const steps = Math.max(1, prePath.length - 1);
	const timing = buildMoveTiming(move, enhanced);
	const frames: Keyframe[] = [];

	if (!move.warp) {
		if (!enhanced) {
			prePath.forEach((_, index) => {
				frames.push({
					transform: preTransforms[index],
					offset: index / steps,
					easing: "cubic-bezier(0.25, 0.9, 0.3, 1)",
				});
			});
		} else {
			frames.push({
				transform: preTransforms[0],
				offset: 0,
				easing: "cubic-bezier(0.3, 0.85, 0.25, 1)",
			});
			for (let index = 1; index <= steps; index += 1) {
				const holdOffset = Math.max(0, (index - 0.42) / steps);
				frames.push({
					transform:
						tokenTransformFor(move.playerId, prePath[index - 1] ?? 0, geometry, "scale(0.93)") ??
						preTransforms[index - 1],
					offset: holdOffset,
					easing: "cubic-bezier(0.22, 0.9, 0.28, 1)",
				});
				frames.push({
					transform:
						tokenTransformFor(move.playerId, prePath[index] ?? move.to, geometry, "scale(1.12)") ??
						preTransforms[index],
					offset: index / steps,
				});
			}
		}
		const trail: TrailStop[] = [];
		if (enhanced) {
			for (let index = 1; index <= steps; index += 1) {
				const transform = tokenTransformFor(
					move.playerId,
					prePath[index] ?? move.to,
					geometry,
					"scale(0.78)",
				);
				if (transform) {
					trail.push({
						transform,
						delayMs: Math.round((index / steps) * timing.durationMs),
						durationMs: 300,
					});
				}
			}
		}
		return { frames, durationMs: timing.durationMs, timing, trail };
	}

	const destinationTransform = tokenTransformFor(move.playerId, move.warp.to, geometry);
	const lastCenter = geometry.centers[centerKey(prePath[prePath.length - 1] ?? 0, move.playerId)];
	const destinationCenter = geometry.centers[centerKey(move.warp.to, move.playerId)];
	const size = geometry.sizes[move.playerId];
	if (!destinationTransform || !lastCenter || !destinationCenter || !size) {
		return null;
	}
	const totalWeight = steps + 2;
	const landingOffset = steps / totalWeight;
	prePath.forEach((_, index) => {
		const isLast = index === steps;
		frames.push({
			transform: preTransforms[index],
			offset: index / totalWeight,
			easing: isLast ? "cubic-bezier(0.45, 0, 0.25, 1.3)" : "cubic-bezier(0.25, 0.9, 0.3, 1)",
		});
	});
	const midX = (lastCenter.x + destinationCenter.x) / 2;
	const midY = (lastCenter.y + destinationCenter.y) / 2;
	frames.push({
		transform: `translate3d(${(midX - size.width / 2).toFixed(2)}px, ${(midY - size.height / 2).toFixed(2)}px, 0) scale(0.22) rotate(170deg)`,
		offset: landingOffset + 1 / totalWeight,
		opacity: 0.25,
		easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
	});
	frames.push({
		transform: destinationTransform,
		offset: landingOffset + 2 / totalWeight,
		opacity: 1,
	});

	const trail: TrailStop[] = [];
	if (enhanced) {
		for (let index = 1; index <= steps; index += 1) {
			const transform = tokenTransformFor(
				move.playerId,
				prePath[index] ?? move.to,
				geometry,
				"scale(0.78)",
			);
			if (transform) {
				trail.push({
					transform,
					delayMs: Math.round((index / totalWeight) * timing.durationMs),
					durationMs: 300,
				});
			}
		}
	}
	return { frames, durationMs: timing.durationMs, timing, trail };
}
