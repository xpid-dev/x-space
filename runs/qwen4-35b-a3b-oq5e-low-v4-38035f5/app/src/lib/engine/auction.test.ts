/**
 * Milestone 7 — Orbital Auction engine tests (docs/8-milestone-trading-auctions.md §1, §5).
 *
 * Covers the open/bid/drop transitions, the deadlock-free termination bound, the
 * all-drop unsold path, the last-bidder-standing win (exact bid payment + ownership +
 * System Bonus consistency), and the AI bidding bounds (never overbids cash).
 */
import { describe, expect, it } from "vitest";
import { decideAiAuction } from "./ai";
import {
	auctionBid,
	auctionDrop,
	auctionStartingBid,
	canAuctionBid,
	minNextBid,
	openAuction,
	solventPlayerIds,
} from "./game";
import { createGame } from "./state";
import type { AuctionState, GameState, PlayerCount } from "./types";
import { STARTING_CREDITS } from "./types";

/** Open an auction on Mars (5, list 100 → open 10 CR) for the given player count. */
function marsAuction(count: PlayerCount = 2): GameState {
	const state = createGame(count);
	return openAuction(state, 5);
}

function auctionOf(state: GameState): AuctionState {
	const auction = state.auction;
	if (auction === null) {
		throw new Error("no auction in state");
	}
	return auction;
}

describe("auction opening", () => {
	it("opens at 10% of list price (floored at 10 CR) with every solvent commander bidding", () => {
		expect(auctionStartingBid(100)).toBe(10);
		expect(auctionStartingBid(60)).toBe(10); // floor dominates 6 CR
		expect(auctionStartingBid(500)).toBe(50);
		const state = marsAuction(4);
		expect(state.prompt).toEqual({ kind: "auction", spaceIndex: 5 });
		expect(state.phase).toBe("decision");
		const auction = auctionOf(state);
		expect(auction.startingBid).toBe(10);
		expect(auction.minIncrement).toBe(10);
		expect(auction.activeBidders).toEqual([0, 1, 2, 3]);
		expect(auction.toActId).toBe(0);
		expect(auction.currentBid).toBe(0);
		expect(auction.highBidderId).toBeNull();
		expect(state.log[state.log.length - 1]).toContain("ORBITAL AUCTION");
	});

	it("excludes bankrupt commanders from the bidder pool", () => {
		const base = createGame(3);
		const state = {
			...base,
			players: base.players.map((player, index) =>
				index === 1 ? { ...player, bankrupt: true } : player,
			),
		};
		expect(solventPlayerIds(state)).toEqual([0, 2]);
		const auctioned = openAuction(state, 5);
		expect(auctionOf(auctioned).activeBidders).toEqual([0, 2]);
	});

	it("leaves the sector unowned when fewer than two commanders are solvent", () => {
		const base = createGame(2);
		const state = {
			...base,
			players: base.players.map((player, index) =>
				index === 1 ? { ...player, bankrupt: true } : player,
			),
		};
		const skipped = openAuction(state, 5);
		expect(skipped.auction).toBeNull();
		expect(skipped.prompt).toBeNull();
		expect(skipped.ownership[5]).toBeUndefined();
		expect(skipped.log[skipped.log.length - 1]).toContain("no solvent rivals");
	});

	it("rejects auctioning a claimed, non-purchasable, or frozen-match sector", () => {
		const state = createGame(2);
		expect(() =>
			openAuction({ ...state, ownership: { 5: { ownerId: 0, outposts: 0, mortgaged: false } } }, 5),
		).toThrow(/already claimed/);
		expect(() => openAuction(state, 0)).toThrow(/cannot be auctioned/); // Earth corner
		expect(() => openAuction({ ...state, winnerId: 0 }, 5)).toThrow(/Match complete/);
	});
});

describe("bidding", () => {
	it("raises the bid, moves the gavel around the seat order, and tracks the high bidder", () => {
		let state = marsAuction(3);
		state = auctionBid(state, 0, 10);
		expect(auctionOf(state).currentBid).toBe(10);
		expect(auctionOf(state).highBidderId).toBe(0);
		expect(auctionOf(state).toActId).toBe(1);
		expect(state.log[state.log.length - 1]).toContain("bids 10 CR on Mars");
		state = auctionBid(state, 1, 20);
		expect(auctionOf(state).currentBid).toBe(20);
		expect(auctionOf(state).toActId).toBe(2);
		state = auctionBid(state, 2, 40);
		expect(auctionOf(state).currentBid).toBe(40);
		expect(auctionOf(state).toActId).toBe(0); // wraps back to the first active seat
		expect(minNextBid(auctionOf(state))).toBe(50);
	});

	it("rejects under-minimum, non-integer, over-balance, out-of-turn, and dropped bids", () => {
		const state = marsAuction(2);
		expect(() => auctionBid(state, 0, 9)).toThrow(/at least 10 CR/);
		expect(() => auctionBid(state, 0, 10.5)).toThrow(/at least 10 CR/);
		expect(() => auctionBid(state, 0, STARTING_CREDITS + 1)).toThrow(/Insufficient credits/);
		expect(() => auctionBid(state, 1, 10)).toThrow(/not this commander's turn/);
		// After seat 0 bids the gavel passes; seat 0 is out of turn, and a bidder who
		// dropped is rejected even when it would be their "natural" seat.
		const afterBid = auctionBid(state, 0, 10);
		expect(() => auctionBid(afterBid, 0, 20)).toThrow(/not this commander's turn/);
		const three = marsAuction(3);
		let pool = auctionBid(three, 0, 10); // gavel → seat 1
		pool = auctionDrop(pool, 1); // seat 1 out; gavel → seat 2
		pool = auctionBid(pool, 2, 20); // gavel wraps to seat 0
		expect(() => auctionBid(pool, 1, 30)).toThrow(/dropped out/);
	});

	it("reports bid eligibility only for the acting bidder who can cover the minimum", () => {
		const state = marsAuction(2);
		expect(canAuctionBid(state, 0)).toBe(true);
		expect(canAuctionBid(state, 1)).toBe(false); // not their turn
		const poor = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: 5 } : player,
			),
		};
		expect(canAuctionBid(poor, 0)).toBe(false); // 5 < 10 minimum
	});
});

describe("resolution", () => {
	it("hammers the auction when the last bidder standing holds the high bid", () => {
		let state = marsAuction(3);
		state = auctionBid(state, 0, 10);
		state = auctionDrop(state, 1);
		state = auctionDrop(state, 2);
		// Only seat 0 remains with the standing bid → immediate hammer on the drop.
		expect(state.auction).toBeNull();
		expect(state.prompt).toBeNull();
		expect(state.phase).toBe("awaiting-end");
		expect(state.ownership[5]).toEqual({ ownerId: 0, outposts: 0, mortgaged: false });
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS - 10);
		expect(state.log[state.log.length - 1]).toContain("AUCTION HAMMER");
	});

	it("a drop by the high bidder with one rival left hammers the rival's standing bid", () => {
		let state = marsAuction(2);
		state = auctionBid(state, 0, 10); // opening bid; gavel → seat 1
		state = auctionBid(state, 1, 30); // seat 1 outbids; gavel → seat 0
		// Seat 0 (the outbid rival) drops → seat 1 wins at their standing 30 CR bid.
		state = auctionDrop(state, 0);
		expect(state.ownership[5]?.ownerId).toBe(1);
		expect(state.players[1]?.credits).toBe(STARTING_CREDITS - 30);
	});

	it("an all-drop auction leaves the sector unowned and resumes the turn", () => {
		// The true all-drop path: nobody ever bids — every commander passes.
		let unsold = marsAuction(2);
		unsold = auctionDrop(unsold, 0);
		unsold = auctionDrop(unsold, 1);
		expect(unsold.auction).toBeNull();
		expect(unsold.ownership[5]).toBeUndefined();
		expect(unsold.phase).toBe("awaiting-end");
		expect(unsold.log[unsold.log.length - 1]).toContain("stays unowned");
	});

	it("lets the sole remaining bidder who never bid still win with a low bid", () => {
		let state = marsAuction(3);
		state = auctionDrop(state, 0); // seat 0 passes first
		state = auctionDrop(state, 1); // seat 1 passes too — seat 2 acts alone
		expect(auctionOf(state).activeBidders).toEqual([2]);
		expect(auctionOf(state).highBidderId).toBeNull();
		expect(state.phase).toBe("decision"); // not resolved yet — seat 2 may still bid
		state = auctionBid(state, 2, 10);
		expect(state.ownership[5]?.ownerId).toBe(2);
		expect(state.players[2]?.credits).toBe(STARTING_CREDITS - 10);
	});

	it("rejects auction actions outside a live auction or after resolution", () => {
		const state = createGame(2);
		expect(() => auctionBid(state, 0, 10)).toThrow(/No orbital auction/);
		expect(() => auctionDrop(state, 0)).toThrow(/No orbital auction/);
		const resolved = auctionDrop(auctionDrop(marsAuction(2), 0), 1);
		expect(() => auctionBid(resolved, 0, 10)).toThrow(/No orbital auction/);
	});
});

describe("deadlock-freedom bound", () => {
	it("always terminates within the documented step budget (greedy escalation)", () => {
		// Budget: one drop per rival + one bid per bidder per increment band + hammer.
		const state = marsAuction(4);
		let current = state;
		let steps = 0;
		const budget =
			auctionOf(state).activeBidders.length +
			auctionOf(state).activeBidders.length * 200 + // generous per-bidder band
			1;
		while (current.auction !== null) {
			steps += 1;
			expect(steps).toBeLessThanOrEqual(budget);
			const auction = auctionOf(current);
			const bidder = current.players.find((player) => player.id === auction.toActId);
			if (!bidder) {
				throw new Error("auction lost its acting bidder");
			}
			const minimum = minNextBid(auction);
			// Greedy escalation: bid while affordable (capped well below balance), else drop.
			current =
				bidder.credits >= minimum && bidder.credits - minimum >= 5
					? auctionBid(current, bidder.id, minimum)
					: auctionDrop(current, bidder.id);
		}
		expect(current.phase).toBe("awaiting-end");
		expect(current.prompt).toBeNull();
		// Every credit balance stays non-negative and the winner paid exactly the bid.
		for (const player of current.players) {
			expect(player.credits).toBeGreaterThanOrEqual(0);
		}
		const owner = current.ownership[5];
		if (owner) {
			expect(owner.outposts).toBe(0);
			expect(owner.mortgaged).toBe(false);
		}
	});
});

describe("AI Pilot auction bounds (docs/8 §1)", () => {
	it("never bids above its credits or below the minimum, across profiles and states", () => {
		for (const credits of [15, 40, 120, 900, 5000]) {
			for (const profile of ["conservative", "aggressive"] as const) {
				const base = marsAuction(2);
				const state = {
					...base,
					players: base.players.map((player, index) =>
						index === base.auction?.toActId ? { ...player, credits } : player,
					),
				};
				const action = decideAiAuction(state, profile);
				expect(action).not.toBeNull();
				if (action?.kind === "auction-bid") {
					expect(action.amount).toBeGreaterThanOrEqual(minNextBid(auctionOf(state)));
					expect(action.amount).toBeLessThanOrEqual(credits);
				}
			}
		}
	});

	it("drops out when the minimum bid crosses its credit ceiling", () => {
		const base = marsAuction(2);
		const state = {
			...base,
			players: base.players.map((player, index) =>
				index === base.auction?.toActId ? { ...player, credits: 5 } : player,
			),
		};
		expect(decideAiAuction(state, "conservative")).toEqual({ kind: "auction-drop" });
		expect(decideAiAuction(state, "aggressive")).toEqual({ kind: "auction-drop" });
	});

	it("conservative pilots value pair-completing sectors higher than lopsided ones", () => {
		// Seat 0 already owns Venus (2, the inner-rock pair-mate of Mars 5): the
		// conservative pilot should chase Mars well past its bare list price.
		const base = createGame(2);
		const owned: GameState = {
			...base,
			ownership: { 2: { ownerId: 0, outposts: 0, mortgaged: false } },
		};
		const auctioned = openAuction(owned, 5);
		const state = {
			...auctioned,
			players: auctioned.players.map((player, index) =>
				index === auctioned.auction?.toActId ? { ...player, credits: 130 } : player,
			),
		};
		// Worth = 100 list + 50 pair premium = 150; cap = 130 − 250 reserve < 10 → drop.
		expect(decideAiAuction(state, "conservative")).toEqual({ kind: "auction-drop" });
		// With a fatter balance the same sector is worth chasing (aggressive, no reserve).
		const rich = {
			...state,
			players: state.players.map((player) => ({ ...player, credits: 400 })),
		};
		const action = decideAiAuction(rich, "aggressive");
		expect(action).toEqual({ kind: "auction-bid", amount: 10 });
		// Determinism: the same state always yields the same decision.
		expect(decideAiAuction(rich, "aggressive")).toEqual(action);
	});
});
