import { describe, expect, it } from "vitest";
import { evaluateAiTrade } from "./ai";
import { baseState, decide, own, setSeat } from "./ai-test-utils";
import { openAuction } from "./auction";
import { ESCAPE_THRUSTER_ID } from "./card-data";
import type { GameState, TradeOffer } from "./types";

/**
 * M7 AI extensions: deterministic auction bidding (decideAuction via
 * chooseAiAction — reserve divergence, pair premium, galaxy bonus, credit
 * ceilings, precedence over every other decision) and recipient-side trade
 * valuation (evaluateAiTrade — pair synergy, thruster and galaxy pricing,
 * rejection safety). Fixtures live in ai-test-utils.ts.
 */

/** A live 2p auction on `spaceIndex` (passer p1 rotates last; cursor is p2). */
function auctionOn(spaceIndex: number): GameState {
	const opened = openAuction(baseState(2), spaceIndex, "p1");
	if (!opened.state.auction) throw new Error("fixture auction failed to open");
	return opened.state;
}

function withBid(state: GameState, amount: number): GameState {
	if (!state.auction) throw new Error("no auction");
	return {
		...state,
		auction: { ...state.auction, currentBid: amount, highBidderId: "p1" },
	};
}

describe("auction decisions (decideAuction via chooseAiAction)", () => {
	it("opens at the floor when the space is worth it", () => {
		// Pluto (440): conservative willingness 390 ≥ floor 44 → bid the floor.
		const state = setSeat(auctionOn(22), "p2", { controller: "ai", aiProfile: "conservative" });
		expect(decide(state, null, true)).toEqual({ kind: "auction-bid", amount: 44 });
	});

	it("conservative drops where aggressive keeps raising (reserve divergence)", () => {
		const standing = withBid(auctionOn(22), 390); // next raise 400
		const conservative = setSeat(standing, "p2", {
			controller: "ai",
			aiProfile: "conservative",
		});
		// Willingness 440−50 = 390 — cannot meet the 400 raise.
		expect(decide(conservative, null, true)).toEqual({ kind: "auction-drop" });
		const aggressive = setSeat(standing, "p2", { controller: "ai", aiProfile: "aggressive" });
		// Willingness 440−10 = 430 ≥ 400 → bids the raise.
		expect(decide(aggressive, null, true)).toEqual({ kind: "auction-bid", amount: 400 });
	});

	it("pays a premium to complete a color pair", () => {
		// Mercury (60) auction; p2 (cursor) owns Venus — the pair mate.
		const withPair = own(auctionOn(1), 2, "p2");
		const raised = withBid(withPair, 10); // next raise 20
		const conservative = setSeat(raised, "p2", {
			controller: "ai",
			aiProfile: "conservative",
		});
		// Willingness 60−50+15 = 25 ≥ 20 → bids; without the pair it would drop.
		expect(decide(conservative, null, true)).toEqual({ kind: "auction-bid", amount: 20 });
		const noPair = setSeat(withBid(auctionOn(1), 10), "p2", {
			controller: "ai",
			aiProfile: "conservative",
		});
		// Willingness 60−50 = 10 — cannot beat the standing 10.
		expect(decide(noPair, null, true)).toEqual({ kind: "auction-drop" });
	});

	it("adds a galaxy fleet bonus to willingness", () => {
		// Andromeda (200) opens at 20; the galaxy bonus lifts the ceiling but
		// the first bid is still the floor.
		const state = setSeat(auctionOn(3), "p2", { controller: "ai", aiProfile: "conservative" });
		expect(decide(state, null, true)).toEqual({ kind: "auction-bid", amount: 20 });
	});

	it("never bids past its credits", () => {
		const poor = setSeat(auctionOn(22), "p2", {
			controller: "ai",
			aiProfile: "aggressive",
			credits: 15,
		});
		expect(decide(poor, null, true)).toEqual({ kind: "auction-drop" });
	});

	it("values a human cursor seat with the conservative proxy", () => {
		const standing = withBid(auctionOn(22), 390);
		// p2 stays human (controller defaults to human): conservative thresholds.
		expect(decide(standing, null, true)).toEqual({ kind: "auction-drop" });
	});

	it("outranks debt, landing prompts, and turn-start choices", () => {
		const state = setSeat(auctionOn(22), "p2", { controller: "ai", aiProfile: "conservative" });
		const inDebt = { ...state, pendingDebt: { playerId: "p1", creditorId: null, amount: 50 } };
		expect(decide(inDebt, { kind: "buy", spaceIndex: 1 }, false)).toEqual({
			kind: "auction-bid",
			amount: 44,
		});
		// A winner still ends everything first.
		expect(decide({ ...state, winnerId: "p1" }, null, true)).toEqual({ kind: "end-turn" });
	});

	it("drops on a malformed rotation instead of throwing", () => {
		const state = auctionOn(22);
		const malformed = {
			...state,
			auction: state.auction && { ...state.auction, order: [], cursor: 0 },
		};
		expect(decide(malformed, null, true)).toEqual({ kind: "auction-drop" });
	});
});

function tradeOffer(patch: Partial<TradeOffer> = {}): TradeOffer {
	return {
		fromId: "p1",
		toId: "p2",
		creditsFrom: 0,
		creditsTo: 0,
		spacesFrom: [],
		spacesTo: [],
		thrustersFrom: 0,
		thrustersTo: 0,
		...patch,
	};
}

describe("evaluateAiTrade — deterministic recipient valuation", () => {
	it("accepts fair credit swaps, rejects lopsided ones", () => {
		const state = baseState();
		expect(
			evaluateAiTrade(state, tradeOffer({ creditsFrom: 100, creditsTo: 100 }), "conservative"),
		).toBe(true);
		expect(
			evaluateAiTrade(state, tradeOffer({ creditsFrom: 100, creditsTo: 10 }), "conservative"),
		).toBe(true);
		expect(
			evaluateAiTrade(state, tradeOffer({ creditsFrom: 10, creditsTo: 100 }), "conservative"),
		).toBe(false);
	});

	it("pays a pair-completion premium; the mortgaged mate does not count", () => {
		// p1 offers Mercury (60, owned) ; recipient p2 owns Venus — the mate.
		const pair = own(own(baseState(), 1, "p1"), 2, "p2");
		const offer = tradeOffer({ spacesFrom: [1], creditsTo: 70 });
		// Conservative: 60 + 15 = 75 ≥ 70 → accepts; at 80 it declines.
		expect(evaluateAiTrade(pair, offer, "conservative")).toBe(true);
		expect(
			evaluateAiTrade(pair, tradeOffer({ spacesFrom: [1], creditsTo: 80 }), "conservative"),
		).toBe(false);
		// Aggressive premium (30): 90 ≥ 80 → accepts.
		expect(
			evaluateAiTrade(pair, tradeOffer({ spacesFrom: [1], creditsTo: 80 }), "aggressive"),
		).toBe(true);
		// Mortgaged mate: no bonus → 60 < 70 → declines even at 70.
		const mortgaged = own(own(baseState(), 1, "p1"), 2, "p2", { mortgaged: true });
		expect(evaluateAiTrade(mortgaged, offer, "conservative")).toBe(false);
	});

	it("penalises breaking its own intact pair (harder for conservative)", () => {
		// Recipient p2 owns BOTH inner-rock worlds; p1 offers 100 cr for Mercury.
		const state = own(own(baseState(), 1, "p2"), 2, "p2");
		const offer = tradeOffer({ creditsFrom: 100, spacesTo: [1] });
		// Conservative: given 60 + 60 (pair break) = 120 > 100 → declines.
		expect(evaluateAiTrade(state, offer, "conservative")).toBe(false);
		// Aggressive: given 60 + 30 = 90 ≤ 100 → accepts.
		expect(evaluateAiTrade(state, offer, "aggressive")).toBe(true);
	});

	it("values Escape Thrusters at 60 cr each", () => {
		const holder = setSeat(baseState(), "p2", { heldCards: [ESCAPE_THRUSTER_ID] });
		expect(
			evaluateAiTrade(holder, tradeOffer({ creditsFrom: 60, thrustersTo: 1 }), "conservative"),
		).toBe(true);
		expect(
			evaluateAiTrade(holder, tradeOffer({ creditsFrom: 59, thrustersTo: 1 }), "conservative"),
		).toBe(false);
	});

	it("values galaxies by profile fleet bonus (25 conservative / 40 aggressive)", () => {
		const state = own(baseState(), 3, "p1"); // p1 owns Andromeda (200)
		const offer = tradeOffer({ spacesFrom: [3], creditsTo: 30 });
		expect(evaluateAiTrade(state, offer, "conservative")).toBe(false); // 25 < 30
		expect(evaluateAiTrade(state, offer, "aggressive")).toBe(true); // 40 ≥ 30
	});

	it("rejects illegal offers and never throws or mutates", () => {
		const state = baseState();
		const snapshot = JSON.parse(JSON.stringify(state));
		expect(evaluateAiTrade(state, tradeOffer(), "conservative")).toBe(false); // empty
		expect(
			evaluateAiTrade(
				state,
				tradeOffer({ fromId: "p1", toId: "p1", creditsFrom: 1 }),
				"conservative",
			),
		).toBe(false); // self-trade
		expect(JSON.parse(JSON.stringify(state))).toEqual(snapshot);
	});
});
