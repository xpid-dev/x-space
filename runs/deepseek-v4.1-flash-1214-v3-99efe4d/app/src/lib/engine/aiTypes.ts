import type { CardChoice } from "./cardResolution";
import type { BlackHoleAction } from "./types";

/**
 * Deterministic strategy thresholds for each AI profile. All values are in
 * credits and are kept in one place so profile divergence is intentional and
 * testable rather than incidental.
 */
export interface AiStrategy {
	/** Post-purchase reserve for an ordinary unclaimed planet. */
	baseReserve: number;
	/** Post-purchase reserve when the planet completes a color pair. */
	pairReserve: number;
	/** Post-purchase reserve for a Galaxy (halved once a Galaxy is already owned). */
	galaxyReserve: number;
	/** Post-build reserve required before purchasing an Outpost/Starbase. */
	upgradeReserve: number;
	/** Post-purchase reserve for a non-pair Hostile Takeover. */
	takeoverReserve: number;
	/** Post-purchase reserve when a Hostile Takeover completes a color pair. */
	takeoverPairReserve: number;
	/** Minimum planet base price for a non-pair takeover. */
	takeoverMinPrice: number;
	/** Reserve that must remain after paying Black Hole fuel. */
	blackHoleReserve: number;
	/** Prefer liquidating non-pair assets before completed color pairs. */
	preservePairsInLiquidation: boolean;
	/** Auction valuation multiplier applied to the list price. */
	auctionValueMultiplier: number;
	/** Extra valuation multiplier when a bid completes a color pair. */
	auctionPairBonus: number;
	/** Extra valuation multiplier when a Galaxy has synergy with holdings. */
	auctionGalaxyBonus: number;
	/** Credits held back from auction bidding. */
	auctionReserve: number;
	/** Trade valuation of one held Escape Thruster. */
	thrusterValue: number;
	/** Bonus applied to an incoming planet that completes a color pair. */
	tradePairBonus: number;
	/** Penalty applied to an outgoing planet that breaks a color pair. */
	tradePairPenalty: number;
}

export type AiAction =
	| { type: "roll" }
	| { type: "black-hole"; action: BlackHoleAction }
	| { type: "buy"; buy: boolean }
	| { type: "upgrade"; build: boolean }
	| { type: "takeover"; accept: boolean }
	| { type: "auction-bid"; amount: number }
	| { type: "auction-drop" }
	| { type: "trade"; accept: boolean }
	| { type: "card"; choice: Extract<CardChoice, "acknowledge" | "keep"> }
	| { type: "sell-upgrade"; index: number }
	| { type: "mortgage"; index: number }
	| { type: "bankruptcy" }
	| { type: "end-turn" }
	| { type: "game-over" };
