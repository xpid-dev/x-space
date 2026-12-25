import { dropBidder } from "./auction";
import type { GameState } from "./types";

/**
 * Test-only helper: drops every bidder in turn so a pending auction settles
 * without a winner. Keeps tests focused on unrelated mechanics that happen to
 * land on an unowned sector with a solvent opponent.
 */
export function settleAuction(state: GameState): GameState {
	let current = state;
	for (let guard = 0; guard < 16; guard += 1) {
		if (current.phase !== "auction" || !current.pendingAuction) return current;
		const next = dropBidder(current);
		if (next === current) return current;
		current = next;
	}
	return current;
}
