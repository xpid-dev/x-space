/**
 * Pure turn-choreography timing plan (M5, docs/DESIGN-BRIEF.md §5 pacing spec).
 *
 * Extracted from the Choreographer so the pacing math is unit-testable in plain
 * Vitest (node — no runes/DOM). One invariant drives every number here: the
 * worst-case single turn — 12-step flight + dice tumble + special set-piece —
 * must stay ≤ TURN_CEILING_MS (3.2s). Enhanced-mode special beats target the
 * upper spec bands (Wormhole 750–950ms, Black Hole 700–900ms) but are capped
 * at `ceiling − tumble − steps × hopFloor`, which keeps every path inside both
 * the spec band and the ceiling (documented deliberate reconciliation).
 */
import type { TurnEvents } from "$lib/engine/types";

export const TURN_CEILING_MS = 3200;
export const DICE_TUMBLE_MS = 700;
export const DICE_TUMBLE_SPECIAL_MS = 650;
export const SETTLE_HOLD_MS = 200;
export const ARRIVAL_BEAT_MS = 200;
/** Classic special beat (bottom of the spec bands — M1–M4 baseline). */
export const SPECIAL_BEAT_MS = 750;
export const HOP_MS_MIN = 160;
export const HOP_MS_MAX = 220;
export const HOP_MS_FLOOR_SPECIAL = 140;
export const GRANT_BADGE_MS = 700;
export const WARP_STREAK_MS = 320;
/** Enhanced set-pieces: stretch toward the spec-band ceilings, capped below. */
export const WARP_ENHANCED_MS = 900;
export const CAPTURE_ENHANCED_MS = 800;
export const GRANT_BADGE_ENHANCED_MS = 750;
export const WARP_STREAK_ENHANCED_MS = 420;

export interface TurnTiming {
	readonly tumbleMs: number;
	readonly holdMs: number;
	readonly hopMs: number;
	readonly specialMs: number;
	readonly arrivalMs: number;
	readonly steps: number;
	/** Earth-flyby +200 CR badge life (concurrent with the pass, never blocking). */
	readonly grantBadgeMs: number;
	/** Violet-cyan streak duration inside the wormhole beat. */
	readonly warpStreakMs: number;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** Compute the staged beat durations for one settled turn in the given graphics mode. */
export function planTurnTiming(events: TurnEvents, enhanced: boolean): TurnTiming {
	const special = events.warp !== null || events.trapped;
	const tumbleMs = special ? DICE_TUMBLE_SPECIAL_MS : DICE_TUMBLE_MS;
	const holdMs = special ? 0 : SETTLE_HOLD_MS;
	const arrivalMs = special ? 0 : ARRIVAL_BEAT_MS;
	const steps = events.path.length;
	const hopFloor = special ? HOP_MS_FLOOR_SPECIAL : HOP_MS_MIN;

	let specialMs = 0;
	if (special) {
		if (enhanced) {
			const target = events.warp !== null ? WARP_ENHANCED_MS : CAPTURE_ENHANCED_MS;
			// Cap so tumble + steps×hopFloor + special always fits the 3.2s ceiling.
			const cap = TURN_CEILING_MS - tumbleMs - steps * HOP_MS_FLOOR_SPECIAL;
			specialMs = clamp(target, SPECIAL_BEAT_MS, Math.max(SPECIAL_BEAT_MS, cap));
		} else {
			specialMs = SPECIAL_BEAT_MS;
		}
	}

	const hopMs =
		steps > 0
			? clamp(
					(TURN_CEILING_MS - tumbleMs - holdMs - specialMs - arrivalMs) / steps,
					hopFloor,
					HOP_MS_MAX,
				)
			: 0;

	return {
		tumbleMs,
		holdMs,
		hopMs,
		specialMs,
		arrivalMs,
		steps,
		grantBadgeMs: enhanced ? GRANT_BADGE_ENHANCED_MS : GRANT_BADGE_MS,
		warpStreakMs: enhanced ? WARP_STREAK_ENHANCED_MS : WARP_STREAK_MS,
	};
}

/** Total animated duration of a plan (hops + fixed beats) — must never exceed the ceiling. */
export function totalDurationMs(timing: TurnTiming): number {
	return (
		timing.tumbleMs +
		timing.holdMs +
		timing.steps * timing.hopMs +
		timing.specialMs +
		timing.arrivalMs
	);
}

/**
 * M6 AI Pilot pacing (docs/7-milestone-ai-opponents.md §3): the readable pause between
 * autonomous beats (Roll → flight → decision). Normal sits inside the DESIGN-BRIEF §5
 * 450–750ms band; Fast compresses to ~0.4×; `prefers-reduced-motion` collapses every
 * pause to 0ms (instant stepping — one state transition per beat, never a blink).
 * Decision pauses are deliberate view-layer pacing on top of the settled engine state;
 * they never alter choreography timing, so the 3.2s turn ceiling is untouched.
 */
const AI_BEAT_NORMAL_MS = 600;
const AI_BEAT_FAST_MS = 240;

export function aiBeatMs(speed: "normal" | "fast", reduced: boolean): number {
	if (reduced) {
		return 0;
	}
	return speed === "fast" ? AI_BEAT_FAST_MS : AI_BEAT_NORMAL_MS;
}
