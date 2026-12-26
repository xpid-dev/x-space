/**
 * Enhanced visual effects — Wormhole Warp, Black Hole Pull, Earth Flyby.
 *
 * Pure view-layer: the selector `effectsForMove` is a pure function of the
 * move record and the ship's post-settle final position (the final position
 * is what the baseline mover rumbles on too — card effects can move the
 * ship into the Black Hole after the landing). `fireEffects` paints the DOM
 * seeders; every seeder is a no-op under reduced motion.
 *
 * Gameplay never waits on effects — they are additive decoration, fired
 * once per move, keyed by the move identity at the dispatch site.
 */

import { BLACK_HOLE_INDEX, EARTH_INDEX } from "$lib/engine/board";
import type { MoveRecord } from "$lib/engine/types";
import { spaceCenter } from "./geometry";

export type EffectKind = "warp-flash" | "black-hole-vortex" | "earth-flyby";

/**
 * Pure selector: which effects this move should trigger.
 *
 *  - `warp-flash` — the ship warped through a wormhole (landed, then jumped).
 *  - `black-hole-vortex` — the ship is in the Black Hole after the move,
 *    whether because it landed there (trapped) or a card sent it there.
 *  - `earth-flyby` — the move earned Mission Grant credits (+200 per Earth
 *    crossing — a Wormhole Beta warp crosses Earth and pays too).
 *
 * `finalPosition` is the ship's post-settle position — the same value the
 * baseline mover uses when deciding whether to glide after the landing.
 */
export function effectsForMove(move: MoveRecord, finalPosition: number): EffectKind[] {
	const effects: EffectKind[] = [];
	if (move.warped) effects.push("warp-flash");
	if (finalPosition === BLACK_HOLE_INDEX) effects.push("black-hole-vortex");
	if (move.earthCredits > 0) effects.push("earth-flyby");
	return effects;
}

export interface FireEffectsOptions {
	/** The board container the effects paint into (absolute positioning). */
	board: HTMLElement;
	/** Disable everything (reduced motion) — required kill-switch. */
	reduceMotion: boolean;
}

/** A cancellable seeder handle — `cancel()` removes the element immediately. */
export interface EffectHandle {
	cancel(): void;
}

interface SpawnOptions {
	className: string;
	style: Record<string, string>;
	testId: string;
	text?: string;
	keyframes: Keyframe[];
	duration: number;
	easing?: string;
}

/**
 * Paint every matching effect into the board. Returns one handle per
 * seeder; `handle.cancel()` removes the element immediately.
 *
 * Effects are best-effort decoration: each seeder is independent, and a
 * failure in one never prevents the others from firing.
 */
export function fireEffects(
	move: MoveRecord,
	finalPosition: number,
	options: FireEffectsOptions,
): EffectHandle[] {
	if (options.reduceMotion) return [];
	const board = options.board;
	const kinds = effectsForMove(move, finalPosition);
	const handles: EffectHandle[] = [];

	const spawn = ({ className, style, testId, text, keyframes, duration, easing }: SpawnOptions) => {
		const el = document.createElement("div");
		el.className = className;
		for (const [key, value] of Object.entries(style)) {
			el.style.setProperty(key, value);
		}
		el.dataset.testid = testId;
		el.setAttribute("aria-hidden", "true");
		el.style.pointerEvents = "none";
		if (text !== undefined) el.textContent = text;
		board.appendChild(el);
		const animation = el.animate(keyframes, {
			duration,
			easing: easing ?? "ease-out",
			fill: "both",
		});
		animation.finished.then(() => el.remove()).catch(() => el.remove());
		handles.push({
			cancel: () => {
				animation.cancel();
				el.remove();
			},
		});
	};

	if (kinds.includes("warp-flash")) {
		spawn({
			className: "fx-warp-flash",
			style: {},
			testId: "effect-warp-flash",
			keyframes: [
				{ opacity: 0, transform: "scaleY(0.55)" },
				{ opacity: 1, transform: "scaleY(1)", offset: 0.35 },
				{ opacity: 0, transform: "scaleY(1.05)" },
			],
			duration: 950,
			easing: "ease-out",
		});
	}

	if (kinds.includes("black-hole-vortex")) {
		const center = spaceCenter(BLACK_HOLE_INDEX);
		spawn({
			className: "fx-vortex",
			style: { left: `${center.x}%`, top: `${center.y}%` },
			testId: "effect-vortex",
			keyframes: [
				{ opacity: 0, transform: "translate(-50%, -50%) scale(0.35) rotate(0deg)" },
				{ opacity: 1, transform: "translate(-50%, -50%) scale(1.15) rotate(180deg)" },
				{ opacity: 0.9, transform: "translate(-50%, -50%) scale(1.35) rotate(340deg)" },
			],
			duration: 1500,
			easing: "cubic-bezier(0.3, 0.7, 0.3, 1)",
		});
	}

	if (kinds.includes("earth-flyby")) {
		const center = spaceCenter(EARTH_INDEX);
		spawn({
			className: "fx-earth-badge",
			style: { left: `${center.x}%`, top: `${center.y}%` },
			testId: "effect-earth-flyby",
			text: `+${move.earthCredits} CR`,
			keyframes: [
				{ opacity: 0, transform: "translate(-50%, -50%) translateY(16px) scale(0.7)" },
				{ opacity: 1, transform: "translate(-50%, -50%) translateY(-12px) scale(1.12)" },
				{ opacity: 0, transform: "translate(-50%, -50%) translateY(-34px) scale(1)" },
			],
			duration: 1500,
			easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
		});
	}

	return handles;
}
