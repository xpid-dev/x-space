import { playAuctionBid, playAuctionWin, playTradeAccept, playTradeDecline } from "$lib/audio/sfx";
import { evaluateAiTrade } from "$lib/engine/ai";
import { spaceAt } from "$lib/engine/board";
import {
	acceptTrade,
	auctionBid,
	auctionDropOut,
	auctionQuickBid,
	declineTrade,
	proposeTrade,
} from "$lib/engine/game";
import type { GameState, Player, TradeOffer } from "$lib/engine/types";
import type { DecisionHost } from "./decisionActions";

function auctionAwarded(next: GameState, spaceIndex: number): Player | undefined {
	return next.phase === "awaitingEndTurn" && next.pendingAction === null
		? next.players.find((p) => p.id === next.ownership[spaceIndex]?.ownerId)
		: undefined;
}

export function doAuctionBid(host: DecisionHost, amount: number): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	if (pending?.kind !== "auction") return;
	const next = auctionBid(host.game, amount);
	if (!host.apply(next)) return;
	const winner = auctionAwarded(next, pending.spaceIndex);
	const bidder = next.players.find((p) => p.id === pending.currentBidderId);
	if (winner) {
		playAuctionWin();
		host.appendLog(
			`${winner.name} won the Orbital Auction for ${spaceAt(pending.spaceIndex).name} — paid ${amount} CR`,
		);
	} else if (bidder) {
		playAuctionBid();
		host.appendLog(`${bidder.name} bid ${amount} CR on ${spaceAt(pending.spaceIndex).name}`);
	}
	host.kickAi();
}

export function doAuctionQuickBid(host: DecisionHost): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	if (pending?.kind !== "auction") return;
	const next = auctionQuickBid(host.game);
	if (!host.apply(next)) return;
	const winner = auctionAwarded(next, pending.spaceIndex);
	const bidder = next.players.find((p) => p.id === pending.currentBidderId);
	if (winner) {
		playAuctionWin();
		host.appendLog(
			`${winner.name} won the Orbital Auction for ${spaceAt(pending.spaceIndex).name}`,
		);
	} else if (bidder) {
		playAuctionBid();
		host.appendLog(
			`${bidder.name} bid ${next.pendingAction?.kind === "auction" ? next.pendingAction.currentBid : 0} CR on ${spaceAt(pending.spaceIndex).name}`,
		);
	}
	host.kickAi();
}

export function doAuctionDrop(host: DecisionHost): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	if (pending?.kind !== "auction") return;
	const next = auctionDropOut(host.game);
	if (!host.apply(next)) return;
	const winner = auctionAwarded(next, pending.spaceIndex);
	const dropper = next.players.find((p) => p.id === pending.currentBidderId);
	if (winner) {
		playAuctionWin();
		host.appendLog(
			`${winner.name} won the Orbital Auction for ${spaceAt(pending.spaceIndex).name}`,
		);
	} else if (dropper) {
		host.appendLog(
			`${dropper.name} dropped out of the auction for ${spaceAt(pending.spaceIndex).name}`,
		);
	}
	host.kickAi();
}

function tradeSummary(offer: TradeOffer, state: GameState): string {
	const proposer = state.players.find((p) => p.id === offer.proposerId);
	const recipient = state.players.find((p) => p.id === offer.recipientId);
	const parts: string[] = [];
	if (offer.creditsFromProposer > 0) parts.push(`${offer.creditsFromProposer} CR`);
	if (offer.creditsFromRecipient > 0) parts.push(`${offer.creditsFromRecipient} CR back`);
	for (const idx of offer.spacesFromProposer) parts.push(spaceAt(idx).name);
	for (const idx of offer.spacesFromRecipient) parts.push(`${spaceAt(idx).name} back`);
	if (offer.thrustersFromProposer) parts.push("Escape Thrusters");
	if (offer.thrustersFromRecipient) parts.push("Escape Thrusters back");
	return `${proposer?.name ?? "?"} proposed a trade with ${recipient?.name ?? "?"}: ${parts.join(" + ")}`;
}

export function doProposeTrade(host: DecisionHost, offer: TradeOffer): void {
	if (host.blocked() || !host.game) return;
	const proposed = proposeTrade(host.game, offer);
	if (proposed === host.game) return;
	const recipient = proposed.players.find((p) => p.id === offer.recipientId);
	if (recipient?.controller === "ai") {
		// AI recipients evaluate synchronously; never persist a transient offer.
		const accepted = evaluateAiTrade(proposed, offer);
		const next = accepted ? acceptTrade(proposed) : declineTrade(proposed);
		if (next === proposed) return;
		host.commit(next);
		if (accepted) {
			playTradeAccept();
			host.appendLog(`${tradeSummary(offer, next)} — ${recipient.name} accepted`);
		} else {
			playTradeDecline();
			host.appendLog(`${tradeSummary(offer, next)} — ${recipient.name} declined`);
		}
		return;
	}
	if (!host.apply(proposed)) return;
	host.appendLog(`${tradeSummary(offer, proposed)} — awaiting response`);
}

export function doAcceptTrade(host: DecisionHost): void {
	if (host.blocked() || !host.game || !host.game.pendingTrade) return;
	const offer = host.game.pendingTrade;
	const next = acceptTrade(host.game);
	if (!host.apply(next)) return;
	playTradeAccept();
	host.appendLog(`${tradeSummary(offer, next)} — accepted`);
}

export function doDeclineTrade(host: DecisionHost): void {
	if (host.blocked() || !host.game || !host.game.pendingTrade) return;
	const offer = host.game.pendingTrade;
	const next = declineTrade(host.game);
	if (!host.apply(next)) return;
	playTradeDecline();
	host.appendLog(`${tradeSummary(offer, host.game)} — declined`);
}
