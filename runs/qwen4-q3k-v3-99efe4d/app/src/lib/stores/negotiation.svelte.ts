import { dropBidder, openAuction, placeBid } from "$lib/engine/auction";
import { declineTrade, executeTrade, validateTrade, withdrawTrade } from "$lib/engine/trade";
import type { TradeProposal } from "$lib/engine/types";
import type { GameStore } from "$lib/stores/game.svelte";

/**
 * Milestone 7 — the auction & trade verbs, kept out of `game.svelte.ts`
 * against the LOC ratchet. They operate on the store through its public
 * commit seam (`game.commit` / `game.playSfx` / `game.pushLog`) so persist,
 * logging, and SFX behave exactly like the core turn verbs.
 *
 * Import direction stays acyclic: `game.svelte.ts` imports these functions
 * at runtime; this module imports only the GameStore *type* (erased at
 * compile), never its runtime singleton.
 */

/**
 * View-local Trade Offer form toggle. The form is pure UI state (who to ask,
 * what to offer) — only the *sent* proposal lives on the engine GameState
 * (`pendingTrade`), which is what makes mid-trade reloads resumable.
 */
export const tradeForm = $state({ open: false });

/**
 * Opens an Orbital Auction on a space the active pilot just passed on (or
 * could not afford). Silently does nothing when the engine declines — fewer
 * than two solvent bidders emits `auction-cancelled`, which the log narrates.
 */
export function openAuctionFor(game: GameStore, spaceIndex: number): void {
	const state = game.state;
	if (state === null) return;
	const result = openAuction(state, spaceIndex);
	if (result.events.length === 0) return;
	game.commit(result);
}

/** Places the current bidder's bid (default increment, or a custom amount). */
export function auctionBid(game: GameStore, playerId: number, amount?: number): void {
	const state = game.state;
	if (state === null || state.auction === null) return;
	const result = placeBid(state, playerId, amount);
	if (result.events.length === 0) return;
	game.playSfx("bid");
	game.commit(result);
}

/** Drops the current bidder out; a win or an unowned close follows as needed. */
export function auctionDrop(game: GameStore, playerId: number): void {
	const state = game.state;
	if (state === null || state.auction === null) return;
	const result = dropBidder(state, playerId);
	if (result.events.length === 0) return;
	game.playSfx(result.events.some((event) => event.kind === "auction-won") ? "gavel" : "bid");
	game.commit(result);
}

/**
 * Validates and parks a TradeProposal on the GameState. Returns the rejection
 * reason (UI-ready copy) or null when the offer was sent.
 */
export function proposeTrade(game: GameStore, proposal: TradeProposal): string | null {
	const state = game.state;
	if (state === null) return "No match running.";
	if (state.pendingTrade !== null) return "A trade offer is already pending.";
	const validation = validateTrade(state, proposal);
	if (!validation.ok) return validation.reason;
	game.commit({
		state: { ...state, pendingTrade: proposal },
		events: [
			{
				kind: "trade-proposed",
				proposerId: proposal.proposerId,
				recipientId: proposal.recipientId,
			},
		],
	});
	return null;
}

/**
 * Resolves the pending offer: `accept` executes it atomically; anything else
 * declines it. An accept that the engine refuses (stale terms — credits moved
 * underneath) falls back to a decline so the turn can never lock on a dead
 * proposal (RFC review blocking #4).
 */
export function resolveTrade(game: GameStore, accept: boolean): void {
	const state = game.state;
	if (state === null || state.pendingTrade === null) return;
	const pending = state.pendingTrade;
	if (accept) {
		const result = executeTrade(state, pending);
		if (result.events.length > 0) {
			game.playSfx("trade");
			game.commit(result);
			return;
		}
	}
	game.commit(declineTrade(state, pending));
	if (!accept) game.playSfx("deny");
}

/** The proposer withdraws their offer before it is resolved. */
export function withdrawTradeOffer(game: GameStore): void {
	const state = game.state;
	if (state === null || state.pendingTrade === null) return;
	game.commit(withdrawTrade(state, state.pendingTrade));
}
