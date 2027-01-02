/**
 * M7 market layer (docs/8-milestone-trading-auctions.md): Orbital Auction
 * commits, Direct Asset Trading proposals, and the shared AI control-lock
 * guard. Split from game.svelte.ts to keep both modules cohesive under the
 * ratchet's per-file budget — the gameStore facade delegates its M7 face
 * here, so the store↔controller edge stays one-way (this module never
 * imports the game store).
 */
import { playSfx } from "$lib/audio/sfx";
import {
	claimAuction as claimAuctionEngine,
	cursorBidderId,
	dropOut as dropOutAuction,
	placeBid,
} from "$lib/engine/auction";
import {
	evaluateAiTrade,
	executeTrade,
	recordTradeDecline,
	validateTrade,
} from "$lib/engine/trade";
import type { Player, TradeOffer, TradeSide } from "$lib/engine/types";
import { aiIsActing, kickAiTurn } from "./ai.svelte";
import { applyOutcome, persist } from "./outcome.svelte";
import { state } from "./store-state.svelte";

/**
 * M6 control lock: while an AI pilot holds command, every human action path
 * no-ops so clicks cannot corrupt the active turn. The AI controller
 * bypasses this via aiIsActing() around its own commits.
 */
export function aiSeatLocked(): boolean {
	const game = state.game;
	if (!game) return false;
	const player = game.players[game.currentPlayerIndex];
	return Boolean(player && player.controller === "ai" && !aiIsActing());
}

/**
 * M7 auction lock: an auction action is legal only for the seat that must
 * act now (the cursor bid), never for the active-seat heuristic — an
 * auction opened mid-AI-turn still belongs to a human cursor seat. AI
 * cursor seats are controller-driven, so the aiIsActing bypass applies.
 */
function auctionTurn(): number | null {
	const game = state.game;
	if (game?.phase !== "awaitingAuction" || state.busy) return null;
	const bidderId = cursorBidderId(game);
	if (bidderId === null) return null;
	const bidder = game.players.find((p) => p.id === bidderId);
	if (!bidder || bidder.bankrupt) return null;
	if (bidder.controller === "ai") return aiIsActing() ? bidderId : null;
	return bidderId;
}

export const market = {
	/** The seat that must act in the open auction (null outside one). */
	get auctionCursor(): Player | null {
		const game = state.game;
		if (game?.phase !== "awaitingAuction") return null;
		const bidderId = cursorBidderId(game);
		if (bidderId === null) return null;
		return game.players.find((p) => p.id === bidderId) ?? null;
	},
	/** A proposal parked for human-recipient review (null when none). */
	get pendingTrade(): TradeOffer | null {
		return state.pendingTrade;
	},
	/** The active human may open a trade dialog right now. */
	get canTrade(): boolean {
		const game = state.game;
		if (game?.phase !== "rolling" || state.busy) return false;
		if (aiSeatLocked() || state.pendingTrade !== null) return false;
		const activeId = game.players[game.currentPlayerIndex]?.id;
		return game.players.some((p) => !p.bankrupt && p.id !== activeId);
	},

	/**
	 * Orbital Auction commits — legal only for the cursor seat; each commit
	 * re-kicks the AI controller so the ladder resumes the moment the
	 * cursor returns to an AI pilot.
	 */
	bid(amount: number): void {
		const game = state.game;
		const bidderId = auctionTurn();
		if (game === null || bidderId === null) return;
		applyOutcome(placeBid(game, bidderId, amount));
		kickAiTurn();
	},

	auctionDrop(): void {
		const game = state.game;
		const bidderId = auctionTurn();
		if (game === null || bidderId === null) return;
		applyOutcome(dropOutAuction(game, bidderId));
		kickAiTurn();
	},

	claimAuction(): void {
		const game = state.game;
		const bidderId = auctionTurn();
		if (game === null || bidderId === null) return;
		applyOutcome(claimAuctionEngine(game, bidderId));
		kickAiTurn();
	},

	/**
	 * Direct Asset Trading: the active seat proposes to another solvent
	 * seat. AI recipients answer through the engine's deterministic
	 * valuation; human recipients review in the trade dialog. Returns an
	 * error code for inline UI feedback, or null when the proposal settled
	 * (AI verdict) or parked for review.
	 */
	proposeTrade(toId: number, give: TradeSide, receive: TradeSide): string | null {
		const game = state.game;
		if (game?.phase !== "rolling" || state.busy) return "phaseBlocked";
		if (aiSeatLocked()) return "seatLocked";
		if (state.pendingTrade !== null) return "pendingExists";
		const offerer = game.players[game.currentPlayerIndex];
		if (!offerer || offerer.id === toId) return "selfTrade";
		const proposal: TradeOffer = { fromId: offerer.id, toId, give, receive };
		const errors = validateTrade(game, proposal);
		if (errors.length > 0) return errors[0] ?? "invalid";
		const recipient = game.players.find((p) => p.id === toId);
		if (!recipient) return "seatBankrupt";
		state.tradeVerdict = null;
		if (recipient.controller === "ai") {
			if (evaluateAiTrade(game, proposal)) {
				// tradeExecuted event → cueForEvents plays the confirm cue.
				applyOutcome(executeTrade(game, proposal));
				state.tradeVerdict = "accepted";
			} else {
				state.game = recordTradeDecline(game, proposal);
				state.stagedLog = state.game.log;
				persist();
				state.tradeVerdict = "declined";
				playSfx("tradeDecline");
			}
			return null;
		}
		state.pendingTrade = proposal;
		return null;
	},

	/** The human recipient accepts the parked proposal (atomic settle). */
	acceptPendingTrade(): void {
		const game = state.game;
		const proposal = state.pendingTrade;
		if (!game || proposal === null || state.busy) return;
		state.pendingTrade = null;
		if (game.phase !== "rolling") return; // stale review: discard
		applyOutcome(executeTrade(game, proposal));
	},

	/** The human recipient declines — logged, never penalized. */
	declinePendingTrade(): void {
		const game = state.game;
		const proposal = state.pendingTrade;
		if (!game || proposal === null) return;
		state.pendingTrade = null;
		state.game = recordTradeDecline(game, proposal);
		state.stagedLog = state.game.log;
		persist();
		playSfx("tradeDecline");
	},

	/** The proposer withdraws the parked proposal before review. */
	cancelPendingTrade(): void {
		state.pendingTrade = null;
	},

	/** Clears the last AI verdict (dialog close / next proposal). */
	clearTradeVerdict(): void {
		state.tradeVerdict = null;
	},
};
