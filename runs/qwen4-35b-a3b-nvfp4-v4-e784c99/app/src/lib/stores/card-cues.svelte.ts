/**
 * View-layer cue helpers for M3: the staged card-dispatch log (QA-3
 * pattern — new lines are withheld until the flip/commit beat settles) and
 * the turn-handoff banner cue. Pure timer/state writes; the engine never
 * animates and never sees these.
 */

import { prefersReducedMotion } from "$lib/motion/capabilities";
import { state } from "./store-state.svelte";

/** Card reveal staging: dispatch lines land once the flip completes (§5 beat 6). */
const CARD_DRAW_REVEAL_MS = 900;
const CARD_COMMIT_REVEAL_MS = 420;

let cardRevealTimer: ReturnType<typeof setTimeout> | null = null;
let handoffSeq = 0;

export function releaseCardRevealTimer(): void {
	if (cardRevealTimer !== null) {
		clearTimeout(cardRevealTimer);
		cardRevealTimer = null;
	}
}

/** Withhold new dispatch lines until the card beat settles (0ms reduced). */
export function stageCardLines(
	prevLog: readonly string[],
	revealed: readonly string[],
	kind: "draw" | "commit",
): void {
	releaseCardRevealTimer();
	state.stagedLog = prevLog;
	if (prefersReducedMotion()) {
		state.stagedLog = revealed;
		return;
	}
	const delay = kind === "draw" ? CARD_DRAW_REVEAL_MS : CARD_COMMIT_REVEAL_MS;
	cardRevealTimer = setTimeout(() => {
		state.stagedLog = revealed;
		cardRevealTimer = null;
	}, delay);
}

/** Announces the next commander (handoff banner cue, M3). */
export function signalHandoff(playerId: number): void {
	handoffSeq += 1;
	state.handoff = { playerId, seq: handoffSeq };
}

export function clearHandoff(): void {
	state.handoff = null;
}
