/**
 * View-layer choreography director (docs/DESIGN-BRIEF.md §5).
 *
 * The engine settles synchronously; this module plays staged 3D beats toward
 * the settled state: 3D dice tumble -> settle hold -> tile-by-tile ship
 * flight (Z-lift/banking per hop) -> arrival beat -> wormhole warp / Black
 * Hole capture / Earth flyby accents. It owns every timer, cancels cleanly
 * on reset, and collapses to instant updates under prefers-reduced-motion.
 *
 * Pacing is a single budgeted contract — worst-case single-turn motion is
 * clamped to TURN_BUDGET_MS (3200ms). The compact profile (shorter tumble /
 * settle / arrival + 120ms hop floor) only engages when a long flight
 * coincides with a wormhole warp, where the global ceiling takes precedence
 * over the per-hop readability band.
 */

import { SvelteSet } from "svelte/reactivity";
import { WORMHOLE_ALPHA_INDEX } from "$lib/engine/board";
import type { DieValue, GameEvent, GameState } from "$lib/engine/types";

const TURN_BUDGET_MS = 3200;
const TUMBLE_MS = 720;
const TUMBLE_MS_COMPACT = 650;
const SETTLE_MS = 180;
const SETTLE_MS_COMPACT = 150;
const ARRIVAL_MS = 220;
const ARRIVAL_MS_COMPACT = 180;
const WARP_MS = 760;
const HOP_MS_MIN = 120;
const HOP_MS_MAX = 220;
const HOP_MS_DEFAULT = 176;
const GRANT_BADGE_MS = 750;

export interface TurnTimings {
	tumble: number;
	settle: number;
	hop: number;
	arrival: number;
	warp: number;
	grantBadge: number;
}

export interface FlightState {
	player: number;
	path: readonly number[];
	step: number;
}

export interface WarpState {
	player: number;
	from: number;
	to: number;
}

export interface FlashState {
	player: number;
	nonce: number;
}

/**
 * Pre-flight visual anchor: the tile a ship must be drawn on while the
 * engine state is already settled but the beat order has not reached that
 * ship's flight yet (dice tumble, arrival hold, warp staging). Without it the
 * token would snap to the settled pos during beat 1 and hop backwards.
 */
export interface StageState {
	player: number;
	pos: number;
}

/** Pure timing contract — exported for unit tests (worst case ≤ 3200ms). */
export function computeTurnTimings(steps: number, hasWarp: boolean): TurnTimings {
	const compact = hasWarp || steps >= 10;
	const tumble = compact ? TUMBLE_MS_COMPACT : TUMBLE_MS;
	const settle = compact ? SETTLE_MS_COMPACT : SETTLE_MS;
	const arrival = compact ? ARRIVAL_MS_COMPACT : ARRIVAL_MS;
	const warp = hasWarp ? WARP_MS : 0;
	const reserved = tumble + settle + arrival + warp;
	const hop =
		steps > 0
			? Math.min(HOP_MS_MAX, Math.max(HOP_MS_MIN, Math.floor((TURN_BUDGET_MS - reserved) / steps)))
			: HOP_MS_DEFAULT;
	return { tumble, settle, hop, arrival, warp, grantBadge: GRANT_BADGE_MS };
}

const state = $state({
	animating: false,
	dice: null as readonly [DieValue, DieValue] | null,
	tumbling: false,
	locked: false,
	flight: null as FlightState | null,
	stage: null as StageState | null,
	warp: null as WarpState | null,
	grantFlash: null as FlashState | null,
	captureFlash: null as FlashState | null,
	timings: computeTurnTimings(0, false),
});

let generation = 0;
interface PendingSleep {
	timer: ReturnType<typeof setTimeout>;
	resolve: (completed: boolean) => void;
}
const pendingSleeps = new SvelteSet<PendingSleep>();

function sleep(ms: number, gen: number): Promise<boolean> {
	return new Promise((resolve) => {
		const entry: PendingSleep = {
			timer: setTimeout(() => {
				pendingSleeps.delete(entry);
				resolve(generation === gen);
			}, ms),
			resolve,
		};
		pendingSleeps.add(entry);
	});
}

function cancelAllSleeps(): void {
	for (const entry of pendingSleeps) {
		clearTimeout(entry.timer);
		entry.resolve(false);
	}
	pendingSleeps.clear();
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function findEvent<T extends GameEvent["type"]>(
	events: readonly GameEvent[],
	type: T,
): Extract<GameEvent, { type: T }> | undefined {
	return events.find((event): event is Extract<GameEvent, { type: T }> => event.type === type);
}

/** Read-only view of the director's reactive state for components. */
export const choreography = {
	get animating(): boolean {
		return state.animating;
	},
	get dice(): readonly [DieValue, DieValue] | null {
		return state.dice;
	},
	get tumbling(): boolean {
		return state.tumbling;
	},
	get locked(): boolean {
		return state.locked;
	},
	get flight(): FlightState | null {
		return state.flight;
	},
	get stage(): StageState | null {
		return state.stage;
	},
	get warp(): WarpState | null {
		return state.warp;
	},
	get grantFlash(): FlashState | null {
		return state.grantFlash;
	},
	get captureFlash(): FlashState | null {
		return state.captureFlash;
	},
	get timings(): TurnTimings {
		return state.timings;
	},
};

/** Cancel every queued beat and zero all transient state (reset / new game). */
export function resetChoreography(): void {
	generation += 1;
	cancelAllSleeps();
	state.animating = false;
	state.dice = null;
	state.tumbling = false;
	state.locked = false;
	state.flight = null;
	state.stage = null;
	state.warp = null;
	state.grantFlash = null;
	state.captureFlash = null;
	state.timings = computeTurnTimings(0, false);
}

/**
 * Play the staged beats for one engine transition. Resolves when the turn's
 * choreography finishes (or is cancelled). Never mutates engine state.
 */
export async function playTurn(_previous: GameState, next: GameState): Promise<void> {
	const gen = generation + 1;
	generation = gen;
	state.grantFlash = null;
	state.captureFlash = null;
	state.warp = null;
	state.flight = null;
	state.stage = null;
	state.locked = false;

	const rolled = findEvent(next.events, "rolled");
	const moved = findEvent(next.events, "moved");
	const warpEvent = findEvent(next.events, "wormhole-warp");
	const grant = findEvent(next.events, "earth-grant");
	const captured = findEvent(next.events, "blackhole-capture");

	if (prefersReducedMotion()) {
		state.dice = rolled?.dice ?? null;
		state.tumbling = false;
		state.locked = Boolean(rolled);
		return;
	}

	const steps = moved?.path.length ?? 0;
	const timings = computeTurnTimings(steps, warpEvent !== undefined);
	state.timings = timings;
	// Pin the mover on its pre-roll tile until its flight beat begins, so the
	// token never flashes on the settled (possibly warped) pos during beat 1.
	if (moved) {
		state.stage = { player: moved.player, pos: moved.from };
	}
	state.animating = true;

	try {
		// Beat 1: physical 3D cube tumble + settle hold with total badge lock-in.
		if (rolled) {
			state.dice = rolled.dice;
			state.tumbling = true;
			if (!(await sleep(timings.tumble, gen))) return;
			state.tumbling = false;
			state.locked = true;
			if (!(await sleep(timings.settle, gen))) return;
		}

		// Beat 2: tile-by-tile flight with Z-lift hops; Earth flyby pulses the
		// grant badge exactly when the path crosses Space 0.
		if (moved && steps > 0) {
			const flyby = moved.path.includes(0);
			let grantFlashed = false;
			for (let step = 0; step < steps; step += 1) {
				state.flight = { player: moved.player, path: moved.path, step };
				if (flyby && !grantFlashed && moved.path[step] === 0 && grant) {
					grantFlashed = true;
					state.grantFlash = { player: grant.player, nonce: gen };
				}
				if (!(await sleep(timings.hop, gen))) return;
			}
			state.flight = null;
			// Anchor the arrival hold on the landed tile (the wormhole corner on
			// warp turns) — not the fully-resolved settled pos.
			state.stage = { player: moved.player, pos: moved.to };
			// Arrival beat; the Black Hole capture spiral overlaps it for free.
			if (captured) {
				state.captureFlash = { player: captured.player, nonce: gen };
			}
			if (!(await sleep(timings.arrival, gen))) return;
		}

		// Beat 3: wormhole warp — portals flare, ship streaks, shockwave exit.
		if (warpEvent) {
			state.warp = { player: warpEvent.player, from: warpEvent.from, to: warpEvent.to };
			if (!(await sleep(timings.warp, gen))) return;
			state.warp = null;
			if (grant && warpEvent.to === WORMHOLE_ALPHA_INDEX && !moved?.path.includes(0)) {
				// Beta -> Alpha warp grant fires as the ship exits at Wormhole Alpha.
				state.grantFlash = { player: grant.player, nonce: gen };
			}
		}
	} finally {
		if (generation === gen) {
			state.animating = false;
			state.stage = null;
		}
	}
}
