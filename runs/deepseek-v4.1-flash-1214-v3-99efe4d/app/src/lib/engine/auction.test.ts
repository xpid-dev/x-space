import { describe, expect, it } from "vitest";
import {
	auctionMinIncrement,
	auctionStartBid,
	dropBidder,
	nextAuctionMinimum,
	placeBid,
	startAuction,
} from "./auction";
import { createGame } from "./game";
import { createSeededRng } from "./rng";
import type { GameState } from "./types";

function threePlayer(): GameState {
	return createGame(3, { rng: createSeededRng(5) });
}

describe("Orbital Auctions engine", () => {
	it("derives opening bids and increments from list price with minimum 1 CR", () => {
		expect(auctionStartBid(60)).toBe(6);
		expect(auctionMinIncrement(60)).toBe(3);
		expect(auctionStartBid(260)).toBe(26);
		expect(auctionMinIncrement(260)).toBe(13);
		expect(auctionStartBid(5)).toBe(1);
		expect(auctionMinIncrement(5)).toBe(1);
		expect(
			nextAuctionMinimum(
				{
					spaceIndex: 2,
					triggerPlayerId: 0,
					bidderIds: [1],
					droppedIds: [],
					currentBidderId: 1,
					highBidderId: null,
					currentBid: 0,
					minIncrement: 3,
				},
				60,
			),
		).toBe(6);
		expect(
			nextAuctionMinimum(
				{
					spaceIndex: 2,
					triggerPlayerId: 0,
					bidderIds: [1, 2],
					droppedIds: [],
					currentBidderId: 2,
					highBidderId: 1,
					currentBid: 10,
					minIncrement: 3,
				},
				60,
			),
		).toBe(13);
	});

	it("opens only for unclaimed ownable spaces and excludes the trigger player", () => {
		const base = threePlayer();
		const open = startAuction(base, 2, 0);
		expect(open.phase).toBe("auction");
		expect(open.pendingAuction).toMatchObject({
			spaceIndex: 2,
			triggerPlayerId: 0,
			bidderIds: [1, 2],
			droppedIds: [],
			currentBidderId: 1,
			highBidderId: null,
			currentBid: 0,
			minIncrement: 3,
		});
		expect(open.lastEvent).toEqual({ type: "pass", playerId: 0, spaceIndex: 2 });

		const special = startAuction(base, 0, 0);
		expect(special.phase).toBe("awaiting-end-turn");
		expect(special.pendingAuction).toBeNull();
		expect(special.lastEvent).toBeNull();
	});

	it("filters inactive, bankrupt, and underfunded bidders and handles no-bidder auctions safely", () => {
		const base = threePlayer();
		const filtered: GameState = {
			...base,
			players: base.players.map((player) => {
				if (player.id === 1) return { ...player, credits: 5 };
				if (player.id === 2) return { ...player, active: false };
				return player;
			}),
		};
		const none = startAuction(filtered, 2, 0);
		expect(none.phase).toBe("awaiting-end-turn");
		expect(none.pendingAuction).toBeNull();
		expect(none.ownership[2]).toBeNull();
		expect(none.lastEvent).toEqual({ type: "pass", playerId: 0, spaceIndex: 2 });

		const poorTrigger: GameState = {
			...base,
			players: base.players.map((player) => (player.id === 0 ? { ...player, credits: 1 } : player)),
		};
		// Trigger affordability is irrelevant: other solvent commanders still bid.
		expect(startAuction(poorTrigger, 2, 0).pendingAuction?.bidderIds).toEqual([1, 2]);
	});

	it("accepts any integer bid at or above the next minimum within credits", () => {
		const open = startAuction(threePlayer(), 2, 0);
		expect(placeBid(open, 5)).toBe(open);
		expect(placeBid(open, 6.5)).toBe(open);
		expect(placeBid(open, 1501)).toBe(open);
		expect(placeBid(open, Number.NaN)).toBe(open);

		const custom = placeBid(open, 8);
		expect(custom.pendingAuction).toMatchObject({
			highBidderId: 1,
			currentBid: 8,
			currentBidderId: 2,
		});
		expect(custom.lastEvent).toEqual({
			type: "auction-bid",
			playerId: 1,
			spaceIndex: 2,
			amount: 8,
		});
		// Minimum is now current bid + increment (8 + 3 = 11).
		expect(placeBid(custom, 10)).toBe(custom);
		const raised = placeBid(custom, 11);
		expect(raised.pendingAuction?.currentBid).toBe(11);
		expect(raised.players.every((player) => player.credits === 1500)).toBe(true);
	});

	it("awards immediately to a lone bidder and charges only their bid atomically", () => {
		const base = createGame(2, { rng: createSeededRng(6) });
		const open = startAuction(base, 2, 0);
		const won = placeBid(open, 6);
		expect(won.phase).toBe("awaiting-end-turn");
		expect(won.pendingAuction).toBeNull();
		expect(won.players[0]?.credits).toBe(1500);
		expect(won.players[1]?.credits).toBe(1494);
		expect(won.ownership[2]).toEqual({ ownerId: 1, level: 0, mortgaged: false });
		expect(won.lastEvent).toEqual({
			type: "auction-win",
			playerId: 1,
			spaceIndex: 2,
			price: 6,
		});
	});

	it("awards the last bidder standing at their current bid after drops", () => {
		let state = startAuction(threePlayer(), 2, 0);
		state = placeBid(state, 6);
		state = placeBid(state, 10);
		expect(state.pendingAuction).toMatchObject({
			highBidderId: 2,
			currentBid: 10,
			currentBidderId: 1,
		});
		const won = dropBidder(state);
		expect(won.phase).toBe("awaiting-end-turn");
		expect(won.pendingAuction).toBeNull();
		expect(won.ownership[2]).toEqual({ ownerId: 2, level: 0, mortgaged: false });
		expect(won.players[2]?.credits).toBe(1490);
		expect(won.players[1]?.credits).toBe(1500);
		expect(won.lastEvent).toEqual({
			type: "auction-win",
			playerId: 2,
			spaceIndex: 2,
			price: 10,
		});
	});

	it("leaves the space unclaimed when every bidder drops without bidding", () => {
		let state = startAuction(threePlayer(), 2, 0);
		state = dropBidder(state);
		expect(state.phase).toBe("auction");
		expect(state.pendingAuction).toMatchObject({
			droppedIds: [1],
			currentBidderId: 2,
			currentBid: 0,
			highBidderId: null,
		});
		state = dropBidder(state);
		expect(state.phase).toBe("awaiting-end-turn");
		expect(state.pendingAuction).toBeNull();
		expect(state.ownership[2]).toBeNull();
		expect(state.players.every((player) => player.credits === 1500)).toBe(true);
		expect(state.lastEvent).toEqual({ type: "auction-drop", playerId: 2, spaceIndex: 2 });
	});

	it("rejects actions outside auction phases and protects the standing high bidder", () => {
		const base = createGame(2, { rng: createSeededRng(8) });
		expect(placeBid(base, 6)).toBe(base);
		expect(dropBidder(base)).toBe(base);

		const open = startAuction(threePlayer(), 2, 0);
		const bid = placeBid(open, 6);
		const forged: GameState = {
			...bid,
			pendingAuction: bid.pendingAuction ? { ...bid.pendingAuction, currentBidderId: 1 } : null,
		};
		expect(dropBidder(forged)).toBe(forged);
	});
});
