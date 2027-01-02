import { playBlackHole, playCredits, playStep, playWarp } from "$lib/audio/sfx";
import type { GameState, LastMove, Player } from "$lib/engine/types";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	DICE_TUMBLE_MS,
	EARTH_MS,
	stepDuration,
	WARP_MS,
} from "./choreography";

export interface WarpEffect {
	from: number;
	to: number;
	playerId: string;
}

/** Minimal host surface for choreographing a settled move (view layer only). */
export interface FlightHost {
	displayPositions: Record<string, number>;
	flyingPlayerId: string | null;
	arrivingPlayerId: string | null;
	warpEffect: WarpEffect | null;
	captureEffect: string | null;
	earthEffect: string | null;
	schedule(delay: number, fn: () => void): void;
	settle(state: GameState): void;
	pushLog(state: GameState): void;
}

/** Animate `move` tile-by-tile toward the already-settled engine state. */
export function playFlight(
	host: FlightHost,
	next: GameState,
	dice: readonly [number, number],
	move: LastMove,
	player: Player,
): void {
	const stepMs = stepDuration(dice[0] + dice[1]);
	const lastStepAt = DICE_TUMBLE_MS + Math.max(0, move.steps.length - 1) * stepMs;
	move.steps.forEach((position, i) => {
		host.schedule(DICE_TUMBLE_MS + i * stepMs, () => {
			playStep(i);
			host.displayPositions = { ...host.displayPositions, [player.id]: position };
			host.flyingPlayerId = player.id;
			host.arrivingPlayerId = i === move.steps.length - 1 ? player.id : null;
			if (position === 0) {
				// Earth Flyby fires concurrently with the pass, not on arrival.
				host.earthEffect = player.id;
				playCredits();
			}
		});
	});
	const warpedFrom = move.warpedFrom;
	const earthHold = move.passedEarth ? EARTH_MS : 0;
	if (warpedFrom !== undefined) {
		host.schedule(lastStepAt, () => {
			playWarp();
			host.warpEffect = { from: warpedFrom, to: move.finalPosition, playerId: player.id };
			host.flyingPlayerId = null;
			host.arrivingPlayerId = null;
			// Warp 21->7 credits Earth without a dice step on 0.
			if (move.passedEarth && !move.steps.includes(0)) {
				host.earthEffect = player.id;
				playCredits();
			}
		});
		host.schedule(lastStepAt + Math.max(WARP_MS, earthHold), () => {
			host.settle(next);
			host.pushLog(next);
		});
	} else if (move.trapped) {
		host.schedule(lastStepAt, () => {
			playBlackHole();
			host.captureEffect = player.id;
			host.flyingPlayerId = null;
			host.arrivingPlayerId = null;
		});
		host.schedule(lastStepAt + Math.max(CAPTURE_MS, earthHold), () => {
			host.settle(next);
			host.pushLog(next);
		});
	} else {
		host.schedule(lastStepAt + Math.max(stepMs + ARRIVAL_MS, earthHold), () => {
			host.settle(next);
			host.pushLog(next);
		});
	}
}
