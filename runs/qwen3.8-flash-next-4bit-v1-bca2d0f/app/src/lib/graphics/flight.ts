/**
 * What one resolved roll looks like to the eye, derived from `GameState` and nothing
 * else: the track each marker flies, how long the crossing may take, and whether the
 * board owes the pit a swirl.
 *
 * The engine is the only source of truth, so these helpers *read* `Movement` — they
 * never re-derive a roll or re-roll anything. `rollDiceAndMove` has already decided
 * where every ship stands and what it earned; the visual layer's job is replaying that
 * decision, which is also why a flight can be replayed in a Vitest suite against an
 * injected clock instead of a wall-clock `sleep`.
 */

import { BLACK_HOLE_INDEX } from "$lib/engine/board";
import type { GameState, Movement } from "$lib/engine/types";
import type { VisualProfile } from "./policy";

/** One stop on a marker's flight: a board space, or the jump that skipped a leg. */
export type FlightStop = number | "jump";

/** How many legs one flight may animate (the same cap `sfx.ts`'s cascade caps at). */
export const MAX_STEPS = 10;

/** How much of a crossing the trail stays alight for (a burn that outlives the ship is a wallpaper). */
export const TRAIL_LINGER = 1.35;

/** How much of a crossing the pit keeps chewing at a marker that reached it. */
export const HOLE_GLIDE = 1.25;

/** How far the ring runs, which is what makes a fly-by a *fly-by* and not a walk. */
export const RING = 28;

/** How far one depth layer drifts per millisecond of paint time (1 = a full push). */
export const FIELD_DRIFT = 0.000_6;

/** Where one marker is along its track, and which two squares it is between. */
export interface FlightLeg {
	/** The space the marker is leaving … */
	readonly from: number;
	/** …and the space it is flying to (a leg is never half of both). */
	readonly to: number;
	/** How far along *that* leg it is (1 = it has arrived, and the next one starts). */
	readonly at: number;
}

/** How far apart two board spaces are, walking the ring forwards (`0` for a fly-by). */
export function ringDistance(from: number, to: number): number {
	return (((to - from) % RING) + RING) % RING;
}

/**
 * The track one marker flies: every space it touched, in the order it touched them,
 * straight out of `Movement.hop`.
 *
 * A stop is a board space, never a turn, which is the only way the boustrophedon walk
 * down the left-hand wall comes out as `[24, 25, 26, 27, 0, 1, …]` rather than as a
 * nonsense "wrap to 7", and the only way a 14-space Wormhole crossing stays the single
 * long hop the rules say it was.
 */
export function flightTrack(flight: Movement | null): readonly number[] {
	if (flight === null || flight.hop.length < 2) return [];

	return flight.hop;
}

/** How far a track travels, in board spaces (a whole-lap walk is 28, never −28). */
export function trackDistance(track: readonly number[]): number {
	let distance = 0;

	for (let index = 1; index < track.length; index += 1) {
		distance += ringDistance(track[index - 1], track[index]);
	}

	return distance;
}

/** How many squares a marker may spend flying `track` (the cap `sfx.ts` caps at too). */
export function trackLegs(track: readonly number[]): number {
	return Math.max(0, track.length - 1);
}

/**
 * How long one flight may take, in milliseconds, or `0` when it is not animated.
 *
 * `liftOffMs` is the *one-off* fade-in that opens a flight and `legMs` is one square
 * flown at full speed, so the two add up rather than multiply: eight squares plus the
 * fade-in is 1 100 ms by the letter of that rule, which is why the crossing is then
 * capped at `flightMs`. A quiet platform (a `restrained` tier, or effects switched off)
 * gets `0` for every flight, because reduced motion asks for less animation, not for the
 * same animation at half pace.
 */
export function flightDuration(track: readonly number[], profile: VisualProfile): number {
	if (!profile.effects || profile.flightMs <= 0 || track.length < 2) return 0;

	const squares = Math.min(trackDistance(track), MAX_STEPS);

	return Math.min(squares * profile.legMs + profile.liftOffMs, profile.flightMs);
}

/** How long *this roll* may take on screen (the longest of its crew's flights). */
export function turnDuration(state: GameState, profile: VisualProfile): number {
	let duration = 0;

	for (const ship of state.players) {
		duration = Math.max(duration, flightDuration(flightTrack(ship.path), profile));
	}

	return duration;
}

/**
 * Where a marker is `elapsed` milliseconds into its flight, or `undefined` when it has
 * already arrived (or was never flying).
 *
 * Time is spent *proportionally to distance*, exactly like a real camera tracking a
 * ship: one long warp and eight short steps are both one crossing of at most `flightMs`,
 * and the marker never crawls through eleven identical squares after crossing eleven
 * identical squares. `elapsed` counts up from the moment the roll was resolved, so a
 * `rAF` storm that skips nine seconds of paint time is *nine seconds of void*, not nine
 * seconds of a marker held motionless in front of a wall and then released.
 */
export function trackAt(
	track: readonly number[],
	elapsed: number,
	profile: VisualProfile,
): FlightLeg | undefined {
	const duration = flightDuration(track, profile);
	if (duration === 0 || elapsed < 0 || elapsed > duration) return undefined;

	const travelled = (elapsed / duration) * trackDistance(track);

	let flown = 0;

	for (let index = 1; index < track.length; index += 1) {
		const from = track[index - 1];
		const to = track[index];
		const leg = ringDistance(from, to);

		if (leg <= 0) continue;

		if (travelled <= flown + leg) return { from, to, at: (travelled - flown) / leg };

		flown += leg;
	}

	return undefined;
}

/** `true` while the pit still holds a crew (the only fact the swirl needs to know). */
export function holdsCrew(state: GameState): boolean {
	return state.players.some((ship) => ship.inBlackHole);
}

/** Where the pit is, and how far the marker that reached it has still to fall. */
export function activePit(state: GameState): number | undefined {
	return holdsCrew(state) ? BLACK_HOLE_INDEX : undefined;
}

/** The Mission Grant this roll paid (`0` when nothing crossed Earth's longitude). */
export function flybyGrant(state: GameState): number {
	let grant = 0;

	for (const ship of state.players) {
		const flight = ship.path;
		if (flight !== null && flight.grant > 0) grant = Math.max(grant, flight.grant);
	}

	return grant;
}

/** The two spaces a jump connects, or `undefined` when this roll did not jump. */
export function jumpPair(flight: Movement | null): { from: number; to: number } | undefined {
	if (flight === null || flight.warpFrom === null || flight.warpTo === null) return undefined;

	return { from: flight.warpFrom, to: flight.warpTo };
}

/** Every jump this roll made, oldest first (a relay link that reached a gate makes one). */
export function turnJumps(state: GameState): { from: number; to: number }[] {
	const jumps: { from: number; to: number }[] = [];

	for (const ship of state.players) {
		const jump = jumpPair(ship.path);
		if (
			jump !== undefined &&
			!jumps.some((pair) => pair.from === jump?.from && pair.to === jump?.to)
		) {
			jumps.push(jump);
		}
	}

	return jumps;
}

/** One marker's flight, as the canvas replays it. */
export interface MarkerFlight {
	/** Whose marker this is (the canvas has no name to print, only a hue). */
	readonly shipId: string;
	/** The label printed inside the marker (`P1` … `P4`). */
	readonly label: string;
	/** The crew's own hue, which is never invented here. */
	readonly hue: string;
	/** Where the marker is *right now*: the space it is leaving … */
	readonly from: number;
	/** …and the space it is flying to (a marker that has arrived is not flying). */
	readonly to: number;
	/** How far along that leg it is (1 = it has arrived). */
	readonly at: number;
}

/**
 * Every marker the canvas owes a flight to, in paint order (usually one, sometimes two).
 *
 * A marker is *flying* for exactly as long as its `path`'s track is still on the
 * clock, which is why this takes the paint time and the profile: an idle board answers
 * `[]`, and that is the one answer that lets the repaint loop park itself.
 */
export function flightMarkers(
	state: GameState,
	elapsed: number,
	profile: VisualProfile,
): MarkerFlight[] {
	if (elapsed < 0) return [];

	const markers: MarkerFlight[] = [];

	for (const ship of state.players) {
		const track = flightTrack(ship.path);
		if (track.length < 2) continue;

		const leg = trackAt(track, elapsed, profile);
		if (leg === undefined) continue;

		markers.push({
			shipId: ship.id,
			label: ship.id,
			hue: ship.hue,
			from: leg.from,
			to: leg.to,
			at: leg.at,
		});
	}

	return markers;
}

/**
 * `true` while anything on this canvas is still moving, which is exactly the question
 * the frame driver's `moving()` asks (and the answer is what parks the loop).
 *
 * Two facts, both derived, neither of them a timer someone has to clear: a marker is
 * still flying its track, or the pit is still turning. A *quiet* board answers `false`,
 * and a frame later the loop has parked itself.
 */
export function moving(state: GameState, elapsed: number, profile: VisualProfile): boolean {
	if (elapsed < 0 || !profile.effects || profile.flightMs === 0) return false;

	for (const ship of state.players) {
		const track = flightTrack(ship.path);
		if (track.length < 2) continue;

		if (elapsed <= flightDuration(track, profile) * TRAIL_LINGER) return true;
	}

	return holdsCrew(state);
}
