import { BOARD_SIZE } from "./board";
import { resolveLanding } from "./economy";
import type { FlightResult, MovementEvent, MovementSegment, Player, SpaceIndex } from "./types";

export const EARTH_GRANT = 200;
export const FUEL_ESCAPE_COST = 50;
export const WARP_DISTANCE = 14;
export const BLACK_HOLE_INDEX = 14;

export function asSpaceIndex(value: number): SpaceIndex {
	if (!Number.isInteger(value) || value < 0 || value >= BOARD_SIZE) {
		throw new Error(`Invalid board index: ${value}`);
	}
	return value as SpaceIndex;
}

function nextSpace(index: SpaceIndex, direction: 1 | -1): SpaceIndex {
	return asSpaceIndex((index + direction + BOARD_SIZE) % BOARD_SIZE);
}

function attachEvent(
	segment: MovementSegment | null,
	event: MovementEvent,
	events: MovementEvent[],
): void {
	segment?.events.push(event);
	events.push(event);
}

function warpCrossesEarth(from: 7 | 21): boolean {
	for (let step = 1; step <= WARP_DISTANCE; step += 1) {
		if ((from + step) % BOARD_SIZE === 0) return true;
	}
	return false;
}

export interface MovementOutcome {
	position: SpaceIndex;
	credits: number;
	trapped: boolean;
	segments: MovementSegment[];
	events: MovementEvent[];
}

export interface MovementOptions {
	direction?: 1 | -1;
	/** Direct card placement pays only for an Earth landing or wormhole crossing. */
	earthOnLandingOnly?: boolean;
}

/** Shared by dice and card movement so Earth, wormholes, and capture cannot diverge. */
export function movePlayer(
	player: Player,
	steps: number,
	initialEvents: MovementEvent[] = [],
	options: MovementOptions = {},
): MovementOutcome {
	if (!Number.isInteger(steps) || steps < 0) throw new Error("Movement steps must be non-negative");
	const direction = options.direction ?? 1;
	const earthOnLandingOnly = options.earthOnLandingOnly ?? false;
	let position = player.position;
	let credits = player.credits;
	let trapped = false;
	let earthPaid = false;
	const segments: MovementSegment[] = [];
	const events: MovementEvent[] = [...initialEvents];
	const grantEarth = (segment: MovementSegment | null, force = false) => {
		if (earthPaid || (!force && earthOnLandingOnly && position !== 0)) return;
		earthPaid = true;
		credits += EARTH_GRANT;
		attachEvent(
			segment,
			{ type: "earth-grant", playerId: player.id, space: 0, amount: EARTH_GRANT },
			events,
		);
	};
	for (let step = 0; step < steps; step += 1) {
		const from = position;
		const to = nextSpace(position, direction);
		position = to;
		const segment: MovementSegment = { kind: "step", from, to, events: [] };
		if (step === 0) segment.events.push(...initialEvents);
		segments.push(segment);
		if (to === 0 && (!earthOnLandingOnly || step === steps - 1)) grantEarth(segment);
	}
	if (segments.length === 0 && earthOnLandingOnly && position === 0) grantEarth(null);
	if (position === BLACK_HOLE_INDEX) {
		trapped = true;
		attachEvent(
			segments.at(-1) ?? null,
			{ type: "black-hole-capture", playerId: player.id, space: BLACK_HOLE_INDEX },
			events,
		);
	} else if (position === 7 || position === 21) {
		const from = position;
		const to = from === 7 ? 21 : 7;
		attachEvent(
			segments.at(-1) ?? null,
			{ type: "wormhole-enter", playerId: player.id, from, to },
			events,
		);
		const warp: MovementSegment = { kind: "warp", from, to, events: [] };
		segments.push(warp);
		attachEvent(warp, { type: "wormhole-warp", playerId: player.id, from, to }, events);
		if (warpCrossesEarth(from)) grantEarth(warp, true);
		position = to;
	}
	return { position, credits, trapped, segments, events };
}

/** Direct targets take the shortest ring path; ties advance clockwise. */
export function movePlayerTo(
	player: Player,
	target: SpaceIndex,
	initialEvents: MovementEvent[] = [],
): MovementOutcome {
	const forward = (target - player.position + BOARD_SIZE) % BOARD_SIZE;
	const backward = (player.position - target + BOARD_SIZE) % BOARD_SIZE;
	const direction = forward <= backward ? 1 : -1;
	const steps = direction === 1 ? forward : backward;
	return movePlayer(player, steps, initialEvents, { direction, earthOnLandingOnly: true });
}

export function resolveMovement(
	state: Parameters<typeof resolveLanding>[0],
	player: Player,
	outcome: MovementOutcome,
): FlightResult {
	const players = state.players.map((candidate) =>
		candidate.id === player.id
			? {
					...candidate,
					position: outcome.position,
					credits: outcome.credits,
					inBlackHole: outcome.trapped,
					blackHoleTurns: 0,
				}
			: candidate,
	);
	const landing = resolveLanding(
		{ ...state, players, phase: "end-turn", resolution: null },
		player.id,
	);
	return {
		state: landing.state,
		playerId: player.id,
		segments: outcome.segments,
		events: outcome.events,
		economyEvents: landing.events,
	};
}
