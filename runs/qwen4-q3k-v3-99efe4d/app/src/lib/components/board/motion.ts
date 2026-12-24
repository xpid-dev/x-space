import { BLACK_HOLE_INDEX, BOARD_SIZE } from "$lib/engine/types";

/**
 * Milestone 5 motion helpers — pure functions the view layer uses to stage
 * enhanced movement. No DOM, no Svelte, no engine mutation; every export is
 * deterministic and unit-testable in isolation.
 *
 * The engine settles synchronously, so by the time these run the ship already
 * lives at its destination. These helpers reconstruct the *path* the ship took
 * so the view can replay it tile-by-tile (Enhanced Visuals) or as a single
 * glide (Classic HUD).
 */

/** Normalizes a ring index into [0, BOARD_SIZE). */
function norm(index: number): number {
	return ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

/**
 * Ordered ring indices from `from` to `to`, walking clockwise (the engine's
 * only movement direction), inclusive of both endpoints. A full lap is one
 * cycle; `from === to` yields the single-element path `[from]` (no stepping).
 */
export function stepPath(from: number, to: number): readonly number[] {
	const start = norm(from);
	const end = norm(to);
	const path: number[] = [];
	let cursor = start;
	for (let step = 0; step <= BOARD_SIZE; step++) {
		path.push(cursor);
		if (cursor === end) break;
		cursor = (cursor + 1) % BOARD_SIZE;
	}
	return path;
}

/** The three dedicated space-event effects, in stage order. */
export type LandingEffect = "warp" | "vortex" | "flyby";

/**
 * The effects a roll's move should trigger. `warped` alone is not trustworthy:
 * a trapped ship that fails to move still reports `warped = true` (its rolled
 * landing differs from its held position), so a real wormhole warp also
 * requires the ship to have actually changed tiles. The vortex fires when the
 * ship sits trapped on the Black Hole; the flyby badge fires on any Earth
 * Mission Grant (200 bare, 400 on a Wormhole Beta flyby).
 */
export function landingEffects(
	move: {
		readonly from: number;
		readonly to: number;
		readonly warped: boolean;
		readonly grant: number;
	},
	trapped: boolean,
): readonly LandingEffect[] {
	const effects: LandingEffect[] = [];
	const moved = move.from !== move.to;
	if (move.warped && moved) effects.push("warp");
	if (move.to === BLACK_HOLE_INDEX && trapped) effects.push("vortex");
	if (move.grant > 0) effects.push("flyby");
	return effects;
}
