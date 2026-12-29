import { dropOut, placeBid } from "$lib/engine/auction";
import type { TransitionResult } from "$lib/engine/types";
import { game } from "./game.svelte";

/**
 * Orbital Auction view slice (M7): drives the engine's auction transitions
 * through the GameStore's public `commit` seam and keeps the dialog's bid
 * history. The AI driver (ai.svelte.ts) routes its `auction-*` actions here
 * too — one execution path for human and AI bidders.
 *
 * Gating mirrors the engine: bids/drops only ever act for the CURSOR seat
 * (the engine enforces it as well), and the whole slice is inert while no
 * auction is running.
 *
 * Feed lifecycle (REV-4): the store is a module singleton, so tracking is
 * keyed to the auction INSTANCE, never the space index — the dialog's effect
 * calls beginAuction() while game.auction is live and endAuction() the moment
 * it goes null (plus onDestroy on unmount). A second auction on the same
 * space — after a failed one, or in a fresh match — always starts from an
 * empty feed.
 */

/** One standing bid in the dialog's feed (newest last). */
export interface AuctionBidRecord {
	readonly playerId: string;
	readonly amount: number;
}

class AuctionStore {
	/** Bid feed for the dialog (reset when a new auction opens). */
	history = $state<readonly AuctionBidRecord[]>([]);
	/** Space of the auction currently tracked as running (-1 = none tracked). */
	private trackedSpace = -1;

	/** True when the cursor seat is an AI Pilot (the driver acts for it). */
	get cursorIsAi(): boolean {
		const auction = game.auction;
		if (!auction || !game.state) return false;
		const bidder = game.state.players.find((p) => p.id === auction.order[auction.cursor]);
		return bidder?.controller === "ai";
	}

	/**
	 * Track a newly opened auction (the dialog's effect calls this while
	 * game.auction is live). The feed resets whenever the store is not already
	 * tracking a running auction on this space — so a second auction on the
	 * same space never inherits the previous one's rows.
	 */
	beginAuction(spaceIndex: number): void {
		if (this.trackedSpace !== spaceIndex) {
			this.trackedSpace = spaceIndex;
			this.history = [];
		}
	}

	/**
	 * Stop tracking the current auction (game.auction went null, or the dialog
	 * unmounted). The history stays rendered for the exit animation; the next
	 * beginAuction clears it.
	 */
	endAuction(): void {
		this.trackedSpace = -1;
	}

	/** The cursor seat raises the bid (engine validates bounds; defensive catch). */
	bid(amount: number): void {
		const state = game.state;
		if (!state || state.auction === null) return;
		try {
			this.apply(placeBid(state, amount));
		} catch {
			// Illegal bid — the dialog disables/clamps the controls anyway.
		}
	}

	/** The cursor seat drops out permanently. */
	drop(): void {
		const state = game.state;
		if (!state || state.auction === null) return;
		try {
			this.apply(dropOut(state));
		} catch {
			// Unreachable: the cursor seat is never a dropped bidder.
		}
	}

	private apply(result: TransitionResult): void {
		game.commit(result);
		for (const event of result.events) {
			if (event.type === "auction-bid") {
				this.history = [...this.history, { playerId: event.playerId, amount: event.amount }];
			}
		}
	}
}

export const auction = new AuctionStore();
