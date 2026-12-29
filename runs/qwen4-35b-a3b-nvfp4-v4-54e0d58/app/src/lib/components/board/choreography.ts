import { BLACK_HOLE_INDEX, EARTH_INDEX, EARTH_PAYOUT } from "$lib/engine/movement";
import { BOARD_SIZE, type MoveEvent } from "$lib/engine/types";

/**
 * Pure view-layer movement choreography (docs/6-milestone-graphics.md §3).
 *
 * The engine settles state synchronously; this module *derives* how the move
 * should look afterwards. It never gates game state and never mutates it —
 * fire-and-forget visual sugar only.
 *
 * Why position deltas instead of `game.events` alone: `GameStore.roll()` runs
 * two transitions back-to-back (dice, then card-if-landed) and `apply()`
 * replaces `events` each time, so a card-space landing loses the dice-phase
 * `moved`/`earth-grant` events. The planner therefore keys off the observed
 * position delta (`from` → `to`) and uses whatever events survived as
 * disambiguation, with geometric fallbacks (a forward move that wraps past
 * Earth always pays the grant; a warp destination is always a corner).
 */

/** Per-tile duration of the enhanced tile-by-tile step (spec: ~90–110ms). */
export const STEP_MS = 100;
/** Duration of a wormhole warp jump (token fade-out/in + streak). */
export const WARP_JUMP_MS = 260;
/** Duration of a card teleport jump. */
export const TELEPORT_JUMP_MS = 220;

export type MoveKind = "step" | "warp" | "teleport";

export interface ChoreoMove {
	readonly kind: MoveKind;
	readonly from: number;
	readonly to: number;
	/** Tiles visited in order (excl. `from`, incl. `to`). Empty for jumps. */
	readonly path: readonly number[];
}

export type FxCue =
	| { readonly kind: "warp-streak"; readonly from: number; readonly to: number }
	| { readonly kind: "vortex"; readonly at: number }
	| { readonly kind: "grant-badge"; readonly amount: number; readonly at: number };

export interface Episode {
	/** Monotonic counter so repeated identical moves still re-trigger effects. */
	readonly seq: number;
	readonly playerId: string;
	/** Ordered movement segments; the last one ends at the settled position. */
	readonly moves: readonly ChoreoMove[];
	/** Board-anchored effects spawned alongside the movement. */
	readonly cues: readonly FxCue[];
}

let episodeSeq = 0;
let recorded: Episode | null = null;

/** Test-seam observability: the most recent planned episode (any mode). */
export function getRecordedEpisode(): Episode | null {
	return recorded;
}

/** Forward ring path from `from` to `to` (clockwise, excl. from, incl. to). */
export function ringPath(from: number, to: number): number[] {
	const steps = (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const path: number[] = [];
	for (let i = 1; i <= steps; i += 1) path.push((from + i) % BOARD_SIZE);
	return path;
}

/** Backward ring path from `from` to `to` (counter-clockwise). */
export function reverseRingPath(from: number, to: number): number[] {
	const steps = (((from - to) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	const path: number[] = [];
	for (let i = 1; i <= steps; i += 1)
		path.push((((from - i) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE);
	return path;
}

/**
 * Plan the episode for one player whose position changed `from` → `to`.
 * Returns null when nothing is worth animating (should not happen for a real
 * delta, but keeps the driver defensive).
 */
export function planEpisode(
	playerId: string,
	from: number,
	to: number,
	events: readonly MoveEvent[],
): Episode | null {
	if (from === to) return null;

	const moved = events.find(
		(e): e is Extract<MoveEvent, { type: "moved" }> =>
			e.type === "moved" && e.playerId === playerId,
	);
	const warped = events.find(
		(e): e is Extract<MoveEvent, { type: "warped" }> =>
			e.type === "warped" && e.playerId === playerId,
	);
	const cardDrawn = events.some((e) => e.type === "card-drawn" && e.playerId === playerId);
	const cardEffect = events.find(
		(e): e is Extract<MoveEvent, { type: "card-effect" }> =>
			e.type === "card-effect" && e.playerId === playerId,
	);
	const grant = events.find(
		(e): e is Extract<MoveEvent, { type: "earth-grant" }> =>
			e.type === "earth-grant" && e.playerId === playerId,
	);
	const trapped = events.some((e) => e.type === "trapped" && e.playerId === playerId);

	const moves: ChoreoMove[] = [];
	const cues: FxCue[] = [];
	const badge = (amount: number): void => {
		if (!cues.some((c) => c.kind === "grant-badge")) {
			cues.push({ kind: "grant-badge", amount, at: EARTH_INDEX });
		}
	};

	if (moved !== undefined && moved.from === from) {
		// Dice-only move: events survived intact (no card relocation). When a
		// warp follows, the dice step ends at the warp origin, not the final
		// position — the warp jump covers the rest.
		const diceLanded = warped !== undefined ? warped.from : to;
		moves.push({ kind: "step", from, to: diceLanded, path: ringPath(from, diceLanded) });
		// A forward dice move wraps past Earth exactly when to < from (a warp
		// into Earth also ends below `from`; the surviving grant event covers it).
		if (to < from) badge(grant?.amount ?? EARTH_PAYOUT);
	} else if (moved !== undefined) {
		// Card episode: the dice portion (from → card space) lost its events;
		// the surviving `moved` is the card's, from the card space.
		const cardSpace = moved.from;
		moves.push({ kind: "step", from, to: cardSpace, path: ringPath(from, cardSpace) });
		if (cardSpace < from) badge(EARTH_PAYOUT); // dice wrapped; its grant event was replaced
		const effect =
			cardEffect !== undefined &&
			(cardEffect.effect.kind === "move" ||
				cardEffect.effect.kind === "advance" ||
				cardEffect.effect.kind === "back")
				? cardEffect.effect
				: null;
		if (effect !== null) {
			if (effect.kind === "move") {
				const dest = ((effect.to % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
				moves.push({ kind: "teleport", from: cardSpace, to: dest, path: [] });
				// Teleports never pay the Mission Grant, even wrapping past Earth.
			} else if (effect.kind === "advance") {
				const dest = (cardSpace + effect.steps) % BOARD_SIZE;
				moves.push({ kind: "step", from: cardSpace, to: dest, path: ringPath(cardSpace, dest) });
				if (cardSpace + effect.steps >= BOARD_SIZE) badge(grant?.amount ?? EARTH_PAYOUT);
			} else {
				const dest = (((cardSpace - effect.steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
				moves.push({
					kind: "step",
					from: cardSpace,
					to: dest,
					path: reverseRingPath(cardSpace, dest),
				});
			}
		}
	} else if (cardDrawn) {
		// Dice landed on a card space and the card did not move the player:
		// the dice `moved` was replaced, so reconstruct the step from the delta.
		moves.push({ kind: "step", from, to, path: ringPath(from, to) });
		if (to < from) badge(EARTH_PAYOUT);
	} else {
		// No engine move at all (test seam teleport / resume artifact): quick jump.
		moves.push({ kind: "teleport", from, to, path: [] });
	}

	if (warped !== undefined) {
		moves.push({ kind: "warp", from: warped.from, to: warped.to, path: [] });
		cues.push({ kind: "warp-streak", from: warped.from, to: warped.to });
	}
	if (trapped) cues.push({ kind: "vortex", at: BLACK_HOLE_INDEX });
	// A warp into Earth (21 → 7) grants via the surviving event; fold it in.
	if (grant !== undefined) badge(grant.amount);

	// Canonical cue order (spawn is simultaneous; order keeps plans deterministic).
	const CUE_PRIORITY: Record<FxCue["kind"], number> = {
		"warp-streak": 0,
		vortex: 1,
		"grant-badge": 2,
	};
	cues.sort((a, b) => CUE_PRIORITY[a.kind] - CUE_PRIORITY[b.kind]);

	if (moves.length === 0) return null;
	episodeSeq += 1;
	const episode: Episode = { seq: episodeSeq, playerId, moves, cues };
	recorded = episode;
	return episode;
}

/* ── Tween timeline (pure: the driver maps it to WAAPI keyframes) ── */

export interface TweenKeyframe {
	readonly offset: number;
	readonly left: number;
	readonly top: number;
	readonly opacity: number;
	readonly scale: number;
	readonly easing: string;
}

export interface TweenPlan {
	readonly keyframes: readonly TweenKeyframe[];
	readonly durationMs: number;
}

const STEP_EASING = "cubic-bezier(0.45, 0.05, 0.55, 0.95)";
const JUMP_EASING_IN = "cubic-bezier(0.5, 0, 1, 1)";
const JUMP_EASING_OUT = "cubic-bezier(0, 0, 0.4, 1)";

interface RawKeyframe {
	readonly t: number;
	readonly space: number;
	readonly opacity: number;
	readonly scale: number;
	readonly easing: string;
}

/**
 * Build a normalized keyframe timeline for an episode. `centerOf` maps a tile
 * index to board percentages for the moving player's slot. The final keyframe
 * always lands on the settled position (the token's inline style takes over
 * seamlessly when the animation ends).
 */
export function buildTween(
	episode: Episode,
	centerOf: (space: number) => { left: number; top: number },
	finalTo: number,
): TweenPlan {
	const raw: RawKeyframe[] = [];
	let t = 0;

	for (const move of episode.moves) {
		if (move.kind === "step") {
			raw.push({ t, space: move.from, opacity: 1, scale: 1, easing: STEP_EASING });
			for (const tile of move.path) {
				t += STEP_MS;
				raw.push({ t, space: tile, opacity: 1, scale: 1, easing: STEP_EASING });
			}
		} else {
			const duration = move.kind === "warp" ? WARP_JUMP_MS : TELEPORT_JUMP_MS;
			// Fade/scale out at the origin, reappear at the destination.
			raw.push({ t, space: move.from, opacity: 1, scale: 1, easing: JUMP_EASING_IN });
			raw.push({
				t: t + duration * 0.38,
				space: move.from,
				opacity: 0,
				scale: 0.5,
				easing: JUMP_EASING_IN,
			});
			raw.push({
				t: t + duration * 0.55,
				space: move.to,
				opacity: 0,
				scale: 0.55,
				easing: JUMP_EASING_OUT,
			});
			raw.push({ t: t + duration, space: move.to, opacity: 1, scale: 1, easing: STEP_EASING });
			t += duration;
		}
	}

	// Safety: the timeline must end on the settled position.
	const last = raw[raw.length - 1];
	if (last === undefined || last.space !== finalTo) {
		raw.push({ t, space: finalTo, opacity: 1, scale: 1, easing: STEP_EASING });
	}
	if (raw.length < 2) {
		// Degenerate: single jump from → to.
		raw.unshift({
			t: 0,
			space: episode.moves[0]?.from ?? finalTo,
			opacity: 1,
			scale: 1,
			easing: STEP_EASING,
		});
	}

	const total = t;
	const keyframes: TweenKeyframe[] = raw.map((kf) => {
		const center = centerOf(kf.space);
		return {
			offset: total > 0 ? kf.t / total : 1,
			left: center.left,
			top: center.top,
			opacity: kf.opacity,
			scale: kf.scale,
			easing: kf.easing,
		};
	});
	return { keyframes, durationMs: total };
}
