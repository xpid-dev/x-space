/**
 * M7 view-layer command surface — Orbital Auctions + Direct Asset Trading
 * (docs/8-milestone-trading-auctions.md). Kept out of game.svelte.ts (LOC ratchet)
 * and composed into the GameStore exactly like the aiController: a singleton with
 * its own reactive state, attached to a narrow host object the store builds from
 * its guarded/unguarded transition paths.
 *
 * Design invariants:
 *  - AI seats never *initiate* trades — the composer only opens for a human bridge;
 *    AI recipients evaluate synchronously through the pure engine (ai.ts).
 *  - Submitted trade offers live in the engine state (`state.trade`) so they survive
 *    reloads; only the composer *draft* is view-layer state.
 *  - Human auction actions route through the store's aiActive-guarded `act` path;
 *    the engine re-validates the acting bidder on every transition.
 */
import { play as playSfx, type SfxName } from "$lib/audio/sfx";
import { type AiSeatConfig, evaluateTrade } from "$lib/engine/ai";
import {
	auctionBid as auctionBidEngine,
	auctionDrop as auctionDropEngine,
	closeTrade,
	executeTrade,
	openTrade,
} from "$lib/engine/game";
import type { AuctionState, GameState, TradeOffer } from "$lib/engine/types";

/** The narrow slice of the GameStore the M7 commands drive (structural — no circular
 * import; GameStore passes closures over its private transition paths via attach()). */
export interface M7Host {
	/** Live match state (null when no match is running). */
	m7State(): GameState | null;
	/** Guarded human transition (locked while an AI Pilot holds the bridge). */
	m7Act(transition: (state: GameState) => GameState, sfx?: SfxName): void;
	/** Phase-agnostic commit — M7 trades run in `awaiting-roll` (the engine transition
	 * validates its own preconditions: proposer/recipient, balance, session state). */
	m7Commit(transition: (state: GameState) => GameState, sfx?: SfxName): void;
	/** True while an AI Pilot is driving. */
	m7AiActive(): boolean;
	/** Per-seat controller/profile config (index-aligned to players). */
	m7SeatConfigs(): readonly AiSeatConfig[];
}

class M7Commands {
	/** Trade composer open (human proposer drafting; draft is view-only). */
	tradeComposerOpen = $state(false);

	private host: M7Host | null = null;

	/** Bind the driving host (called once by the GameStore). */
	attach(host: M7Host): void {
		this.host = host;
	}

	// ——— Orbital Auctions (docs/8 §1) ———

	/** Bid for the acting human bidder (engine re-validates toActId + bounds). */
	auctionBid(amount: number): void {
		const before = this.host?.m7State()?.auction;
		this.host?.m7Act((state) => auctionBidEngine(state, state.auction?.toActId ?? -1, amount));
		this.auctionCues(before);
	}

	/** Drop out of the running auction. */
	auctionDrop(): void {
		const before = this.host?.m7State()?.auction;
		this.host?.m7Act((state) => auctionDropEngine(state, state.auction?.toActId ?? -1));
		this.auctionCues(before);
	}

	/** Auction cues after a transition: a bid chirp per raise, the hammer when the
	 * auction resolves into a claim (an all-drop no-sale stays silent — nothing won).
	 * Public: the GameStore's aiExecute path fires these for AI-driven auction beats. */
	auctionCues(before: AuctionState | null | undefined): void {
		const host = this.host;
		if (host === null || before == null) {
			return;
		}
		const after = host.m7State()?.auction;
		if (after != null) {
			if (after.currentBid > before.currentBid) {
				playSfx("auction-bid");
			}
			return;
		}
		const state = host.m7State();
		if (state !== null && state.ownership[before.spaceIndex] !== undefined) {
			playSfx("auction-win");
		}
	}

	// ——— Direct Asset Trading (docs/8 §2) ———

	/** Open the trade composer — human bridge, before rolling, no session pending.
	 * AI seats never initiate trades (the AI only evaluates proposals). */
	openTradeComposer(): void {
		const host = this.host;
		const state = host?.m7State() ?? null;
		if (
			host === null ||
			!state ||
			state.winnerId !== null ||
			state.phase !== "awaiting-roll" ||
			state.trade !== null ||
			host.m7AiActive() ||
			host.m7SeatConfigs()[state.currentPlayerIndex]?.controller === "ai"
		) {
			return;
		}
		this.tradeComposerOpen = true;
	}

	closeTradeComposer(): void {
		this.tradeComposerOpen = false;
	}

	/** File the drafted offer. An AI recipient evaluates synchronously (pure engine);
	 * a human recipient reviews it in the Trade Dialog. */
	submitTrade(offer: TradeOffer): void {
		const host = this.host;
		const state = host?.m7State() ?? null;
		if (
			host === null ||
			!state ||
			state.winnerId !== null ||
			state.trade !== null ||
			host.m7AiActive()
		) {
			return;
		}
		this.tradeComposerOpen = false;
		host.m7Commit((current) => openTrade(current, offer));
		const opened = host.m7State();
		if (opened === null || opened.trade === null) {
			return;
		}
		const recipientSeat = host.m7SeatConfigs()[offer.toId];
		if (recipientSeat?.controller !== "ai") {
			return; // human recipient — TradeDialog takes it from here
		}
		if (evaluateTrade(opened, offer, recipientSeat.profile) === "accept") {
			host.m7Commit((current) => executeTrade(current), "trade-accept");
		} else {
			host.m7Commit((current) => closeTrade(current, true), "trade-decline");
		}
	}

	/** Human recipient accepts the pending offer (atomic engine execution). */
	acceptTrade(): void {
		this.host?.m7Commit((state) => executeTrade(state), "trade-accept");
	}

	/** Human recipient declines the pending offer. */
	declineTrade(): void {
		this.host?.m7Commit((state) => closeTrade(state, true), "trade-decline");
	}
}

export const m7Commands = new M7Commands();
