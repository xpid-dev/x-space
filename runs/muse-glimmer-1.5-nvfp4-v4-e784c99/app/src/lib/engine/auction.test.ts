import { describe, expect, it } from "vitest";
import { chooseAiAction } from "./ai";
import {
	auctionBid,
	auctionDropOut,
	auctionQuickBid,
	auctionStartingBid,
	createGame,
	passProperty,
	rollDiceAndMove,
} from "./game";
import type { GameState } from "./types";

function pendingBuy(state: GameState, index: number): GameState {
	return { ...state, phase: "awaitingBuy", pendingAction: { kind: "buy", spaceIndex: index } };
}

function withCredits(state: GameState, credits: number, index: number): GameState {
	return { ...state, players: state.players.map((p, i) => (i === index ? { ...p, credits } : p)) };
}

function auctionForVenus(): GameState {
	return passProperty(pendingBuy(createGame(2), 2), 2);
}

describe("auction entry", () => {
	it("pass opens an auction ordered after the initiator, initiator last", () => {
		const s = auctionForVenus();
		expect(s.phase).toBe("awaitingAuction");
		expect(s.pendingAction).toEqual({
			kind: "auction",
			spaceIndex: 2,
			currentBid: 0,
			highBidderId: null,
			currentBidderId: "p1",
			participants: ["p1", "p0"],
		});
		expect(auctionStartingBid(80)).toBe(10);
		expect(auctionStartingBid(60)).toBe(10);
		expect(auctionStartingBid(400)).toBe(40);
	});

	it("fewer than two eligible bidders means no auction, space stays unowned", () => {
		// p0 below the 8 CR starting bid; only p1 is eligible.
		const s = passProperty(pendingBuy(withCredits(createGame(2), 5, 0), 2), 2);
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.pendingAction).toBeNull();
		expect(s.ownership).toEqual({});
	});

	it("unaffordable landing enters the auction instead of ending the turn", () => {
		const s = rollDiceAndMove(withCredits(createGame(2), 10, 0), [1, 1]);
		expect(s.phase).toBe("awaitingAuction");
	});
});

describe("auction bidding", () => {
	it("quick bids advance in 10 CR steps and the last bidder standing pays the bid", () => {
		let s = auctionForVenus();
		s = auctionQuickBid(s); // p1: 8
		expect(s.pendingAction).toMatchObject({
			currentBid: 10,
			highBidderId: "p1",
			currentBidderId: "p0",
		});
		s = auctionQuickBid(s); // p0: 18
		expect(s.pendingAction).toMatchObject({
			currentBid: 20,
			highBidderId: "p0",
			currentBidderId: "p1",
		});
		s = auctionDropOut(s); // p1 drops: p0 is sole participant -> award
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.pendingAction).toBeNull();
		expect(s.ownership[2]).toEqual({ ownerId: "p0", upgradeLevel: 0, mortgaged: false });
		expect(s.players[0]?.credits).toBe(1480);
		expect(s.players[1]?.credits).toBe(1500);
	});

	it("all-drop leaves the space unowned and ends the turn", () => {
		let s = auctionForVenus();
		s = auctionDropOut(s);
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.ownership).toEqual({});
	});

	it("invalid bids are no-ops: below minimum, above cash, wrong phase", () => {
		const s = auctionForVenus();
		expect(auctionBid(s, 7)).toBe(s);
		expect(auctionBid(s, 1501)).toBe(s);
		expect(auctionBid(s, 8.5)).toBe(s);
		const fresh = createGame(2);
		expect(auctionQuickBid(fresh)).toBe(fresh);
	});

	it("insolvent bidders are skipped and pruned", () => {
		let s = withCredits(auctionForVenus(), 10, 1); // p1 can open but not raise
		s = auctionQuickBid(s); // p1: 8
		s = auctionQuickBid(s); // p0: 20, p1 cannot afford 30 -> pruned, p0 wins
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.ownership[2]?.ownerId).toBe("p0");
		expect(s.players[0]?.credits).toBe(1480);
	});

	it("the high bidder wins when everyone else drops without outbidding", () => {
		let s = passProperty(pendingBuy(createGame(3), 2), 2);
		s = auctionQuickBid(s); // p1: 10
		s = auctionQuickBid(s); // p2: 20
		s = auctionQuickBid(s); // p0: 30
		s = auctionQuickBid(s); // p1: 40
		s = auctionDropOut(s); // p2 drops
		s = auctionDropOut(s); // p0 drops -> p1 is sole participant
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.ownership[2]?.ownerId).toBe("p1");
		expect(s.players[1]?.credits).toBe(1460);
	});
});

describe("AI auction bidding", () => {
	function aiAuction(
		profile: "conservative" | "aggressive",
		spaceIndex: number,
		credits = 1500,
	): GameState {
		const state = createGame(2, {
			configs: [
				{ name: "H", hull: "vanguard", color: "#4be1ff", controller: "human" },
				{ name: "A", hull: "cassini", color: "#ffb84d", controller: "ai", aiProfile: profile },
			],
		});
		return withCredits(passProperty(pendingBuy(state, spaceIndex), spaceIndex), credits, 1);
	}

	it("bids the minimum next bid when within valuation, drops when the reserve blocks it", () => {
		expect(chooseAiAction(aiAuction("conservative", 2))).toEqual({
			kind: "auctionBid",
			amount: 10,
		});
		expect(chooseAiAction(aiAuction("conservative", 2, 50))).toEqual({ kind: "auctionDrop" });
		expect(chooseAiAction(aiAuction("aggressive", 22, 600))).toEqual({
			kind: "auctionBid",
			amount: 32,
		});
	});

	it("pair completions are reserve-exempt and capped at list price", () => {
		const base = aiAuction("conservative", 2, 600);
		const withMercury: GameState = {
			...base,
			ownership: { 1: { ownerId: "p1", upgradeLevel: 0, mortgaged: false } },
		};
		expect(chooseAiAction(withMercury)).toEqual({ kind: "auctionBid", amount: 10 });
	});

	it("never bids above cash and returns null when a human holds the bid", () => {
		const poor = aiAuction("aggressive", 3, 12); // Andromeda starting bid 20 > cash
		expect(chooseAiAction(poor)).toEqual({ kind: "auctionDrop" });
		const humanBidder: GameState = { ...aiAuction("conservative", 2), currentPlayerIndex: 1 };
		// Bidder is p1 (AI) here; flip bidder to human p0 via a fresh auction.
		const humanFirst = passProperty(pendingBuy(createGame(2), 2), 2);
		expect(
			humanFirst.pendingAction?.kind === "auction" && humanFirst.pendingAction.currentBidderId,
		).toBe("p1");
		expect(chooseAiAction(humanFirst)).toBeNull();
		expect(humanBidder.phase).toBe("awaitingAuction");
	});
});
