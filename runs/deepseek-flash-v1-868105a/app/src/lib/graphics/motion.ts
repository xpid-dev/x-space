/**
 * Pure translation of game-state transitions into ship-step animation plans.
 *
 * The engine resolves movement instantly. This module reads the newly appended
 * flight-log entries and positional deltas to reconstruct a legible path:
 * walk tile by tile, then warp through a wormhole or fall into the Event
 * Horizon. No Svelte or DOM imports live here so the plan is unit testable.
 */

import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "$lib/engine/board";
import type { GameState, PlayerColor, ShipIcon } from "$lib/engine/types";

export type MotionEffectKind = "warp" | "black-hole" | "earth-flyby";

export interface MotionMovement {
	readonly playerId: number;
	readonly color: PlayerColor;
	readonly icon: ShipIcon;
	/** Tiles walked in order, from the origin to the landing tile. */
	readonly path: readonly number[];
	/** When set, the ship teleports from `from` to `to` after reaching the path end. */
	readonly warp: { readonly from: number; readonly to: number } | null;
	readonly trapped: boolean;
	readonly backward: boolean;
}

export interface MotionEffect {
	readonly kind: MotionEffectKind;
	readonly playerId: number;
	readonly spaceIndex: number;
	/** Mission Grant amount for `earth-flyby`. */
	readonly amount?: number;
}

export interface MotionPlan {
	readonly movements: readonly MotionMovement[];
	readonly effects: readonly MotionEffect[];
}

export const EMPTY_MOTION_PLAN: MotionPlan = { movements: [], effects: [] };

export function forwardPath(from: number, to: number): number[] {
	const start = ((from % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const end = ((to % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const path = [start];
	let cursor = start;
	for (let guard = 0; cursor !== end && guard < BOARD_SIZE; guard += 1) {
		cursor = (cursor + 1) % BOARD_SIZE;
		path.push(cursor);
	}
	return path;
}

export function backwardPath(from: number, to: number): number[] {
	const start = ((from % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const end = ((to % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const path = [start];
	let cursor = start;
	for (let guard = 0; cursor !== end && guard < BOARD_SIZE; guard += 1) {
		cursor = (cursor - 1 + BOARD_SIZE) % BOARD_SIZE;
		path.push(cursor);
	}
	return path;
}

function warpLanding(destination: number): number {
	// A completed warp always ends opposite the wormhole it launched from.
	return destination === WORMHOLE_BETA_INDEX ? WORMHOLE_ALPHA_INDEX : WORMHOLE_BETA_INDEX;
}

/**
 * Build the visual plan for a single state transition. Returns an empty plan
 * for resets, purchases, and other transitions that do not move ships.
 */
export function buildMotionPlan(previous: GameState, next: GameState): MotionPlan {
	if (previous === next) return EMPTY_MOTION_PLAN;
	if (next.log.length <= previous.log.length && next.turn <= previous.turn) {
		return EMPTY_MOTION_PLAN;
	}

	const newEntries = next.log.slice(previous.log.length);
	const movements: MotionMovement[] = [];
	const effects: MotionEffect[] = [];

	for (const player of next.players) {
		const before = previous.players[player.id];
		if (!before) continue;

		const entries = newEntries.filter((entry) => entry.playerId === player.id);
		const kinds = new Set(entries.map((entry) => entry.kind));
		const granted = kinds.has("grant");
		const trappedNow = !before.inBlackHole && player.inBlackHole;
		const moved = before.position !== player.position || trappedNow;

		if (granted) {
			effects.push({
				kind: "earth-flyby",
				playerId: player.id,
				spaceIndex: EARTH_INDEX,
				amount: 200,
			});
		}

		if (!moved) continue;

		const backward = entries.some(
			(entry) => entry.kind === "move" && entry.message.includes("drifted backward"),
		);
		let path: number[];
		let warp: MotionMovement["warp"] = null;
		let trapped = false;

		if (kinds.has("warp") && before.position !== player.position) {
			const landing = warpLanding(player.position);
			path = forwardPath(before.position, landing);
			warp = { from: landing, to: player.position };
			effects.push({
				kind: "warp",
				playerId: player.id,
				spaceIndex: player.position,
			});
		} else if (trappedNow) {
			path =
				before.position === BLACK_HOLE_INDEX
					? [BLACK_HOLE_INDEX]
					: forwardPath(before.position, BLACK_HOLE_INDEX);
			trapped = true;
			effects.push({
				kind: "black-hole",
				playerId: player.id,
				spaceIndex: BLACK_HOLE_INDEX,
			});
		} else if (backward) {
			path = backwardPath(before.position, player.position);
		} else {
			path = forwardPath(before.position, player.position);
		}

		movements.push({
			playerId: player.id,
			color: player.color,
			icon: player.icon,
			path,
			warp,
			trapped,
			backward,
		});
	}

	return { movements, effects };
}

/** Total animated distance, useful for pacing and test assertions. */
export function planDistance(plan: MotionPlan): number {
	return plan.movements.reduce(
		(total, movement) => total + Math.max(0, movement.path.length - 1),
		0,
	);
}
