import { BLACK_HOLE_INDEX, EARTH_INDEX } from "$lib/engine/board";
import { EARTH_GRANT } from "$lib/engine/movement";
import type { GamePhase, MoveResult, Player } from "$lib/engine/types";
import type { GraphicsMode } from "$lib/stores/graphicsPrefs";
import type { MoveTiming } from "./tokenMotion";

export type EffectKind = "wormhole-warp" | "black-hole-pull" | "earth-flyby";

export interface EffectCue {
	id: string;
	kind: EffectKind;
	space: number;
	label: string | null;
	delayMs: number;
	durationMs: number;
}

export interface EffectPlannerInput {
	move: MoveResult | null;
	players: readonly Pick<Player, "inBlackHole" | "bankrupt">[];
	phase: GamePhase;
	mode: GraphicsMode;
	reducedMotion: boolean;
	timing: MoveTiming;
	moveId: number;
	/** Last move already acknowledged this session (prevents restore/toggle replay). */
	watermark: number;
}

export interface EffectPlan {
	cues: EffectCue[];
	vortex: boolean;
	nextWatermark: number;
}

const WARP_DURATION_MS = 520;
const BLACK_HOLE_DURATION_MS = 760;
const EARTH_DURATION_MS = 1150;

/**
 * Pure planner for enhanced-only event cues. Watermark gating makes restored
 * states and Classic→Enhanced toggles silent; classic/reduced motion emit none.
 */
export function planEffects(input: EffectPlannerInput): EffectPlan {
	const nextWatermark = Math.max(input.watermark, input.moveId);
	const allowed = input.mode === "enhanced" && !input.reducedMotion;
	if (!allowed) {
		return { cues: [], vortex: false, nextWatermark };
	}
	const vortex =
		input.phase === "black-hole-choice" ||
		input.players.some((player) => player.inBlackHole && !player.bankrupt);
	if (input.moveId <= input.watermark || !input.move) {
		return { cues: [], vortex, nextWatermark };
	}
	const move = input.move;
	const cues: EffectCue[] = [];
	if (move.warp) {
		cues.push({
			id: `${input.moveId}:wormhole-warp`,
			kind: "wormhole-warp",
			space: move.warp.from,
			label: null,
			delayMs: Math.round(input.timing.warpMs ?? input.timing.travelMs),
			durationMs: WARP_DURATION_MS,
		});
	}
	if (move.trappedByBlackHole) {
		cues.push({
			id: `${input.moveId}:black-hole-pull`,
			kind: "black-hole-pull",
			space: BLACK_HOLE_INDEX,
			label: null,
			delayMs: Math.round(input.timing.arrivalMs),
			durationMs: BLACK_HOLE_DURATION_MS,
		});
	}
	if (move.earthGrants > 0) {
		cues.push({
			id: `${input.moveId}:earth-flyby`,
			kind: "earth-flyby",
			space: EARTH_INDEX,
			label: `+${move.earthGrants * EARTH_GRANT} CR`,
			delayMs: Math.round(input.timing.earthMs),
			durationMs: EARTH_DURATION_MS,
		});
	}
	return { cues, vortex, nextWatermark };
}
