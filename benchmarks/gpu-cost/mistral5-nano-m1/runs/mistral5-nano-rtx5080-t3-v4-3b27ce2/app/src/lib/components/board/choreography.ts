import type { DiceRoll, Die, LastMove } from "$lib/engine/types";

export const TUMBLE_MS = 650;
export const SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_STREAK_MS = 850;
export const CAPTURE_SPIRAL_MS = 800;
export const EARTH_FLYBY_MS = 650;
export const MOTION_CLEANUP_MS = 50;
/** Leaves a scheduling margin below the required 3.2s turn ceiling. */
export const MAX_TURN_MS = 3100;

export type MotionEffect =
	| "none"
	| "earth"
	| "wormhole"
	| "wormhole-exit"
	| "black-hole"
	| "black-hole-wait";

export interface Hop {
	readonly playerId: number;
	readonly from: number;
	readonly to: number;
	readonly sequence: number;
	readonly duration: number;
	readonly kind: "hop" | "warp";
}

export interface SpecialMotion {
	readonly playerId: number;
	readonly sequence: number;
	readonly duration: number;
	readonly kind: "warp" | "capture";
	readonly from: number;
	readonly to: number;
	/** Warp waypoints; empty for capture. */
	readonly path: readonly number[];
}

export interface EarthFlyby {
	readonly id: number;
	readonly amount: number;
}

export interface PlannedHop {
	readonly atMs: number;
	readonly from: number;
	readonly to: number;
}

export interface PlannedSpecial {
	readonly atMs: number;
	readonly durationMs: number;
	readonly kind: "warp" | "capture";
	readonly from: number;
	readonly to: number;
	readonly space: number;
	readonly path: readonly number[];
}

export interface PlannedWarpStep {
	readonly atMs: number;
	readonly space: number;
}

export interface PlannedEarth {
	readonly atMs: number;
}

export interface RollTimeline {
	readonly flightStartMs: number;
	readonly hops: readonly PlannedHop[];
	readonly special: PlannedSpecial | null;
	readonly warpSteps: readonly PlannedWarpStep[];
	readonly earthFlybys: readonly PlannedEarth[];
	/** When the token reaches its settled position and special motion ends. */
	readonly motionEndMs: number;
	/** When input unlocks, after every effect has finished cleaning up. */
	readonly endMs: number;
}

export function normalPath(move: LastMove): readonly number[] {
	if (move.warpPath.length === 0) return move.path;
	return move.path.slice(0, move.path.length - move.warpPath.length);
}

/**
 * Normalized waypoint offsets for the warp streak. Beta crosses Earth on the
 * seventh waypoint. Giving that crossing the last Earth-Flyby-length slice of
 * the warp keeps the badge and its cleanup inside the warp exit beat; the other
 * waypoints remain ordered and reachable.
 */
export function warpStepOffsets(
	path: readonly number[],
	duration = WARP_STREAK_MS,
): readonly number[] {
	const earthIndex = path.indexOf(0);
	const earthAt = (duration - EARTH_FLYBY_MS) / duration;
	if (earthIndex <= 0 || earthIndex >= path.length - 1 || earthAt <= 0) {
		return path.map((_, index) => (index + 1) / path.length);
	}
	const offsets = Array.from({ length: path.length }, () => 0);
	for (let index = 0; index <= earthIndex; index += 1) {
		offsets[index] = (earthAt * (index + 1)) / (earthIndex + 1);
	}
	for (let index = earthIndex + 1; index < path.length; index += 1) {
		offsets[index] =
			earthAt + ((1 - earthAt) * (index - earthIndex)) / (path.length - earthIndex - 1);
	}
	return offsets;
}

function buildTimeline(move: LastMove, flightStartMs: number): RollTimeline {
	const approach = normalPath(move);
	const hops: PlannedHop[] = [];
	let from = move.origin;
	for (let index = 0; index < approach.length; index += 1) {
		const to = approach[index];
		if (to === undefined) continue;
		hops.push({ atMs: flightStartMs + index * HOP_MS, from, to });
		from = to;
	}
	const approachEndMs = flightStartMs + approach.length * HOP_MS;
	const specialDuration =
		move.kind === "wormhole"
			? WARP_STREAK_MS
			: move.kind === "black-hole-capture"
				? CAPTURE_SPIRAL_MS
				: 0;
	const special: PlannedSpecial | null =
		specialDuration > 0
			? {
					atMs: approachEndMs,
					durationMs: specialDuration,
					kind: move.kind === "wormhole" ? "warp" : "capture",
					from: approach.at(-1) ?? move.origin,
					to: move.destination,
					space: move.kind === "wormhole" ? (approach.at(-1) ?? move.origin) : 14,
					path: move.kind === "wormhole" ? move.warpPath : [],
				}
			: null;
	const offsets = special?.kind === "warp" ? warpStepOffsets(special.path, special.durationMs) : [];
	const warpSteps: PlannedWarpStep[] = (special?.path ?? []).map((space, index) => ({
		atMs: (special?.atMs ?? 0) + (offsets[index] ?? 0) * (special?.durationMs ?? 0),
		space,
	}));
	const earthFlybys: PlannedEarth[] = [
		...hops.filter((hop) => hop.to === 0).map((hop) => ({ atMs: hop.atMs + HOP_MS })),
		...warpSteps.filter((step) => step.space === 0).map((step) => ({ atMs: step.atMs })),
	];
	const motionEndMs = special ? special.atMs + special.durationMs : approachEndMs;
	const arrivalMs = special ? 0 : ARRIVAL_MS;
	const earthCleanupEndMs = earthFlybys.reduce(
		(latest, earth) => Math.max(latest, earth.atMs + EARTH_FLYBY_MS + MOTION_CLEANUP_MS),
		0,
	);
	return {
		flightStartMs,
		hops,
		special,
		warpSteps,
		earthFlybys,
		motionEndMs,
		endMs: Math.max(motionEndMs + arrivalMs + MOTION_CLEANUP_MS, earthCleanupEndMs),
	};
}

/**
 * Plan the entire roll on one clock. Special set-pieces never overlap the
 * ordinary approach. For budget-critical long rolls, the latest feasible
 * flight start can precede dice settle; this preserves every required duration
 * and keeps effect cleanup inside MAX_TURN_MS instead of truncating the effect.
 */
export function planRollMotion(move: LastMove): RollTimeline {
	const base = buildTimeline(move, 0);
	const flightStartMs = Math.min(TUMBLE_MS + SETTLE_MS, Math.max(0, MAX_TURN_MS - base.endMs));
	return buildTimeline(move, flightStartMs);
}

/** Only the warp portion can trigger the Beta-to-Alpha Earth crossing. */
export function warpCrossesEarth(move: LastMove): boolean {
	return move.warpPath.includes(0);
}

function parseDie(value: string | undefined): Die | null {
	switch (Number(value)) {
		case 1:
			return 1;
		case 2:
			return 2;
		case 3:
			return 3;
		case 4:
			return 4;
		case 5:
			return 5;
		case 6:
			return 6;
		default:
			return null;
	}
}

/** Typed browser-test seam: ?dice=2:2,3:4,1:1 (each pair is one roll). */
export function parseDiceQueue(search: string): DiceRoll[] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const rolls: DiceRoll[] = [];
	for (const pair of raw.split(",")) {
		const [a, b] = pair.split(":");
		const first = parseDie(a);
		const second = parseDie(b);
		if (first !== null && second !== null) rolls.push({ a: first, b: second });
	}
	return rolls;
}

/** Cancellation-aware timers keep reset/unmount from leaving orphaned motion work. */
export class MotionClock {
	#timers = new Set<ReturnType<typeof setTimeout>>();
	#cancelled = false;

	later(duration: number, callback: () => void): void {
		if (this.#cancelled) return;
		const timer = setTimeout(() => {
			this.#timers.delete(timer);
			if (!this.#cancelled) callback();
		}, duration);
		this.#timers.add(timer);
	}

	cancel(): void {
		if (this.#cancelled) return;
		this.#cancelled = true;
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
	}
}
