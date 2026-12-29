import type { MovementEvent, MovementPlan } from "./motion";

export type MovementFrameEvent = Extract<MovementEvent, { type: "step" | "wormhole" }>;
export type MovementEffectEvent = Exclude<MovementEvent, { type: "step" }>;

export interface MovementFrame {
	readonly event: MovementFrameEvent;
	readonly at: number;
}

export interface TimedMovementEffect {
	readonly event: MovementEffectEvent;
	readonly index: number;
	readonly at: number;
}

export interface MovementTimeline {
	readonly path: "tile" | "baseline";
	readonly duration: number;
	readonly clearanceDuration: number;
	readonly movementDuration: number;
	readonly frames: readonly MovementFrame[];
	readonly effects: readonly TimedMovementEffect[];
}

const BASELINE_DURATION = 420;
const STEP_DURATION = 90;
const MIN_TILE_DURATION = 240;
const MAX_TILE_DURATION = 1100;
const CLEARANCE_DURATION = 60;

function baselineTimeline(plan: MovementPlan): MovementTimeline {
	return {
		path: "baseline",
		duration: BASELINE_DURATION,
		clearanceDuration: 0,
		movementDuration: BASELINE_DURATION,
		frames: [],
		effects: plan.events.flatMap((event, index) =>
			event.type === "step" ? [] : [{ event, index, at: BASELINE_DURATION }],
		),
	};
}

export function createMovementTimeline(plan: MovementPlan, enhanced: boolean): MovementTimeline {
	const movementEvents = plan.events.filter(
		(event): event is MovementFrameEvent => event.type === "step" || event.type === "wormhole",
	);
	if (!enhanced || movementEvents.length === 0) return baselineTimeline(plan);

	const duration = Math.min(
		MAX_TILE_DURATION,
		Math.max(MIN_TILE_DURATION, movementEvents.length * STEP_DURATION),
	);
	const clearanceDuration = Math.min(CLEARANCE_DURATION, duration / 4);
	const movementDuration = duration - clearanceDuration * 2;
	const frames = movementEvents.map((event, index) => ({
		event,
		at: clearanceDuration + ((index + 1) / movementEvents.length) * movementDuration,
	}));
	const effects: TimedMovementEffect[] = [];
	let frameIndex = 0;
	let arrival = 0;
	for (let index = 0; index < plan.events.length; index += 1) {
		const event = plan.events[index];
		if (event.type === "step") {
			arrival = frames[frameIndex].at;
			frameIndex += 1;
		} else if (event.type === "wormhole") {
			effects.push({ event, index, at: arrival });
			arrival = frames[frameIndex].at;
			frameIndex += 1;
		} else {
			effects.push({ event, index, at: arrival });
		}
	}
	return { path: "tile", duration, clearanceDuration, movementDuration, frames, effects };
}
