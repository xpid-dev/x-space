/**
 * Pending-resolution guard — the single source of truth for whether a
 * write transition may run while an auction or trade is open.
 *
 * While `pendingAuction` or `pendingTrade` is non-null the match is held:
 * no rolls, no end turns, no buys, no rent, no liquidation. The only
 * transitions allowed in this state are the auction/trade transitions
 * themselves (startAuction / placeBid / dropOut / offerTrade /
 * acceptTrade / declineTrade), which own the held state.
 *
 * Pure TypeScript: no Svelte, no DOM.
 */

import type { GameState } from "./types";

/** True while the match is held by a pending resolution. */
export function isBlocked(state: GameState): boolean {
	return state.pendingAuction !== null || state.pendingTrade !== null;
}
