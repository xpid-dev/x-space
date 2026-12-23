/**
 * Milestone 7 Orbital Auctions: the pure bid/drop gavel — roster gates
 * (including skip-insolvent), bid/drop beats, final call, settlement (win or
 * unclaimed), the turn guard, and determinism. Every test runs against the
 * pure engine — no DOM, no timers.
 */
import { describe, expect, it } from "vitest";
import {
	auctionBid,
	auctionDrop,
	auctionStartBid,
	minNextBid,
	openAuction,
	passToAuction,
} from "./auction";
import { BOARD } from "./board";
import { assertPlayable, ownsFullPair, priceOf } from "./economy";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

const START = createGame(2).players[0].credits;

function withPosition(state: GameState, playerIndex: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === playerIndex ? { ...p, position } : p)),
	};
}

function withCredits(state: GameState, playerId: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
	};
}

function setOwner(state: GameState, index: number, playerId: number): GameState {
	return { ...state, owners: { ...state.owners, [index]: playerId } };
}

/** Stages the active pilot on an unclaimed space and raises the gavel. */
function auctionOn(index: number, state: GameState = createGame(2)): GameState {
	return openAuction(withPosition(state, 0, index));
}

/** The minimum next bid of a LIVE auction (throws once it has settled). */
function minBid(state: GameState): number {
	const auction = state.auction;
	if (auction === null) throw new Error("auction already settled");
	return minNextBid(auction);
}

describe("auction pricing", () => {
	it("opens at 10% of list (floored to the 10₡ minimum)", () => {
		expect(auctionStartBid(priceOf(1))).toBe(10); // Mercury 60 → 6 → floor 10
		expect(auctionStartBid(priceOf(6))).toBe(18); // Phobos 180 → 18
		expect(auctionStartBid(priceOf(27))).toBe(70); // The Moon 700 → 70
		expect(auctionStartBid(200)).toBe(20); // a Galaxy → 20
	});

	it("raises in 10₡ steps off the current bid", () => {
		const auction = {
			index: 6,
			listPrice: 180,
			startBid: 18,
			currentBid: 0,
			activeBidders: [0, 1],
			turnPlayerId: 0,
		};
		expect(minNextBid(auction)).toBe(18); // no bid yet → the start bid
		expect(minNextBid({ ...auction, currentBid: 18 })).toBe(28);
		expect(minNextBid({ ...auction, currentBid: 50 })).toBe(60);
	});
});

describe("opening the gavel", () => {
	it("seats every solvent pilot, the passer first in seat order", () => {
		const auction = auctionOn(6);
		expect(auction.auction?.index).toBe(6);
		expect(auction.auction?.startBid).toBe(18);
		expect(auction.auction?.currentBid).toBe(0);
		expect(auction.auction?.activeBidders).toEqual([0, 1]);
		expect(auction.auction?.turnPlayerId).toBe(0);
	});

	it("logs the pass and the auction opening", () => {
		const landed = withPosition(createGame(2), 0, 6);
		const auction = passToAuction(landed, 6);
		expect(auction.log.some((e) => e.text.includes("passed on Phobos"))).toBe(true);
		expect(auction.log.some((e) => e.text.includes("Orbital Auction: Phobos"))).toBe(true);
	});

	it("opens on a galaxy too, at its flat-price opening bid", () => {
		const auction = auctionOn(3); // Andromeda, GALAXY_PRICE 200
		expect(auction.auction?.listPrice).toBe(200);
		expect(auction.auction?.startBid).toBe(20);
	});

	it("skips pilots who cannot fund the opening bid", () => {
		const broke = withCredits(createGame(2), 1, 15); // below Phobos's 18₡ open
		const auction = auctionOn(6, broke);
		expect(auction.auction?.activeBidders).toEqual([0]); // seat 1 sits it out
		expect(auction.log.some((e) => e.text.includes("sits out"))).toBe(true);
	});

	it("leaves the space unclaimed when nobody can fund the open", () => {
		const both = withCredits(createGame(2), 0, 5);
		const nobody = withCredits(both, 1, 5);
		const staged = openAuction(withPosition(nobody, 0, 6));
		expect(staged.auction).toBeNull();
		expect(staged.log.some((e) => e.text.includes("remains unclaimed"))).toBe(true);
		expect(staged.owners[6]).toBeUndefined();
	});

	it("throws when the landing is not an unclaimed Planet/Galaxy", () => {
		// Player 0 starts on Earth — not auctionable.
		expect(() => openAuction(createGame(2))).toThrow(/cannot be auctioned/);
		// An owned space cannot be re-auctioned.
		const owned = withPosition(setOwner(createGame(2), 1, 0), 0, 1);
		expect(() => openAuction(owned)).toThrow(/already has an owner/);
	});

	it("passToAuction throws unless it matches the landed space", () => {
		const landed = withPosition(createGame(2), 0, 6);
		expect(() => passToAuction(landed, 1)).toThrow(/where the ship landed/);
		const next = passToAuction(landed, 6);
		expect(next.auction?.index).toBe(6);
		expect(next.log.some((e) => e.text.includes("passed on Phobos"))).toBe(true);
	});
});

describe("bid / drop beats", () => {
	it("a bid raises the standing bid and rotates the turn", () => {
		const opened = auctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		expect(bid.auction?.currentBid).toBe(18);
		expect(bid.auction?.turnPlayerId).toBe(1); // next in the roster
		// Individual bids are not logged — the settlement line tells the story.
		expect(bid.log).toEqual(opened.log);
	});

	it("a bid must clear the minimum increment", () => {
		const opened = auctionOn(6);
		expect(() => auctionBid(opened, 0, 17)).toThrow(/at least 18₡/);
	});

	it("a bid can never exceed the bidder's credits", () => {
		const poor = withCredits(auctionOn(6), 0, 25);
		expect(() => auctionBid(poor, 0, 30)).toThrow(/cannot afford/);
		expect(() => auctionBid(poor, 0, 25)).not.toThrow();
	});

	it("only the actor on the beat may act", () => {
		const opened = auctionOn(6);
		expect(() => auctionBid(opened, 1, 18)).toThrow(/turn to bid/);
		expect(() => auctionDrop(opened, 1)).toThrow(/turn to drop/);
	});

	it("a dropped pilot is out of the roster for good", () => {
		const opened = auctionOn(6);
		const dropped = auctionDrop(opened, 0);
		expect(dropped.auction?.activeBidders).toEqual([1]); // P0 excluded
		expect(dropped.auction?.turnPlayerId).toBe(1); // rotation off the OLD roster
		// P0 can no longer act — the beat belongs to P1 now.
		expect(() => auctionBid(dropped, 0, 18)).toThrow(/turn/);
	});

	it("a drop is silent (no log line)", () => {
		const opened = auctionOn(6);
		const dropped = auctionDrop(opened, 0);
		expect(dropped.log.length).toBe(opened.log.length);
	});
});

describe("settlement", () => {
	it("the final-call bid wins the space at that bid", () => {
		// P0 bids 18, P1 drops → P0 holds the last call and takes it at 28.
		const opened = auctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		const dropped = auctionDrop(bid, 1);
		expect(dropped.auction?.activeBidders).toEqual([0]); // final call
		const won = auctionBid(dropped, 0, minBid(dropped));
		expect(won.auction).toBeNull();
		expect(won.owners[6]).toBe(0);
		expect(won.players[0].credits).toBe(START - 28);
		expect(won.log.some((e) => e.text.includes("won Phobos"))).toBe(true);
		expect(won.log.some((e) => e.text.includes("for 28₡"))).toBe(true);
	});

	it("three pilots: two drops rotate to the final call, which wins", () => {
		// Three pilots: P0 opens, P1 and P2 drop in turn order, leaving P0 the
		// final call — which they take, settling the space to them.
		const three = createGame(3);
		const opened = openAuction(withPosition(three, 0, 6));
		expect(opened.auction?.activeBidders).toEqual([0, 1, 2]);
		const bid = auctionBid(opened, 0, 18); // P0 opens → turn 1
		const afterP1 = auctionDrop(bid, 1); // P1 drops → turn 2
		expect(afterP1.auction?.activeBidders).toEqual([0, 2]);
		const afterP2 = auctionDrop(afterP1, 2); // P2 drops → P0 final call
		expect(afterP2.auction?.activeBidders).toEqual([0]);
		const won = auctionBid(afterP2, 0, minBid(afterP2));
		expect(won.auction).toBeNull();
		expect(won.owners[6]).toBe(0);
	});

	it("every bidder dropping leaves the space unclaimed", () => {
		const opened = auctionOn(6);
		const p0Drops = auctionDrop(opened, 0);
		const p1Drops = auctionDrop(p0Drops, 1);
		expect(p1Drops.auction).toBeNull();
		expect(p1Drops.owners[6]).toBeUndefined();
		expect(p1Drops.log.some((e) => e.text.includes("went unclaimed"))).toBe(true);
		expect(p1Drops.log.some((e) => e.text.includes("dropped out"))).toBe(true);
	});

	it("the final caller may also drop — then it goes unclaimed", () => {
		const opened = auctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		const dropped = auctionDrop(bid, 1); // P0 holds the final call
		const gone = auctionDrop(dropped, 0); // ...and declines it
		expect(gone.auction).toBeNull();
		expect(gone.owners[6]).toBeUndefined();
		expect(gone.log.some((e) => e.text.includes("went unclaimed"))).toBe(true);
	});

	it("winning a pair sibling completes the System Bonus (derived)", () => {
		// P0 already owns Mercury (innerRock); winning Venus closes the pair.
		const owned = setOwner(createGame(2), 1, 0);
		const opened = auctionOn(2, owned); // Venus, the innerRock sibling
		const bid = auctionBid(opened, 0, 20);
		const dropped = auctionDrop(bid, 1);
		const won = auctionBid(dropped, 0, minBid(dropped));
		expect(won.owners[2]).toBe(0);
		expect(ownsFullPair(won, 0, "innerRock")).toBe(true);
	});
});

describe("the turn guard", () => {
	it("blocks the turn actions while the gavel is raised", () => {
		const opened = auctionOn(6);
		expect(opened.auction).not.toBeNull();
		// assertPlayable is the guard; roll (and the buy/build/takeover/liquidation
		// paths) call it. endTurn is phase-guards upstream (the store keeps the
		// phase on "resolving" until the gavel falls), so it is not engine-guarded.
		expect(() => assertPlayable(opened)).toThrow(/Orbital Auction/);
		expect(() => rollDiceAndMove(opened)).toThrow(/Orbital Auction/);
	});

	it("play resumes once the auction settles", () => {
		const opened = auctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		const dropped = auctionDrop(bid, 1);
		const won = auctionBid(dropped, 0, minBid(dropped));
		expect(won.auction).toBeNull();
		expect(() => endTurn(won)).not.toThrow();
	});
});

describe("determinism", () => {
	it("the same beats produce identical states (no RNG in the gavel)", () => {
		// One seeded base game (deterministic deck); the beats are pure, so two
		// identical sequences from it must agree exactly.
		const opened = auctionOn(
			6,
			createGame(2, () => 0.5),
		);
		const run = () => {
			const bid = auctionBid(opened, 0, 18);
			const counter = auctionBid(bid, 1, 40);
			const dropped = auctionDrop(counter, 0);
			return auctionBid(dropped, 1, 50);
		};
		expect(run()).toEqual(run());
	});

	it("an auction never mutates the board data", () => {
		const before = JSON.stringify(BOARD);
		const opened = auctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		const dropped = auctionDrop(bid, 1);
		auctionBid(dropped, 0, minBid(dropped));
		expect(JSON.stringify(BOARD)).toBe(before);
	});
});
