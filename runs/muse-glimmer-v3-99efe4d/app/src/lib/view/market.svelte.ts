/**
 * Market controller (view layer): owns pending auction/trade state and
 * drives AI bidders. Pure engine transitions live in
 * `engine/auction.ts` / `engine/trading.ts`; this class only routes
 * decisions through host setters, log, and SFX.
 */

import { chooseAuctionBid } from "$lib/engine/ai";
import {
	type AuctionState,
	auctionIncrement,
	auctionIsTerminal,
	closeAuction,
	dropOut,
	openingBid,
	placeAuctionBid,
	startAuction,
} from "$lib/engine/auction";
import { spaceAt } from "$lib/engine/board";
import { evaluateAiTrade, executeTrade, type TradeOffer, validateTrade } from "$lib/engine/trading";
import type { GameState, LandingInfo } from "$lib/engine/types";
import { type AiSpeed, delayForSpeed } from "./aiSpeed";
import { AiTurnController } from "./aiTurn.svelte";

export interface MarketHost {
	getGame: () => GameState | null;
	setGame: (game: GameState) => void;
	getPendingAction: () => Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null;
	setPendingAction: (
		action: Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null,
	) => void;
	pushLog: (entry: string) => void;
	playAuctionBid: () => void;
	playAuctionWin: () => void;
	playTradeAccept: () => void;
	playTradeDecline: () => void;
}

export class Market {
	pendingAuction = $state<AuctionState | null>(null);
	pendingTrade = $state<TradeOffer | null>(null);
	private controller = new AiTurnController();

	constructor(private host: MarketHost) {}

	/** Pass on a buy offer: clear it and open an Orbital Auction. */
	passBuy(): void {
		const action = this.host.getPendingAction();
		if (action?.kind !== "buy") {
			this.host.setPendingAction(null);
			return;
		}
		this.host.setPendingAction(null);
		const game = this.host.getGame();
		if (!game) return;
		const auction = startAuction(game, action.spaceIndex, game.currentPlayerIndex);
		if (!auction) return;
		this.pendingAuction = auction;
		this.host.pushLog(
			`${game.players[game.currentPlayerIndex]?.name ?? "Player"} passed on ${spaceAt(action.spaceIndex).name} — Orbital Auction opened.`,
		);
	}

	/** Skip / dismiss a non-buy landing offer (upgrade, takeover, locked). */
	clearLanding(): void {
		this.host.setPendingAction(null);
	}

	private maybeClose(): void {
		const auction = this.pendingAuction;
		const game = this.host.getGame();
		if (!auction || !game || !auctionIsTerminal(auction)) return;
		const closed = closeAuction(game, auction);
		this.pendingAuction = null;
		if (!closed.ok) return;
		if (closed.winnerId === null) {
			this.host.pushLog(
				`The auction for ${spaceAt(auction.spaceIndex).name} ended with no bids — it stays unclaimed.`,
			);
			return;
		}
		this.host.setGame(closed.state);
		this.host.playAuctionWin();
		this.host.pushLog(
			`${closed.state.players[closed.winnerId]?.name} won the auction for ${spaceAt(auction.spaceIndex).name} for ¢${auction.currentBid}.`,
		);
	}

	handleAuctionBid(amount: number): void {
		const auction = this.pendingAuction;
		const game = this.host.getGame();
		if (!auction || !game) return;
		const bidderId = auction.participants[auction.currentBidderIndex];
		if (bidderId === undefined) return;
		const result = placeAuctionBid(game, auction, bidderId, amount);
		if (!result.ok) return;
		this.pendingAuction = result.auction;
		this.host.playAuctionBid();
		this.host.pushLog(
			`${game.players[bidderId]?.name} bids ¢${amount} for ${spaceAt(auction.spaceIndex).name}.`,
		);
		this.maybeClose();
	}

	handleAuctionDrop(): void {
		const auction = this.pendingAuction;
		const game = this.host.getGame();
		if (!auction || !game) return;
		const bidderId = auction.participants[auction.currentBidderIndex];
		if (bidderId === undefined) return;
		const result = dropOut(game, auction, bidderId);
		if (!result.ok) return;
		this.pendingAuction = result.auction;
		this.host.pushLog(`${game.players[bidderId]?.name} drops out of the auction.`);
		this.maybeClose();
	}

	private stepAiAuction(): void {
		const auction = this.pendingAuction;
		const game = this.host.getGame();
		if (!auction || !game || auctionIsTerminal(auction)) return;
		const bidderId = auction.participants[auction.currentBidderIndex];
		const bidder = bidderId === undefined ? undefined : game.players[bidderId];
		if (bidder?.controller !== "ai" || bidder.bankrupt) return;
		const decision = chooseAuctionBid(game, auction, bidder);
		if (decision.kind === "bid") {
			this.handleAuctionBid(decision.amount);
		} else {
			this.handleAuctionDrop();
		}
	}

	/** Schedule AI bidder steps while an auction is pending. */
	attach(getters: {
		screen: () => string;
		busy: () => boolean;
		aiSpeed: () => AiSpeed;
		reducedMotion: () => boolean;
		game: () => GameState | null;
	}): void {
		$effect(() => {
			const auction = this.pendingAuction;
			const game = getters.game();
			const bidderId = auction?.participants[auction.currentBidderIndex];
			const bidder = bidderId === undefined ? undefined : game?.players[bidderId];
			if (
				auction &&
				getters.screen() === "board" &&
				!getters.busy() &&
				bidder?.controller === "ai" &&
				!auctionIsTerminal(auction)
			) {
				this.controller.schedule(delayForSpeed(getters.aiSpeed(), getters.reducedMotion()), () =>
					this.stepAiAuction(),
				);
			} else {
				this.controller.cancel();
			}
		});
	}

	/** Submit a built offer. AI recipients are evaluated immediately;
	 *  human recipients get the review dialog (pendingTrade). */
	submitTrade(offer: TradeOffer): void {
		const game = this.host.getGame();
		if (!game) return;
		const check = validateTrade(game, offer);
		if (!check.ok) {
			this.host.pushLog(`Trade rejected: ${check.reason ?? "invalid offer"}.`);
			return;
		}
		const recipient = game.players[offer.recipientId];
		if (recipient?.controller === "ai") {
			if (evaluateAiTrade(game, offer)) {
				const result = executeTrade(game, offer);
				if (result.ok) {
					this.host.setGame(result.state);
					this.host.playTradeAccept();
					this.host.pushLog(
						`${recipient.name} accepted the trade with ${game.players[offer.proposerId]?.name}.`,
					);
				}
			} else {
				this.host.playTradeDecline();
				this.host.pushLog(`${recipient.name} declined the trade offer.`);
			}
			return;
		}
		this.pendingTrade = offer;
		this.host.pushLog(
			`${game.players[offer.proposerId]?.name} offered a trade to ${recipient?.name}.`,
		);
	}

	resolveTrade(accept: boolean): void {
		const offer = this.pendingTrade;
		const game = this.host.getGame();
		this.pendingTrade = null;
		if (!offer || !game) return;
		if (!accept) {
			this.host.playTradeDecline();
			this.host.pushLog(`${game.players[offer.recipientId]?.name} declined the trade.`);
			return;
		}
		const result = executeTrade(game, offer);
		if (result.ok) {
			this.host.setGame(result.state);
			this.host.playTradeAccept();
			this.host.pushLog(
				`Trade accepted between ${result.state.players[offer.proposerId]?.name} and ${result.state.players[offer.recipientId]?.name}.`,
			);
		} else {
			this.host.playTradeDecline();
			this.host.pushLog(`Trade could not execute: ${result.reason ?? "invalid offer"}.`);
		}
	}

	/** Cancel a pending trade review (proposer cancels while building is
	 *  dialog-local, so only review state lives here). */
	cancelTrade(): void {
		this.pendingTrade = null;
	}

	clearPending(): void {
		this.pendingAuction = null;
		this.pendingTrade = null;
		this.controller.cancel();
	}

	destroy(): void {
		this.controller.destroy();
	}
}

export { auctionIncrement, openingBid };
