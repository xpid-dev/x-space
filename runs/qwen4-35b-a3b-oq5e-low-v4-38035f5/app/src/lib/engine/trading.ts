/**
 * Space Monopoly — Milestone 7 Direct Asset Trading (docs/8-milestone-trading-auctions.md §2).
 *
 * Pure trade transitions: the active commander opens a Trade Offer before rolling,
 * the recipient (Human via the Trade Dialog, AI Pilot via the deterministic
 * evaluateTrade in ./ai.ts) accepts or declines, and an accepted offer executes
 * atomically — credits, un-upgraded unmortgaged Planets/Galaxies, and kept Escape
 * Thrusters cards move in one transition with ownership/System Bonus consistency
 * (upgraded or mortgaged sectors are rejected outright, so no flag juggling is
 * ever needed). Every validation lives here (single source of truth for the UI's
 * disabled states and the AI's valuation guards).
 */

import { spaceAt } from "./board";
import { ESCAPE_THRUSTERS_ID } from "./cards";
import { isPurchasable } from "./economy";
import { withLog } from "./state";
import type { CardId, GameState, Player, TradeLeg, TradeOffer } from "./types";

/** Kept Escape Thrusters cards in a commander's hand (count — the deck holds one). */
export function countThrusters(player: Player): number {
	return player.hand.filter((id) => id === ESCAPE_THRUSTERS_ID).length;
}

/**
 * Deterministic trade validation (M7 §2). Returns null when the offer is legal,
 * otherwise the rejection reason. The engine enforces this on open/execute; the UI
 * and the AI evaluator read the same helper so disabled states never drift.
 *
 * Tradable: credits within each side's balance, un-upgraded (Outposts 0) and
 * unmortgaged Planets/Galaxies owned by the handing-over side, and kept Escape
 * Thrusters cards. Self-trades, bankrupt parties, frozen matches, upgraded or
 * mortgaged sectors, and over-balance offers are all rejected.
 */
export function describeTradeRejection(state: GameState, offer: TradeOffer): string | null {
	if (state.winnerId !== null) {
		return "The match is decided — no further trades";
	}
	if (offer.fromId === offer.toId) {
		return "A commander cannot trade with themselves";
	}
	const from = state.players.find((player) => player.id === offer.fromId);
	const to = state.players.find((player) => player.id === offer.toId);
	if (!from || !to) {
		return "Unknown trading seat";
	}
	if (from.bankrupt || to.bankrupt) {
		return "Bankrupt commanders cannot trade";
	}
	for (const side of [
		{ leg: offer.from, owner: from },
		{ leg: offer.to, owner: to },
	] as const) {
		const { leg, owner } = side;
		if (!Number.isInteger(leg.credits) || leg.credits < 0) {
			return "Credit amounts must be whole and non-negative";
		}
		if (leg.credits > owner.credits) {
			return `${owner.name} cannot cover ${leg.credits} CR`;
		}
		if (!Number.isInteger(leg.thrusters) || leg.thrusters < 0) {
			return "Thruster counts must be whole and non-negative";
		}
		if (leg.thrusters > countThrusters(owner)) {
			return `${owner.name} does not hold ${leg.thrusters} Escape Thrusters card(s)`;
		}
		for (const index of leg.spaceIndices) {
			const space = spaceAt(index);
			if (!isPurchasable(space)) {
				return `${space.name} cannot be traded`;
			}
			const owned = state.ownership[index];
			if (!owned || owned.ownerId !== owner.id) {
				return `${owner.name} does not control ${space.name}`;
			}
			if (owned.mortgaged) {
				return `${space.name} is mortgaged — clear the lien before trading`;
			}
			if (owned.outposts > 0) {
				return `${space.name} is upgraded — decommission infrastructure before trading`;
			}
		}
	}
	// Duplicate sectors within one leg are caught by the ownership check above only
	// once; guard them explicitly so the error message points at the real problem.
	for (const leg of [offer.from, offer.to]) {
		const seen = new Set<number>();
		for (const index of leg.spaceIndices) {
			if (seen.has(index)) {
				return "Duplicate sector in the offer";
			}
			seen.add(index);
		}
	}
	return null;
}

/** True when the offer is legal (convenience wrapper over describeTradeRejection). */
export function isValidTrade(state: GameState, offer: TradeOffer): boolean {
	return describeTradeRejection(state, offer) === null;
}

/**
 * Open a trade offer: the proposer must be the active commander, the match must be
 * in `awaiting-roll`, and the offer must validate. The pending session lives in
 * GameState (`state.trade`) so it survives reloads and the AI controller can see it.
 */
export function openTrade(state: GameState, offer: TradeOffer): GameState {
	if (state.winnerId !== null) {
		throw new Error("Match complete — the sector net is decided");
	}
	if (state.phase !== "awaiting-roll") {
		throw new Error("Trades can only be opened before rolling");
	}
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer || proposer.id !== offer.fromId) {
		throw new Error("Only the active commander can open a trade");
	}
	const rejection = describeTradeRejection(state, offer);
	if (rejection !== null) {
		throw new Error(rejection);
	}
	const from = state.players.find((player) => player.id === offer.fromId);
	const to = state.players.find((player) => player.id === offer.toId);
	return withLog({ ...state, trade: { offer } }, [
		`Trade offer filed — ${from?.name ?? "?"} proposes terms to ${to?.name ?? "?"}.`,
	]);
}

/** Remove up to `count` Escape Thrusters cards from a hand (validation guarantees
 * the count, so a shortfall is a programming error, not a player one). */
function takeThrusters(
	hand: readonly CardId[],
	count: number,
): { remaining: CardId[]; moved: CardId[] } {
	const remaining = [...hand];
	const moved: CardId[] = [];
	for (let taken = 0; taken < count; taken += 1) {
		const slot = remaining.indexOf(ESCAPE_THRUSTERS_ID);
		if (slot === -1) {
			throw new Error("Escape Thrusters card vanished before the trade executed");
		}
		remaining.splice(slot, 1);
		moved.push(ESCAPE_THRUSTERS_ID);
	}
	return { remaining, moved };
}

/**
 * Execute the pending trade atomically: credits, sectors, and Escape Thrusters all
 * move in one transition. Re-validates first (state may have drifted), then clears
 * the session. The phase is untouched — trading happens before the roll.
 */
export function executeTrade(state: GameState): GameState {
	const session = state.trade;
	if (session === null) {
		throw new Error("No trade offer pending");
	}
	const offer = session.offer;
	const rejection = describeTradeRejection(state, offer);
	if (rejection !== null) {
		throw new Error(rejection);
	}
	const from = state.players.find((player) => player.id === offer.fromId);
	const to = state.players.find((player) => player.id === offer.toId);
	if (!from || !to) {
		throw new Error("Trading seat vanished");
	}

	// Card hands move as whole extractions (both sides resolved before any rewrite):
	// `fromGives` leaves the proposer's hand and lands in the recipient's, and vice versa.
	const fromGives = takeThrusters(from.hand, offer.from.thrusters);
	const toGives = takeThrusters(to.hand, offer.to.thrusters);

	const ownership = { ...state.ownership };
	for (const index of offer.from.spaceIndices) {
		if (ownership[index]) {
			ownership[index] = { ownerId: to.id, outposts: 0, mortgaged: false };
		}
	}
	for (const index of offer.to.spaceIndices) {
		if (ownership[index]) {
			ownership[index] = { ownerId: from.id, outposts: 0, mortgaged: false };
		}
	}

	const players = state.players.map((player) => {
		if (player.id === offer.fromId) {
			return {
				...player,
				credits: player.credits - offer.from.credits + offer.to.credits,
				hand: [...fromGives.remaining, ...toGives.moved],
			};
		}
		if (player.id === offer.toId) {
			return {
				...player,
				credits: player.credits - offer.to.credits + offer.from.credits,
				hand: [...toGives.remaining, ...fromGives.moved],
			};
		}
		return player;
	});

	const lines = [
		`TRADE EXECUTED — ${from.name} ⇄ ${to.name}: ${describeLeg(offer.from)} ⇄ ${describeLeg(offer.to)}.`,
	];
	return withLog({ ...state, players, ownership, trade: null }, lines);
}

/** Human-readable leg summary for the dispatch log ("100 CR · Mars" / "nothing"). */
function describeLeg(leg: TradeLeg): string {
	const parts: string[] = [];
	if (leg.credits > 0) {
		parts.push(`${leg.credits} CR`);
	}
	for (const index of leg.spaceIndices) {
		parts.push(spaceAt(index).name);
	}
	if (leg.thrusters > 0) {
		parts.push(`${leg.thrusters}× Escape Thrusters`);
	}
	return parts.length > 0 ? parts.join(" · ") : "nothing";
}

/** Close the pending trade without executing: the recipient declines, or the
 * proposer recalls their offer. */
export function closeTrade(state: GameState, byRecipient: boolean): GameState {
	const session = state.trade;
	if (session === null) {
		throw new Error("No trade offer pending");
	}
	const offer = session.offer;
	const from = state.players.find((player) => player.id === offer.fromId);
	const to = state.players.find((player) => player.id === offer.toId);
	const line = byRecipient
		? `${to?.name ?? "The recipient"} declined the trade offer from ${from?.name ?? "?"}.`
		: `${from?.name ?? "?"} recalled their trade offer.`;
	return withLog({ ...state, trade: null }, [line]);
}
