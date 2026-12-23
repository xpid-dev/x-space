/**
 * M7 negotiation dispatch — the view-layer brains for Orbital Auctions and
 * Direct Asset Trading (extracted from game.svelte.ts to keep the store under
 * the LOC ratchet). Same architecture as the AI turn controller: a factory
 * over injected accessors, so this module never imports the game store (no
 * import cycle) and the engine stays pure.
 *
 * It owns the two pieces of envelope-adjacent state the negotiation needs:
 * - `pendingTrade` — the single outstanding trade offer (persisted in the v3
 *   save envelope; restored on resume, cleared on start/reset);
 * - `tradeMemo` — the driver-owned record of recipients each proposer has
 *   already pitched (bounds AI propose/decline cycles to one beat per pair).
 *
 * Everything else (game/phase/message) is read/written through the accessors
 * the store injects. SFX are fire-and-forget through audio/sfx.ts (muted by
 * the persisted preference, no-op outside the browser).
 */
import { playSfx } from "$lib/audio/sfx";
import { auctionBid, auctionDrop, minNextBid } from "$lib/engine/auction";
import {
	executeTrade,
	logTradeDecline,
	logTradeWithdrawn,
	proposeTradeOffer,
	tradeRejectionText,
	validateTradeOffer,
} from "$lib/engine/trade";
import type { GameState, Player, TradeOffer } from "$lib/engine/types";
import type { TurnPhase } from "./game.svelte";

/** The store's settled slots, injected so this module never imports it. */
export interface NegotiationAccess {
	getGame(): GameState | null;
	setGame(next: GameState): void;
	setPhase(phase: TurnPhase): void;
	setMessage(text: string): void;
	/** The most recent activity-log line (shared status-message source). */
	lastLogText(state: GameState): string;
}

/** The negotiation surface the game store exposes + the controller drives. */
export interface NegotiationDispatch {
	// --- Orbital Auctions (M7) ---
	/** One Bid beat (human dialog or AI controller; engine gates the rest). */
	bidInAuction(amount: number): void;
	/** One Drop beat. */
	dropFromAuction(): void;
	// --- Direct Asset Trading (M7) ---
	/** The pending offer (save-envelope state), or null. */
	get pendingTrade(): TradeOffer | null;
	/** Recipients `playerId` has already proposed to this match. */
	getProposedTo(playerId: number): readonly number[];
	/** Proposes an offer (validates against live state; logs + parks it). */
	proposeTrade(offer: TradeOffer): void;
	/** The recipient answers (accept re-validates; a stale offer is declined). */
	respondToTrade(accept: boolean): void;
	/** The proposer withdraws their pending offer (human seat only). */
	withdrawTrade(): void;
	/** Voids an offer whose party was eliminated or the match ended. */
	voidPendingTrade(state: GameState): GameState;
	/** Clears the pending offer + memo (startMatch / resetToSetup). */
	clearPending(): void;
	/** Restores a pending offer from a save envelope (resumeGame). */
	restorePending(offer: TradeOffer | null): void;
}

/** Builds the negotiation dispatch over the store's injected accessors. */
export function createNegotiation(access: NegotiationAccess): NegotiationDispatch {
	// The single outstanding offer + the per-proposer pitch memo (envelope
	// state lives in the store's save; these are the live session copies).
	let pendingTrade = $state<TradeOffer | null>(null);
	let tradeMemo = $state<Record<number, number[]>>({});

	/** The auction's current actor (whose beat it is), or null. */
	function auctionActor(): Player | null {
		const current = access.getGame();
		if (current === null || current.auction === null) return null;
		const actor = current.players.find((p) => p.id === current.auction?.turnPlayerId);
		return actor !== undefined && !actor.isEliminated ? actor : null;
	}

	/** Shared beat tail: when the gavel falls the turn is ready to end. */
	function afterAuctionBeat(): void {
		const current = access.getGame();
		if (current === null || current.auction !== null) return;
		access.setPhase("awaitingEndTurn");
		access.setMessage(access.lastLogText(current));
		playSfx("gavel");
	}

	return {
		bidInAuction(amount: number): void {
			const current = access.getGame();
			if (current === null || current.auction === null) return;
			const actor = auctionActor();
			if (actor === null) return;
			// Mirror the engine's gates so a stale dialog can never throw.
			const floor = minNextBid(current.auction);
			if (!Number.isInteger(amount) || amount < floor || amount > actor.credits) return;
			access.setGame(auctionBid(current, actor.id, amount));
			if (access.getGame()?.auction !== null) playSfx("bid");
			afterAuctionBeat();
		},
		dropFromAuction(): void {
			const current = access.getGame();
			if (current === null || current.auction === null) return;
			const actor = auctionActor();
			if (actor === null) return;
			access.setGame(auctionDrop(current, actor.id));
			afterAuctionBeat();
		},
		get pendingTrade() {
			return pendingTrade;
		},
		getProposedTo(playerId: number): readonly number[] {
			return tradeMemo[playerId] ?? [];
		},
		proposeTrade(offer: TradeOffer): void {
			const current = access.getGame();
			if (current === null) return;
			const rejection = validateTradeOffer(current, offer);
			if (rejection !== null) {
				access.setMessage(`Trade blocked — ${tradeRejectionText(rejection)}.`);
				return;
			}
			access.setGame(proposeTradeOffer(current, offer)); // logs the proposal
			pendingTrade = offer;
			// Driver memo: this proposer won't re-pitch this recipient this match.
			const memo = tradeMemo[offer.fromId] ?? [];
			if (!memo.includes(offer.toId)) {
				tradeMemo = { ...tradeMemo, [offer.fromId]: [...memo, offer.toId] };
			}
			const from = current.players.find((p) => p.id === offer.fromId);
			const to = current.players.find((p) => p.id === offer.toId);
			access.setMessage(`${from?.name ?? "A pilot"} offered ${to?.name ?? "a rival"} a trade.`);
			playSfx("trade");
		},
		respondToTrade(accept: boolean): void {
			const current = access.getGame();
			const offer = pendingTrade;
			if (current === null || offer === null) return;
			const recipient = current.players.find((p) => p.id === offer.toId);
			if (recipient === undefined || recipient.isEliminated) return;
			if (!accept) {
				pendingTrade = null;
				access.setGame(logTradeDecline(current, offer, "the recipient turned it down"));
				access.setMessage(`${recipient.name} turned down the trade.`);
				playSfx("decline");
				return;
			}
			// Accept RE-VALIDATES against the live state (the world drifts while
			// an offer waits) — a stale offer is declined with its reason logged.
			const rejection = validateTradeOffer(current, offer);
			if (rejection !== null) {
				if (rejection.code === "auctionOpen") {
					// The gavel owns the table — the offer simply waits it out.
					access.setMessage("Settle the Orbital Auction first — the offer still stands.");
					return;
				}
				pendingTrade = null;
				access.setGame(logTradeDecline(current, offer, tradeRejectionText(rejection)));
				access.setMessage(`Trade voided — ${tradeRejectionText(rejection)}.`);
				playSfx("decline");
				return;
			}
			pendingTrade = null;
			const next = executeTrade(current, offer);
			access.setGame(next);
			access.setMessage(access.lastLogText(next));
			playSfx("trade");
		},
		withdrawTrade(): void {
			const current = access.getGame();
			const offer = pendingTrade;
			if (current === null || offer === null) return;
			const proposer = current.players.find((p) => p.id === offer.fromId);
			if (proposer === undefined || proposer.controller !== "human") return;
			pendingTrade = null;
			access.setGame(logTradeWithdrawn(current, offer));
			access.setMessage(`${proposer.name} withdrew the trade offer.`);
			playSfx("decline");
		},
		voidPendingTrade(state: GameState): GameState {
			const offer = pendingTrade;
			if (offer === null) return state;
			const from = state.players.find((p) => p.id === offer.fromId);
			const to = state.players.find((p) => p.id === offer.toId);
			const gone = (p: Player | undefined) => p === undefined || p.isEliminated;
			if (state.winner === null && !gone(from) && !gone(to)) return state;
			pendingTrade = null;
			return logTradeDecline(
				state,
				offer,
				state.winner !== null ? "the match ended" : "a pilot was eliminated",
			);
		},
		clearPending(): void {
			pendingTrade = null;
			tradeMemo = {};
		},
		restorePending(offer: TradeOffer | null): void {
			pendingTrade = offer;
			// The pitch memo is session state — it resets on resume.
			tradeMemo = {};
		},
	};
}
