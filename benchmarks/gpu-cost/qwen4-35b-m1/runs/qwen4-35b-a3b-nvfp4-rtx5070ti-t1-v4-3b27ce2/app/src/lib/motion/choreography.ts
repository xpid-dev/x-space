/**
 * Pure turn choreography planner (view layer, zero Svelte imports).
 *
 * Converts settled `TurnEvents` into a deterministic list of timed beats for
 * the choreography queue: 3D dice tumble → settle hold → tile-by-tile hops →
 * optional wormhole/capture set-piece → arrival beat. The Earth Flyby +200 CR
 * badge runs concurrently with the passing hops (DESIGN-BRIEF §5), so it costs
 * no serial time.
 *
 * Budget contract (DESIGN-BRIEF §5 guardrails):
 * - Nominal pacing: dice 750ms (650–850), settle 200ms (180–240),
 *   190ms/hop (160–220), warp 800ms (750–950), capture 750ms (700–900),
 *   arrival 200ms (180–250).
 * - Worst case (roll 12 + warp) is squeezed to stay ≤ 3200ms total by
 *   compressing hops first, then settle/arrival, then the set-piece, then dice.
 * - `prefers-reduced-motion` collapses every beat to 0ms.
 */
import type { TurnEvents } from "$lib/engine/types";

export type BeatKind = "dice" | "settle" | "hop" | "warp" | "capture" | "arrival";

export interface ChoreographyBeat {
	readonly kind: BeatKind;
	readonly durationMs: number;
	/** 0-based hop index for `hop` beats; -1 otherwise. */
	readonly hopIndex: number;
}

export interface TurnChoreography {
	readonly beats: readonly ChoreographyBeat[];
	readonly totalMs: number;
}

export const TURN_BUDGET_MS = 3200;

const NOMINAL = {
	dice: 750,
	settle: 200,
	hop: 190,
	warp: 800,
	capture: 750,
	arrival: 200,
} as const;

const FLOOR = {
	dice: 650,
	settle: 160,
	hop: 110,
	warp: 700,
	capture: 650,
	arrival: 160,
} as const;

function sumDurations(beats: readonly ChoreographyBeat[]): number {
	return beats.reduce((sum, beat) => sum + beat.durationMs, 0);
}

function trimToBudget(beats: ChoreographyBeat[], budget: number): ChoreographyBeat[] {
	const total = sumDurations(beats);
	if (total <= budget) return beats;
	// Rounding safety: shave the excess off the longest beat (deterministic).
	let longest = 0;
	for (let i = 1; i < beats.length; i += 1) {
		if ((beats[i]?.durationMs ?? 0) > (beats[longest]?.durationMs ?? 0)) longest = i;
	}
	const target = beats[longest];
	if (target) {
		beats[longest] = { ...target, durationMs: Math.max(0, target.durationMs - (total - budget)) };
	}
	return beats;
}

/**
 * Plan the beat sequence for one roll. `steps` is the number of tiles stepped
 * (wormhole jumps are a single `warp` beat, never per-tile hops).
 */
export function planTurnChoreography(
	events: TurnEvents,
	options: { reducedMotion: boolean },
): TurnChoreography {
	const steps = events.path.length;
	const special: BeatKind | null = events.warp ? "warp" : events.captured ? "capture" : null;
	const hasFlight = steps > 0;

	const build = (durations: {
		dice: number;
		settle: number;
		hop: number;
		warp: number;
		capture: number;
		arrival: number;
	}): ChoreographyBeat[] => {
		const beats: ChoreographyBeat[] = [
			{ kind: "dice", durationMs: durations.dice, hopIndex: -1 },
			{ kind: "settle", durationMs: durations.settle, hopIndex: -1 },
		];
		for (let i = 0; i < steps; i += 1) {
			beats.push({ kind: "hop", durationMs: durations.hop, hopIndex: i });
		}
		if (special) {
			beats.push({
				kind: special,
				durationMs: special === "warp" ? durations.warp : durations.capture,
				hopIndex: -1,
			});
		}
		if (hasFlight) {
			beats.push({ kind: "arrival", durationMs: durations.arrival, hopIndex: -1 });
		}
		return beats;
	};

	if (options.reducedMotion) {
		return {
			beats: build({ ...NOMINAL, dice: 0, settle: 0, hop: 0, warp: 0, capture: 0, arrival: 0 }),
			totalMs: 0,
		};
	}

	const specialNominal =
		special === "warp" ? NOMINAL.warp : special === "capture" ? NOMINAL.capture : 0;
	const specialFloor = special === "warp" ? FLOOR.warp : special === "capture" ? FLOOR.capture : 0;

	// 1. Nominal pacing when it fits the budget.
	let beats = build({ ...NOMINAL });
	if (sumDurations(beats) <= TURN_BUDGET_MS) {
		return { beats, totalMs: sumDurations(beats) };
	}

	// 2. Compress hops first (they dominate long flights).
	const others =
		NOMINAL.dice + NOMINAL.settle + NOMINAL.arrival * (hasFlight ? 1 : 0) + specialNominal;
	const hopMs = Math.max(
		FLOOR.hop,
		Math.min(NOMINAL.hop, Math.floor((TURN_BUDGET_MS - others) / Math.max(1, steps))),
	);
	beats = build({ ...NOMINAL, hop: hopMs });
	if (sumDurations(beats) <= TURN_BUDGET_MS) {
		return { beats, totalMs: sumDurations(beats) };
	}

	// 3. Compress settle + arrival toward their floors.
	const hopTotal = hopMs * steps;
	const squeezePair = (settle: number, arrival: number): { settle: number; arrival: number } => {
		const available = TURN_BUDGET_MS - NOMINAL.dice - hopTotal - specialNominal;
		const pairFloor = FLOOR.settle + FLOOR.arrival;
		if (available <= pairFloor) return { settle: FLOOR.settle, arrival: FLOOR.arrival };
		const factor = available / (settle + arrival);
		return {
			settle: Math.max(FLOOR.settle, Math.floor(settle * factor)),
			arrival: Math.max(FLOOR.arrival, Math.floor(arrival * factor)),
		};
	};
	let pair = squeezePair(NOMINAL.settle, NOMINAL.arrival * (hasFlight ? 1 : 0));
	if (!hasFlight) pair = { settle: pair.settle, arrival: 0 };
	beats = build({ ...NOMINAL, hop: hopMs, settle: pair.settle, arrival: pair.arrival });
	if (sumDurations(beats) <= TURN_BUDGET_MS) {
		return { beats, totalMs: sumDurations(beats) };
	}

	// 4. Compress the set-piece toward its floor.
	const specialMs = Math.max(
		specialFloor,
		TURN_BUDGET_MS - NOMINAL.dice - hopTotal - pair.settle - pair.arrival - specialFloor,
	);
	if (special) {
		beats = build({
			...NOMINAL,
			hop: hopMs,
			settle: pair.settle,
			arrival: pair.arrival,
			warp: special === "warp" ? specialMs : NOMINAL.warp,
			capture: special === "capture" ? specialMs : NOMINAL.capture,
		});
		if (sumDurations(beats) <= TURN_BUDGET_MS) {
			return { beats, totalMs: sumDurations(beats) };
		}
	}

	// 5. Compress the dice tumble toward its floor.
	beats = build({
		...NOMINAL,
		dice: Math.max(FLOOR.dice, TURN_BUDGET_MS - hopTotal - pair.settle - pair.arrival - specialMs),
		hop: hopMs,
		settle: pair.settle,
		arrival: pair.arrival,
		warp: special === "warp" ? specialMs : NOMINAL.warp,
		capture: special === "capture" ? specialMs : NOMINAL.capture,
	});
	if (sumDurations(beats) <= TURN_BUDGET_MS) {
		return { beats, totalMs: sumDurations(beats) };
	}

	// 6. Last-resort uniform scale (unreachable for 2d6 flights, kept for safety).
	const scale = TURN_BUDGET_MS / sumDurations(beats);
	const scaled = beats.map((beat) => ({
		...beat,
		durationMs: Math.max(0, Math.floor(beat.durationMs * scale)),
	}));
	const trimmed = trimToBudget(scaled, TURN_BUDGET_MS);
	return { beats: trimmed, totalMs: sumDurations(trimmed) };
}
