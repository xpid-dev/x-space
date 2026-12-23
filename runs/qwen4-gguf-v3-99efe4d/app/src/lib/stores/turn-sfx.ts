/**
 * Turn SFX scheduling (M7 extraction) — the dice-walk soundtrack lifted out
 * of game.svelte.ts to keep the store under the LOC ratchet while making
 * room for the M7 auction/trade dispatch. View-layer only: it schedules the
 * synthesized cues (audio/sfx.ts) and owns their timer list, so a New Game /
 * reset can cancel every pending cue (no orphaned sounds after teardown).
 */
import { playSfx, type SfxKind } from "$lib/audio/sfx";
import type { RollOutcome } from "$lib/engine/types";

let sfxTimers: number[] = [];

/** Cancels every scheduled cue (New Game / reset / match end). */
export function clearSfx(): void {
	for (const timer of sfxTimers) clearTimeout(timer);
	sfxTimers = [];
}

/** Queues one cue `delay` ms from now (tracked for clearSfx). */
export function scheduleSfx(delay: number, kind: SfxKind): void {
	sfxTimers.push(setTimeout(() => playSfx(kind), delay));
}

/**
 * Staggered roll soundtrack: dice rattle, one step blip per pip, then the
 * landing stingers (warp whoosh, Event Horizon rumble, grant chime). Audio
 * timing is independent of the token animation, so reduced-motion players
 * still hear the move.
 */
export function rollSfx(outcome: RollOutcome): void {
	clearSfx();
	playSfx("dice");
	const walkEnd = 90 + outcome.path.length * 110;
	for (let i = 0; i < outcome.path.length; i += 1) {
		scheduleSfx(90 + i * 110, "step");
	}
	if (outcome.warpedTo !== null || outcome.cardTo !== null) scheduleSfx(walkEnd, "warp");
	if (outcome.trapped || outcome.cardTrap) scheduleSfx(walkEnd + 150, "blackhole");
	if (outcome.grant > 0) scheduleSfx(walkEnd + 80, "credits");
	if (outcome.cardGrant > 0) {
		scheduleSfx(walkEnd + (outcome.cardTo !== null ? 220 : 80), "credits");
	}
}
