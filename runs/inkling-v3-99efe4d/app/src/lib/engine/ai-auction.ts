/**
 * Pure AI decision helpers for Orbital Auctions and Direct Asset Trading.
 * Zero Svelte, DOM, Math.random or localStorage.
 *
 * Auction bidding policy (deterministic):
 *  - Conservative: only bids when the post-bid buffer ≥ AI_BUFFER_CREDITS —
 *    otherwise drops out.
 *  - Aggressive: bids the mandatory floor whenever the seat can afford it —
 *    otherwise drops out.
 *
 * Trade valuation (from the RECEIVING side's perspective, pure):
 *  - Conservative: accept iff net gain ≥ 0.
 *  - Aggressive: accept iff net gain ≥ -50.
 *  Never stalls, never throws, never reads the clock.
 */

import { AI_BUFFER_CREDITS, type AiProfileId, isAiProfileId } from "./ai-helpers";
import { nextBidFloor } from "./auction";
import { tradeValue } from "./trading";
import type { GameState } from "./types";

/* ── Auction bidding ── */

export type AuctionStep = { type: "bid"; amount: number } | { type: "dropOut" };

/** Minimal seat shape this module needs — never the engine's SeatConfig. */
export function decideAuctionStep(state: GameState, profile: AiProfileId): AuctionStep | null {
	const auction = state.pendingAuction;
	if (!auction) return null;
	if (!isAiProfileId(profile)) return null;
	const actor = auction.actor;
	const player = state.players[actor];
	if (!player || player.bankrupt) return { type: "dropOut" };
	const floor = nextBidFloor(state);
	if (floor <= 0) return { type: "dropOut" };
	if (player.credits < floor) return { type: "dropOut" };
	if (profile === "conservative" && player.credits - floor < AI_BUFFER_CREDITS) {
		return { type: "dropOut" };
	}
	return { type: "bid", amount: floor };
}

/* ── Trade evaluation (from the recipient's perspective) ── */

export interface TradeEvaluation {
	/** True when the AI recipient should accept the offer. */
	accept: boolean;
	/** Net gain: value(give received) − value(want surrendered). */
	value: number;
	/** Short explanation for logs/UI. */
	reason: string;
}

/**
 * Evaluate a pending trade from the recipient's perspective. `profile` is
 * the recipient's AI profile — returns null when the trade is not pending,
 * or the profile is not a valid AI profile. Human recipients are never
 * evaluated here — they review via dialog.
 */
export function evaluateTrade(state: GameState, profile: AiProfileId): TradeEvaluation | null {
	const trade = state.pendingTrade;
	if (!trade) return null;
	if (!isAiProfileId(profile)) return null;
	const recipient = trade.recipient;
	const player = state.players[recipient];
	if (!player || player.bankrupt) {
		return { accept: false, value: -1, reason: "recipient bankrupt" };
	}
	const net = tradeValue(state, trade.give, recipient) - tradeValue(state, trade.want, recipient);
	const threshold = profile === "conservative" ? 0 : -50;
	const accept = net >= threshold;
	return {
		accept,
		value: net,
		reason: accept
			? profile === "conservative"
				? `fair trade (+${net})`
				: `acceptable risk (${net})`
			: `lopsided (${net})`,
	};
}
