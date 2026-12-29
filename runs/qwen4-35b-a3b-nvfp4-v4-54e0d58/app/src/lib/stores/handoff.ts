import type { PlayerState } from "$lib/engine/types";

/**
 * Hotseat turn-handoff banner payload. The seq counter drives re-announce
 * (a new banner for the same player restarts the exit animation) and the
 * auto-dismiss timer in TurnHandoff.svelte. Pure view-layer presentation —
 * the engine never sees it.
 */
export interface Handoff {
	readonly seq: number;
	readonly playerId: string;
	readonly name: string;
	readonly colorIndex: number;
	readonly iconIndex: number;
}

let nextSeq = 0;

/** Build the banner payload for `player`, or null when nobody is up (skipped,
 * eliminated, or an AI seat — AI turns are paced by the ai.svelte.ts driver
 * and surfaced by the HUD's "AI Pilot acting" indicator instead). */
export function buildHandoff(player: PlayerState | null): Handoff | null {
	if (!player || player.bankrupt || player.controller === "ai") return null;
	nextSeq += 1;
	return {
		seq: nextSeq,
		playerId: player.id,
		name: player.name,
		colorIndex: player.colorIndex,
		iconIndex: player.iconIndex,
	};
}
