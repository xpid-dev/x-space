/**
 * View-layer choreography director (docs/DESIGN-BRIEF.md §5): staged 3D
 * dice tumble → tile-by-tile flight → special beats, played toward
 * already-settled engine state. Pure timing/state writes — the engine never
 * animates. Bumping the generation token cancels every queued beat.
 */

import { playSfx } from "$lib/audio/sfx";
import type { DiceRoll, GameState, TurnEvent } from "$lib/engine/types";
import { prefersReducedMotion } from "$lib/motion/capabilities";
import { instantPacing, planPacing } from "$lib/motion/pacing";
import { graphics } from "./graphics.svelte";
import { state } from "./store-state.svelte";

/** Choreography generation token — bumping it cancels all queued beats. */
let seq = 0;

export function cancelChoreography(): void {
	seq += 1;
}

/** Enhanced Visuals are presentation-only and never coexist with reduced motion. */
function enhancedVisuals(): boolean {
	return !prefersReducedMotion() && graphics.mode === "enhanced";
}

export async function wait(ms: number, token: number): Promise<boolean> {
	if (ms <= 0) return token === seq;
	await new Promise<void>((resolve) => setTimeout(resolve, ms));
	return token === seq;
}

export function resetDiceView(): void {
	state.diceRoll = null;
	state.diceTumbling = false;
	state.diceSettled = false;
}

export function resetView(game: GameState): void {
	state.displayPos = Object.fromEntries(game.players.map((p) => [p.id, p.pos]));
	state.flyingId = null;
	state.fx = null;
	state.warpPair = null;
	state.captureAt = null;
	state.flybyActive = false;
	state.buildFx = null;
	state.busy = false;
	resetDiceView();
}

async function flyby(token: number, ms: number): Promise<void> {
	state.flybyActive = true;
	playSfx("credits"); // Earth Mission Grant chime rides the pass beat.
	await wait(ms, token);
	if (token === seq) state.flybyActive = false;
}

/** Plays the staged turn choreography toward already-settled engine state. */
export async function playTurn(
	prev: GameState,
	events: readonly TurnEvent[],
	roll: DiceRoll,
): Promise<void> {
	const token = seq;
	const playerId = prev.currentPlayerIndex;
	const prevPos = prev.players[playerId]?.pos ?? 0;
	const steps = roll.d1 + roll.d2;
	const warp = events.find((e): e is Extract<TurnEvent, { type: "warp" }> => e.type === "warp");
	const capture = events.find(
		(e): e is Extract<TurnEvent, { type: "capture" }> => e.type === "capture",
	);
	const grantViaWarp = events.some((e) => e.type === "earthGrant" && e.via === "warp");
	const pacing = prefersReducedMotion()
		? instantPacing()
		: planPacing(steps, Boolean(warp), Boolean(capture), enhancedVisuals());
	state.hopMs = pacing.hop;

	// Beat 1 — 3D dice tumble + settle hold.
	state.diceRoll = roll;
	state.diceTumbling = true;
	state.diceSettled = false;
	playSfx("diceRoll");
	if (!(await wait(pacing.tumble, token))) return;
	state.diceTumbling = false;
	state.diceSettled = true;
	playSfx("diceLock");
	if (!(await wait(pacing.hold, token))) return;

	// Beat 2 — readable tile-by-tile flight (never a teleport).
	state.flyingId = playerId;
	for (let i = 1; i <= steps; i += 1) {
		state.displayPos[playerId] = (prevPos + i) % 28;
		state.hopTick += 1;
		playSfx("hop", { step: i });
		if (state.displayPos[playerId] === 0 && !grantViaWarp) {
			void flyby(token, pacing.flyby); // concurrent with the pass
		}
		if (!(await wait(pacing.hop, token))) return;
	}

	// Beat 3 — wormhole warp streak to the paired portal.
	if (warp) {
		playSfx("warp");
		state.fx = "warp";
		state.warpPair = { from: warp.from, to: warp.to };
		state.displayPos[playerId] = warp.to;
		state.hopTick += 1;
		if (grantViaWarp) void flyby(token, pacing.flyby);
		if (!(await wait(pacing.warp, token))) return;
		state.fx = null;
		state.warpPair = null;
	}

	// Beat 4 — arrival pause so the player reads the arrival space.
	if (!(await wait(pacing.arrival, token))) return;

	// Beat 5 — Black Hole capture spiral.
	if (capture) {
		playSfx("blackHole");
		state.fx = "capture";
		state.captureAt = capture.at;
		if (!(await wait(pacing.capture, token))) return;
		state.fx = null;
		state.captureAt = null;
	}

	state.displayPos[playerId] = prevPos; // overwritten below by settle
	const settled = state.game?.players[playerId]?.pos;
	if (typeof settled === "number") state.displayPos[playerId] = settled;
	state.flyingId = null;
}

/** Per-hop duration for card-driven movement (snappier than a dice flight). */
const CARD_HOP_MS = 140;
const CARD_STREAK_MS = 750;
const CARD_CAPTURE_MS = 600;
/** Enhanced set-piece bands for card-driven warp/capture beats (DESIGN-BRIEF §5). */
const CARD_STREAK_MS_ENHANCED = 850;
const CARD_CAPTURE_MS_ENHANCED = 800;

/**
 * Plays the choreography for a committed card beat: tile-by-tile hops for
 * advance/retreat, a warp-style streak for jumps, then the capture spiral
 * when the card trapped the ship. Never chains landing resolution.
 */
export async function playCardBeat(
	playerId: number,
	prevPos: number,
	events: readonly TurnEvent[],
): Promise<void> {
	const token = seq;
	const reduced = prefersReducedMotion();
	const enhanced = !reduced && graphics.mode === "enhanced";
	const move = events.find(
		(e): e is Extract<TurnEvent, { type: "cardMove" }> => e.type === "cardMove",
	);
	const capture = events.find(
		(e): e is Extract<TurnEvent, { type: "capture" }> => e.type === "capture",
	);
	const grant = events.some((e) => e.type === "earthGrant");
	if (grant) void flyby(token, 700);

	if (move) {
		if (move.mode === "streak") {
			playSfx("warp");
			state.fx = "warp";
			state.warpPair = { from: move.from, to: move.to };
			state.displayPos[playerId] = move.to;
			state.hopTick += 1;
			const streakMs = reduced ? 0 : enhanced ? CARD_STREAK_MS_ENHANCED : CARD_STREAK_MS;
			if (!(await wait(streakMs, token))) return;
			state.fx = null;
			state.warpPair = null;
		} else {
			const dir = move.mode === "steps" ? 1 : -1;
			const span = move.mode === "steps" ? move.to - move.from : move.from - move.to;
			const steps = ((span % 28) + 28) % 28;
			const hopMs = reduced ? 0 : CARD_HOP_MS;
			state.hopMs = hopMs;
			for (let i = 1; i <= steps; i += 1) {
				state.flyingId = playerId;
				state.displayPos[playerId] = (move.from + dir * i + 56) % 28;
				state.hopTick += 1;
				playSfx("hop", { step: i });
				if (!(await wait(hopMs, token))) return;
			}
			if (!(await wait(reduced ? 0 : 180, token))) return;
			state.flyingId = null;
		}
	}

	if (capture) {
		playSfx("blackHole");
		state.fx = "capture";
		state.captureAt = capture.at;
		const captureMs = reduced ? 0 : enhanced ? CARD_CAPTURE_MS_ENHANCED : CARD_CAPTURE_MS;
		if (!(await wait(captureMs, token))) return;
		state.fx = null;
		state.captureAt = null;
	}

	const settled = state.game?.players[playerId]?.pos;
	if (typeof settled === "number") state.displayPos[playerId] = settled;
	if (typeof prevPos === "number" && settled === undefined) state.displayPos[playerId] = prevPos;
}

/**
 * Short break-orbit flight used by the manual fuel-burn escape: hops over
 * the pending roll's tiles from the trapped position, then settles.
 */
export async function playFuelFlight(
	playerId: number,
	steps: number,
	prevPos: number,
): Promise<void> {
	const token = seq;
	const pacing = prefersReducedMotion()
		? instantPacing()
		: planPacing(Math.max(1, steps), false, false, enhancedVisuals());
	state.hopMs = pacing.hop;
	for (let i = 1; i <= steps; i += 1) {
		state.flyingId = playerId;
		state.displayPos[playerId] = (prevPos + i) % 28;
		state.hopTick += 1;
		playSfx("hop", { step: i });
		if (!(await wait(pacing.hop, token))) return;
	}
	if (!(await wait(pacing.arrival, token))) return;
	state.flyingId = null;
}
