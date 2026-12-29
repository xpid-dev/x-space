import { bidAuction, dropAuction } from "$lib/engine/auction";
import { auctionMinimumBid } from "$lib/engine/auction-rules";
import { BOARD } from "$lib/engine/board";
import { actingPlayer } from "$lib/engine/state";
import { acceptTrade, declineTrade, proposeTrade } from "$lib/engine/trading";
import type { GameState, TradeOffer } from "$lib/engine/types";
import { errorMessage } from "./controller-utils";
import type { TransitionAction } from "./transition";

export interface TradingControllerHost {
	state: GameState | null;
	error: string | null;
	inputError: string | null;
	canHumanAct(): boolean;
	commit(next: GameState, action: TransitionAction, messages?: readonly string[]): void;
}

export class TradingController {
	constructor(private readonly host: TradingControllerHost) {}

	private invalid(error: unknown): void {
		this.host.inputError = errorMessage(error);
	}

	bid(amount?: number): void {
		const state = this.host.state;
		if (state?.phase.status !== "auction" || !this.host.canHumanAct()) return;
		let next: GameState;
		let messages: readonly string[];
		try {
			const actor = actingPlayer(state);
			const space = BOARD[state.phase.spaceIndex];
			const bid = amount ?? auctionMinimumBid(state);
			next = bidAuction(state, bid);
			const ownerId = next.assets.find((asset) => asset.spaceIndex === space.index)?.ownerId;
			const owner = next.players.find((player) => player.id === ownerId);
			messages =
				next.phase.status === "awaiting-end" && owner
					? [`${owner.name} wins ${space.name} for ${bid} CR.`]
					: next.phase.status === "auction"
						? [`${actor.name} bids ${bid} CR for ${space.name}.`]
						: [`${space.name} remains unowned.`];
		} catch (error) {
			this.invalid(error);
			return;
		}
		this.host.inputError = null;
		this.host.commit(next, "auction-bid", messages);
	}

	drop(): void {
		const state = this.host.state;
		if (state?.phase.status !== "auction" || !this.host.canHumanAct()) return;
		let next: GameState;
		let messages: readonly string[];
		try {
			const actor = actingPlayer(state);
			const space = BOARD[state.phase.spaceIndex];
			next = dropAuction(state);
			const ownerId = next.assets.find((asset) => asset.spaceIndex === space.index)?.ownerId;
			const owner = next.players.find((player) => player.id === ownerId);
			messages = owner
				? [`${owner.name} wins ${space.name} after ${actor.name} dropped out.`]
				: next.phase.status === "auction"
					? [`${actor.name} dropped out of the ${space.name} auction.`]
					: [`${space.name} remains unowned after all bidders dropped out.`];
		} catch (error) {
			this.invalid(error);
			return;
		}
		this.host.inputError = null;
		this.host.commit(next, "auction-drop", messages);
	}

	propose(offer: TradeOffer): void {
		const state = this.host.state;
		if (state?.phase.status !== "awaiting-roll" || !this.host.canHumanAct()) return;
		let next: GameState;
		let messages: readonly string[];
		try {
			const recipient = state.players.find((player) => player.id === offer.recipientId);
			next = proposeTrade(state, offer);
			messages = [
				`${state.players[state.currentPlayerIndex]?.name ?? "Player"} proposed a trade to ${recipient?.name ?? "Player"}.`,
			];
		} catch (error) {
			this.invalid(error);
			return;
		}
		this.host.inputError = null;
		this.host.commit(next, "trade-propose", messages);
	}

	accept(): void {
		const state = this.host.state;
		if (state?.phase.status !== "trade" || !this.host.canHumanAct()) return;
		let next: GameState;
		let messages: readonly string[];
		try {
			const recipient = actingPlayer(state);
			next = acceptTrade(state);
			messages = [`${recipient.name} accepted the trade offer.`];
		} catch (error) {
			this.invalid(error);
			return;
		}
		this.host.inputError = null;
		this.host.commit(next, "trade-accept", messages);
	}

	decline(): void {
		const state = this.host.state;
		if (state?.phase.status !== "trade" || !this.host.canHumanAct()) return;
		let next: GameState;
		let messages: readonly string[];
		try {
			const recipient = actingPlayer(state);
			next = declineTrade(state);
			messages = [`${recipient.name} declined the trade offer.`];
		} catch (error) {
			this.invalid(error);
			return;
		}
		this.host.inputError = null;
		this.host.commit(next, "trade-decline", messages);
	}
}
