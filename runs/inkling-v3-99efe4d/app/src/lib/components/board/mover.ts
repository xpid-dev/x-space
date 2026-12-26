/**
 * Mover animation — the ship glides from its origin cell to its final position.
 *
 * Pure view-layer: DOM + Web Animations API + SFX. The engine stays untouched.
 * When the match is running under `prefers-reduced-motion` or the move has no
 * steps, the animation is a no-op and the mover settles instantly.
 */

import { sfxBlackHoleRumble, sfxCredits, sfxStep, sfxWarp } from "$lib/audio/sfx";
import type { MoveRecord } from "$lib/engine/types";
import { spaceCenter } from "./geometry";

export interface MoverAnimationOptions {
	board: HTMLElement;
	move: MoveRecord;
	color: string;
	/** The ship's actual final position (may differ from the landing via card effects). */
	finalPosition: number;
	prefersReducedMotion: () => boolean;
	/**
	 * Enhanced Visuals path — per-cell trail dots and a glowing mover.
	 * Still honors prefers-reduced-motion itself (kill-switch).
	 */
	enhanced?: boolean;
}

/** Black Hole is index 14; Earth is index 0 — both known constants. */
const BLACK_HOLE_INDEX = 14;
const EARTH_INDEX = 0;

/**
 * Animate the mover ship. Resolves once the mover is removed; never rejects.
 * SFX are fired from inside the animation (step pulses, warp, rumble, credit chime).
 */
export async function animateMover({
	board,
	move,
	color,
	finalPosition,
	prefersReducedMotion,
	enhanced = false,
}: MoverAnimationOptions): Promise<void> {
	const reduced = prefersReducedMotion();
	const steps = move.path.length;
	if (reduced || steps <= 1 || move.from === move.to) {
		// Reduced motion / no-op moves — settle instantly, no mover, no SFX.
		return;
	}

	const start = spaceCenter(move.from);
	const mover = document.createElement("div");
	mover.className = "mover";
	// Enhanced Visuals — a glowing mover (trail dots spawn per-cell inside the walks).
	if (enhanced && !reduced) mover.classList.add("mover--enhanced");
	mover.style.setProperty("--mover-color", color);
	mover.style.left = `${start.x}%`;
	mover.style.top = `${start.y}%`;
	board.appendChild(mover);

	const useEnhanced = enhanced && !reduced;

	try {
		if (move.warped) {
			await animateWarp(mover, move, start, board, color, useEnhanced);
		} else {
			await animateWalk(mover, move, start, board, color, reduced, useEnhanced);
		}
		// Card effects may move the ship after landing (Black Hole, The Moon, etc.)
		const finalPos = move.warped ? move.to : finalPosition;
		if (finalPos !== move.to && !reduced) {
			await animateGlide(mover, move, finalPos);
		}
	} catch {
		// Animation aborted (reduced motion, unmounting) — settle instantly.
	} finally {
		mover.remove();
	}

	// Resolve effects — fire SFX after the animation settles.
	if (reduced) return;
	if (finalPosition === BLACK_HOLE_INDEX || (move.warped && move.to === BLACK_HOLE_INDEX)) {
		sfxBlackHoleRumble();
	}
	if (move.earthCredits > 0 || (move.landedOn === EARTH_INDEX && move.earthCredits === 0)) {
		sfxCredits();
	}
}

/** One soft trail-dot per stepped cell — Enhanced Visuals only. */
function spawnTrail(board: HTMLElement, cells: number[], color: string, duration: number): void {
	if (cells.length === 0) return;
	const stepMs = duration / Math.min(cells.length, 14);
	cells.slice(0, 12).forEach((index, i) => {
		const delay = Math.max(0, (i + 1) * stepMs - 40);
		const c = spaceCenter(index);
		const dot = document.createElement("div");
		dot.className = "trail-dot";
		dot.style.left = `${c.x}%`;
		dot.style.top = `${c.y}%`;
		dot.style.setProperty("--trail-color", color);
		board.appendChild(dot);
		const animation = dot.animate(
			[
				{ opacity: 0, transform: "translate(-50%, -50%) scale(0.6)" },
				{ opacity: 0.85, transform: "translate(-50%, -50%) scale(1)", offset: 0.3 },
				{ opacity: 0, transform: "translate(-50%, -50%) scale(2.6)" },
			],
			{ duration: 480, delay, easing: "ease-out", fill: "both" },
		);
		animation.finished.then(() => dot.remove()).catch(() => dot.remove());
	});
}

/** Per-tile thud pulses — one soft step per path cell, scaled to the move length. */
function scheduleSteps(count: number, duration: number, reduced: boolean): void {
	if (reduced || count <= 0) return;
	const stepMs = duration / Math.min(count, 14);
	for (let i = 0; i < count; i++) {
		const delay = (i + 1) * stepMs;
		// Clamp timeouts so a pathological move can't queue 100s of timers.
		if (delay > 2400) return;
		setTimeout(() => sfxStep(), delay);
	}
}

async function animateGlide(mover: HTMLDivElement, move: MoveRecord, finalPos: number) {
	const from = spaceCenter(move.to);
	const dest = spaceCenter(finalPos);
	mover.style.left = `${from.x}%`;
	mover.style.top = `${from.y}%`;
	const glide = mover.animate(
		[
			{
				left: `${from.x}%`,
				top: `${from.y}%`,
				opacity: 1,
				transform: "translate(-50%, -50%) scale(1)",
			},
			{
				left: `${dest.x}%`,
				top: `${dest.y}%`,
				opacity: 1,
				transform: "translate(-50%, -50%) scale(1.22)",
			},
			{
				left: `${dest.x}%`,
				top: `${dest.y}%`,
				opacity: 1,
				transform: "translate(-50%, -50%) scale(1)",
			},
		],
		{ duration: 460, easing: "cubic-bezier(0.22, 0.9, 0.3, 1)", fill: "both" },
	);
	await glide.finished;
}

async function animateWalk(
	mover: HTMLDivElement,
	move: MoveRecord,
	start: { x: number; y: number },
	board: HTMLElement,
	color: string,
	reduced: boolean,
	enhanced: boolean,
) {
	const frames: Keyframe[] = [
		{ left: `${start.x}%`, top: `${start.y}%`, transform: "translate(-50%, -50%) scale(1)" },
	];
	for (const index of move.path) {
		const c = spaceCenter(index);
		frames.push({
			left: `${c.x}%`,
			top: `${c.y}%`,
			transform: "translate(-50%, -50%) scale(1.12)",
		});
	}
	const last = spaceCenter(move.to);
	frames.push({
		left: `${last.x}%`,
		top: `${last.y}%`,
		transform: "translate(-50%, -50%) scale(1)",
	});

	const duration = Math.min(Math.max(move.path.length * 120, 340), 1400);
	scheduleSteps(move.path.length, duration, reduced);
	if (enhanced) spawnTrail(board, move.path, color, duration);
	const animation = mover.animate(frames, { duration, easing: "ease-in-out", fill: "both" });
	await animation.finished;
}

async function animateWarp(
	mover: HTMLDivElement,
	move: MoveRecord,
	start: { x: number; y: number },
	board: HTMLElement,
	color: string,
	enhanced: boolean,
) {
	// Warp through the landing cell, then hop to the destination.
	sfxWarp();
	const landingCells = move.path.slice(0, -1);
	const frames: Keyframe[] = [
		{ left: `${start.x}%`, top: `${start.y}%`, transform: "translate(-50%, -50%) scale(1)" },
	];
	for (const index of landingCells) {
		const c = spaceCenter(index);
		frames.push({ left: `${c.x}%`, top: `${c.y}%`, transform: "translate(-50%, -50%) scale(1.1)" });
	}

	const walkMs = Math.min(landingCells.length * 110, 950);
	if (landingCells.length > 0) {
		if (enhanced) spawnTrail(board, landingCells, color, walkMs);
		const walk = mover.animate(frames, { duration: walkMs, easing: "ease-in-out", fill: "both" });
		await walk.finished;
	}

	// Fade pulse at the landing cell.
	const landed = spaceCenter(move.landedOn);
	mover.style.left = `${landed.x}%`;
	mover.style.top = `${landed.y}%`;
	const pulse = mover.animate(
		[
			{ opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
			{ opacity: 0, transform: "translate(-50%, -50%) scale(1.7)" },
		],
		{ duration: 220, easing: "ease-in", fill: "both" },
	);
	await pulse.finished;

	// Jump to the destination and fade back in.
	const dest = spaceCenter(move.to);
	mover.style.left = `${dest.x}%`;
	mover.style.top = `${dest.y}%`;
	const appear = mover.animate(
		[
			{ opacity: 0, transform: "translate(-50%, -50%) scale(0.55)" },
			{ opacity: 1, transform: "translate(-50%, -50%) scale(1.18)" },
			{ opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
		],
		{ duration: 340, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)", fill: "both" },
	);
	await appear.finished;
}
