/**
 * Shared reactive state for the game store (docs/ENGINEERING.md §1).
 * Split from game.svelte.ts and choreography.ts so each module stays
 * cohesive under the ratchet's per-file budget.
 */
import { isMuted } from "$lib/audio/sfx";
import type { DiceRoll, GameState, TradeOffer, TurnEvent } from "$lib/engine/types";

export type Screen = "setup" | "resume" | "board" | "help";

/** Whose turn the handoff banner announces (null when idle). */
export interface HandoffCue {
	readonly playerId: number;
	/** Monotonic per handoff so the banner replays its beat each time. */
	readonly seq: number;
}

export interface StoreState {
	screen: Screen;
	/** Screen to return to when the Help manual closes (M3). */
	helpFrom: Exclude<Screen, "help">;
	game: GameState | null;
	/** True while choreography is playing (inputs locked). */
	busy: boolean;
	diceRoll: DiceRoll | null;
	diceTumbling: boolean;
	diceSettled: boolean;
	/** View-layer displayed positions (animate toward settled engine state). */
	displayPos: Record<number, number>;
	flyingId: number | null;
	/** Increments per hop so the ship token can replay its lift animation. */
	hopTick: number;
	hopMs: number;
	fx: "warp" | "capture" | null;
	warpPair: { from: number; to: number } | null;
	captureAt: number | null;
	flybyActive: boolean;
	lastEvents: readonly TurnEvent[];
	/**
	 * Log prefix revealed to the view. The engine log stays append-only;
	 * new lines are withheld until the arrival beat so the dispatch log
	 * never spoils the dice/flight choreography (QA-3).
	 */
	stagedLog: readonly string[];
	/** Most recent construction lock-in cue for the tile FX (view-only). */
	buildFx: { tile: number; tier: "outpost" | "starbase" } | null;
	/** Turn-handoff banner cue (M3); null when no banner is showing. */
	handoff: HandoffCue | null;
	/** Tile under the Sector Tactical Dossier inspector (M4); null = closed. */
	inspectedTile: number | null;
	/**
	 * M7: a trade proposal parked for human-recipient review (hotseat).
	 * View-layer only — trades are atomic engine transitions, so nothing
	 * half-finished ever reaches the save schema.
	 */
	pendingTrade: TradeOffer | null;
	/**
	 * M7: verdict of the most recent AI-recipient proposal (dialog feedback;
	 * null while composing, "accepted"/"declined" after an AI verdict).
	 */
	tradeVerdict: "accepted" | "declined" | null;
	/**
	 * Reactive mirror of the sfx mute preference (sfx.ts owns the truth —
	 * this only drives UI reactivity; toggleMute() is the sole writer).
	 */
	muted: boolean;
}

export const state = $state<StoreState>({
	screen: "setup",
	helpFrom: "setup",
	game: null,
	busy: false,
	diceRoll: null,
	diceTumbling: false,
	diceSettled: false,
	displayPos: {},
	flyingId: null,
	hopTick: 0,
	hopMs: 0,
	fx: null,
	warpPair: null,
	captureAt: null,
	flybyActive: false,
	lastEvents: [],
	stagedLog: [],
	buildFx: null,
	handoff: null,
	inspectedTile: null,
	pendingTrade: null,
	tradeVerdict: null,
	muted: isMuted(),
});
