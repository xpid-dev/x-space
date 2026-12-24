import type { LandingPrompt } from "$lib/engine/types";

/**
 * View-layer state types for the game store, split out of `game.svelte.ts`
 * against the LOC ratchet. These are pure types (no Svelte runtime) so the
 * board/HUD components can import them without pulling the store into their
 * module graph. The store re-exports them to keep its public surface intact.
 */

/** One animated ship move: the ring transition plus the view's one-shot nonce. */
export interface MoveRecord {
	readonly playerId: number;
	/** Ring index before the roll. */
	readonly from: number;
	/** Ring index after all landing effects (post-warp). */
	readonly to: number;
	/** True when a wormhole moved the ship beyond the rolled landing. */
	readonly warped: boolean;
	/** Earth Mission Grant awarded this roll (0, 200, or 400). */
	readonly grant: number;
	/** Monotonic counter — lets the view retrigger one-shot animations. */
	readonly nonce: number;
}

/** Landing decision awaiting the player (the engine's LandingPrompt). */
export type PendingPrompt = LandingPrompt;

/** Hotseat turn-handoff beacon: bumped whenever the active player changes. */
export interface Handoff {
	/** Monotonic counter — the banner retriggers one-shot entrance/exit. */
	readonly nonce: number;
	readonly playerId: number;
	readonly name: string;
}
