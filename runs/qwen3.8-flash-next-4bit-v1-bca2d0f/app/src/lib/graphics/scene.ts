/**
 * Scene state and the paint scheduler — one `<canvas>` per surface, one paint list, and
 * one clock that every timer on it reads.
 *
 * A canvas that asks for 60 invisible repaints a second is not a 60 FPS canvas, it is a
 * battery drain, so this file answers the two questions the board's animation layer has
 * to ask *every* frame: what is on this canvas right now, and is anything on it still
 * moving? Both answers come from `GameState` and the paint clock, which is what lets the
 * loop park itself between turns and start again the moment a die is rolled, instead of
 * spinning forever, or being torn down and rebuilt between two rolls that are half a
 * second apart.
 *
 * `elapsed` always counts *up* from the moment a roll was resolved, and the same number
 * answers "where is the marker" and "is it still moving", so there is nothing to rewind
 * and nothing to cancel. That is also why one slow frame has to read as a gentle glide
 * rather than as a snap: `elapsed`, not a per-frame `dt`, is the clock.
 */

import type { GameState } from "$lib/engine/types";
import { DOZE_AFTER_MS } from "./animation";
import {
	activePit,
	flightDuration,
	flightMarkers,
	flightTrack,
	moving,
	turnDuration,
	turnJumps,
} from "./flight";
import {
	ARM_LINGER,
	markerAt,
	markerColour,
	markerRadius,
	type PaintTarget,
	paintMarker,
	paintTrail,
	paintWell,
	type RenderView,
	type Starfield,
	TRAIL_LINGER,
	trailPoints,
} from "./paint";
import type { VisualProfile } from "./policy";

/** One canvas's paint list for one frame, back to front. */
export interface Scene {
	/** Paint one frame, back to front, into a context in CSS pixel space. */
	paint(target: PaintTarget, view: RenderView, time: number): void;
	/** True while *anything* on this canvas is moving (which keeps the loop awake). */
	moving(time: number): boolean;
	/** Forget whatever is on the board (a new roll, or a fresh match). */
	dispose(): void;
}

/**
 * Point one canvas at one `GameState`, or hand back `undefined` when that state has
 * nothing this canvas could say (`Classic HUD` asks for no canvas at all, and a
 * resumed match is not a scene, it is a save file).
 *
 * `at` is the paint clock, in milliseconds, when this turn's roll was resolved.
 */
export function createScene(
	state: GameState,
	profile: VisualProfile,
	at: number,
	field?: Starfield,
): Scene | undefined {
	if (profile.paint <= 0) {
		// `Classic HUD`, or a platform that asked for quiet: no canvas, no animation,
		// and one clean `rAF` teardown instead of two ways to spend the same budget.
		return undefined;
	}

	// A quiet platform's field is painted at a tenth of its strength, and it neither
	// drifts nor pulses: that tier is meant to be a still photograph of a sky.
	const quiet = !profile.effects;
	const duration = turnDuration(state, profile);
	const jumps = turnJumps(state);
	const pit = activePit(state);

	function paint(target: PaintTarget, view: RenderView, time: number): void {
		if (view.cell <= 0 || view.width <= 0 || view.height <= 0) return;

		const elapsed = time - at;
		if (elapsed < 0 || elapsed > duration + DOZE_AFTER_MS) return;

		if (field !== undefined) field.paint(target, view, time, quiet ? 0.1 : profile.paint);

		if (quiet) return;

		for (const jump of jumps) {
			const route = trailPoints(view, jump);
			if (route === undefined) continue;

			paintTrail(target, route, 1 - elapsed / (duration * TRAIL_LINGER));
		}

		if (pit !== undefined) {
			paintWell(target, view, pit, 1 - elapsed / (duration * ARM_LINGER));
		}

		// …and the markers, which are what the player is actually watching.
		for (const marker of flightMarkers(state, elapsed, profile)) {
			const place = markerAt(view, marker.from, marker.to, marker.at);
			if (place === undefined) continue;

			paintMarker(target, view, place, markerRadius(view), markerColour(marker.hue));
		}
	}

	function stillMoving(time: number): boolean {
		if (time - at > duration + DOZE_AFTER_MS) return false;

		return moving(state, time - at, profile);
	}

	function dispose(): void {
		field?.reset();
	}

	return { paint, moving: stillMoving, dispose };
}

/** How long *this roll's* flight lasts on screen (the longest of its crew's flights). */
export function durationOf(state: GameState, profile: VisualProfile): number {
	let longest = 0;

	for (const ship of state.players) {
		longest = Math.max(longest, flightDuration(flightTrack(ship.path), profile));
	}

	return longest;
}
