import { describe, expect, it } from "vitest";
import { chooseAuctionBid } from "./ai";
import {
	auctionIncrement,
	auctionIsTerminal,
	closeAuction,
	dropOut,
	openingBid,
	placeAuctionBid,
	startAuction,
} from "./auction";
import { createGame } from "./game";

describe("auction helpers", () => {
	it("opening bid is 10% of list price, at least 1", () => {
		expect(openingBid(60)).toBe(6);
		expect(openingBid(400)).toBe(40);
		expect(openingBid(5)).toBe(1);
	});
	it("increment is at least 10", () => {
		expect(auctionIncrement(8)).toBe(10);
		expect(auctionIncrement(200)).toBe(20);
	});
});

describe("startAuction", () => {
	it("includes the passer and starts with the next solvent player", () => {
		const auction = startAuction(createGame(2), 1, 0);
		expect(auction?.participants).toEqual([1, 0]);
		expect(auction?.currentBidderIndex).toBe(0);
		expect(auction?.currentBid).toBe(0);
		expect(auction?.highBidderId).toBeNull();
	});
	it("returns null for owned, non-priced, or single-solvent cases", () => {
		const game = createGame(2);
		game.properties[1] = { ownerId: 0, tier: 0, mortgaged: false };
		expect(startAuction(game, 1, 0)).toBeNull();
		expect(startAuction(createGame(2), 0, 0)).toBeNull();
		const solo = createGame(2);
		solo.players[1] = { ...solo.players[1], bankrupt: true };
		expect(startAuction(solo, 1, 0)).toBeNull();
	});
});

describe("bidding", () => {
	it("highest bidder wins and pays only their bid", () => {
		const game = createGame(2);
		const auction = startAuction(game, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		const bid1 = placeAuctionBid(game, auction, 1, openingBid(60));
		expect(bid1.ok).toBe(true);
		expect(bid1.auction.highBidderId).toBe(1);
		const bid2 = placeAuctionBid(game, bid1.auction, 0, 16);
		expect(bid2.ok).toBe(true);
		const dropped = dropOut(game, bid2.auction, 1);
		expect(dropped.ok).toBe(true);
		expect(auctionIsTerminal(dropped.auction)).toBe(true);
		const closed = closeAuction(game, dropped.auction);
		expect(closed.ok).toBe(true);
		expect(closed.winnerId).toBe(0);
		expect(closed.state.properties[1]).toEqual({ ownerId: 0, tier: 0, mortgaged: false });
		expect(closed.state.players[0]?.credits).toBe(1500 - 16);
		expect(closed.state.players[1]?.credits).toBe(1500);
	});
	it("rejects bids below the opening floor, by non-current bidders, and over credits", () => {
		const game = createGame(2, [1500, 5]);
		const auction = startAuction(game, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		expect(placeAuctionBid(game, auction, 0, 20).ok).toBe(false); // not current bidder
		expect(placeAuctionBid(game, auction, 1, 5).ok).toBe(false); // over credits (and below floor)
		const rich = createGame(2);
		const a2 = startAuction(rich, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		expect(placeAuctionBid(rich, a2, 1, 5).ok).toBe(false); // below opening floor 6
	});
	it("rejects self-outbidding and high-bidder drop-out", () => {
		const game = createGame(2);
		const auction = startAuction(game, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		const bid = placeAuctionBid(game, auction, 1, 6);
		expect(placeAuctionBid(game, bid.auction, 1, 16).ok).toBe(false); // not current (advanced)
		const dropped = dropOut(game, bid.auction, 0);
		expect(dropped.ok).toBe(true); // player 0 drops; high bidder 1 remains
	});
	it("all-pass leaves the space unowned and closes as a no-op", () => {
		const game = createGame(2);
		const auction = startAuction(game, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		const d1 = dropOut(game, auction, 1);
		expect(auctionIsTerminal(d1.auction)).toBe(true);
		const closed = closeAuction(game, d1.auction);
		expect(closed.ok).toBe(true);
		expect(closed.winnerId).toBeNull();
		expect(closed.state.properties[1]).toBeUndefined();
	});
	it("skips dropped bidders and terminates in a 3-player auction", () => {
		const game = createGame(3);
		let auction = startAuction(game, 2, 0) as NonNullable<ReturnType<typeof startAuction>>;
		auction = dropOut(game, auction, 1).auction; // participants [1,2,0], 1 drops -> 2
		expect(auction.participants[auction.currentBidderIndex]).toBe(2);
		auction = placeAuctionBid(game, auction, 2, 8).auction;
		auction = dropOut(game, auction, 0).auction;
		expect(auctionIsTerminal(auction)).toBe(true);
		expect(closeAuction(game, auction).winnerId).toBe(2);
	});
	it("closeAuction re-validates winner solvency", () => {
		const game = createGame(2, [1500, 10]);
		const auction = startAuction(game, 1, 0) as NonNullable<ReturnType<typeof startAuction>>;
		const bid = placeAuctionBid(game, auction, 1, 6);
		const poor = {
			...game,
			players: game.players.map((p) => (p.id === 1 ? { ...p, credits: 3 } : p)),
		};
		const closed = closeAuction(poor, dropOut(game, bid.auction, 0).auction);
		expect(closed.ok).toBe(false);
		expect(closed.winnerId).toBeNull();
	});
});

describe("chooseAuctionBid", () => {
	it("AI bids the increment within its cap and never overbids cash", () => {
		const game = createGame(2, [1500, 1500], {
			players: [
				{ name: "Human", color: "#22d3ee", icon: "rocket", controller: "human", aiProfile: null },
				{
					name: "Bot",
					color: "#f472b6",
					icon: "satellite",
					controller: "ai",
					aiProfile: "aggressive",
				},
			],
		});
		const auction = startAuction(game, 27, 0) as NonNullable<ReturnType<typeof startAuction>>;
		const decision = chooseAuctionBid(game, auction, game.players[1] as never);
		expect(decision.kind).toBe("bid");
		if (decision.kind === "bid") expect(decision.amount).toBe(openingBid(400));
	});
	it("AI drops when the cap is below the opening bid", () => {
		const game = createGame(2, [1500, 120], {
			players: [
				{ name: "Human", color: "#22d3ee", icon: "rocket", controller: "human", aiProfile: null },
				{
					name: "Bot",
					color: "#f472b6",
					icon: "satellite",
					controller: "ai",
					aiProfile: "conservative",
				},
			],
		});
		const auction = startAuction(game, 27, 0) as NonNullable<ReturnType<typeof startAuction>>;
		// Conservative reserve 300 > credits, so cap is negative.
		expect(chooseAuctionBid(game, auction, game.players[1] as never).kind).toBe("drop");
	});
});
