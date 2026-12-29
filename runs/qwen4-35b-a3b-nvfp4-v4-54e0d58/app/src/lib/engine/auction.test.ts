import { describe, expect, it } from "vitest";
import { auctionCursorPlayer, auctionOpeningBid, dropOut, openAuction, placeBid } from "./auction";
import { passBuy } from "./economy";
import { createGame, endTurn, rollDiceAndMove, STARTING_CREDITS } from "./game";
import type { AuctionState, GameState, PlayerState } from "./types";

/**
 * M7 Orbital Auction rules: the passBuy trigger path, opening-bid maths,
 * auto-drops, bid/drop legality (cursor seat, bounds, credits), the
 * high-bidder-drop bid void, win payment + fresh ownership, all-pass failure,
 * the 2p edge (never a forced auto-win), termination under seeded chaos, and
 * the engine guards (endTurn/roll refuse an open auction). Fixtures are
 * createGame plus surgical patches — every function under test is pure.
 */

function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra: Partial<PlayerState> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function credits(state: GameState, playerId: string): number {
	const p = state.players.find((x) => x.id === playerId);
	if (!p) throw new Error(`missing ${playerId}`);
	return p.credits;
}

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a += 0x6d2b79f5;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("auctionOpeningBid", () => {
	it("is 10% of price floored, with a 10 cr minimum", () => {
		expect(auctionOpeningBid(60)).toBe(10); // Mercury: floor(6) → minimum
		expect(auctionOpeningBid(100)).toBe(10); // Venus
		expect(auctionOpeningBid(440)).toBe(44); // Pluto
		expect(auctionOpeningBid(0)).toBe(10);
	});
});

describe("passBuy trigger path", () => {
	it("passing on an unclaimed planet opens the auction (rotation starts after the passer)", () => {
		const state = place(createGame(2), "p1", 2); // Venus, unclaimed
		const { state: next, events } = passBuy(state);
		expect(events[0]).toMatchObject({ type: "passed", playerId: "p1", spaceIndex: 2 });
		expect(events[1]).toMatchObject({ type: "auction-opened", spaceIndex: 2, openingBid: 10 });
		expect(next.auction?.spaceIndex).toBe(2);
		expect(next.auction?.order).toEqual(["p2", "p1"]); // passer rotates LAST
		expect(next.auction?.cursor).toBe(0);
		expect(next.auction?.currentBid).toBe(0);
		expect(next.auction?.highBidderId).toBeNull();
		expect(next.ownership[2]).toBeUndefined(); // still unclaimed while it runs
	});

	it("passing on an unclaimed galaxy opens the auction too", () => {
		const state = place(createGame(2), "p1", 3); // Andromeda, 200 cr
		const { state: next, events } = passBuy(state);
		expect(events).toContainEqual({ type: "auction-opened", spaceIndex: 3, openingBid: 20 });
		expect(next.auction?.order).toEqual(["p2", "p1"]);
	});

	it("an all-drop rotation leaves the space unowned", () => {
		const state = place(createGame(2), "p1", 2);
		const opened = passBuy(state);
		expect(opened.state.auction).not.toBeNull();
		const dropped = dropOut(opened.state); // p2 (cursor) drops
		expect(dropped.events).toContainEqual({ type: "auction-dropped", playerId: "p2" });
		expect(dropped.state.auction).toBeNull();
		expect(dropped.events).toContainEqual({ type: "auction-failed", spaceIndex: 2 });
		expect(dropped.state.ownership[2]).toBeUndefined();
	});
});

describe("auto-drop at open", () => {
	it("drops solvent seats that cannot meet the opening bid", () => {
		// Pluto (22, 440) opens at 44: p2 holds 30 → auto-drops; only p1 remains → fail.
		const state = place(createGame(2), "p1", 22, {});
		const poor = {
			...state,
			players: state.players.map((p) => (p.id === "p2" ? { ...p, credits: 30 } : p)),
		};
		const { state: next, events } = openAuction(poor, 22, "p1");
		expect(events).toContainEqual({ type: "auction-dropped", playerId: "p2" });
		expect(next.auction).toBeNull(); // fewer than 2 bidders → failed at open
		expect(events.some((e) => e.type === "auction-failed")).toBe(true);
	});

	it("keeps a 4p rotation whole when everyone can afford the opening bid", () => {
		const state = createGame(4);
		const { state: next } = openAuction(state, 1, "p3"); // Mercury, opening 10
		expect(next.auction?.order).toEqual(["p4", "p1", "p2", "p3"]);
		expect(next.auction?.dropped).toEqual([]);
	});
});

describe("bidding", () => {
	it("a legal bid raises the standing bid and advances the rotation", () => {
		const state = place(createGame(2), "p1", 2);
		const { state: opened } = passBuy(state);
		const { state: next, events } = placeBid(opened, 10); // p2 bids the opening floor
		expect(events).toContainEqual({ type: "auction-bid", playerId: "p2", amount: 10 });
		expect(next.auction?.currentBid).toBe(10);
		expect(next.auction?.highBidderId).toBe("p2");
		expect(next.auction?.cursor).toBe(1); // rotates to the passer
	});

	it("rejects bids that do not beat the standing bid, undercut the floor, exceed credits, or fraction", () => {
		const state = place(createGame(2), "p1", 2);
		const { state: opened } = passBuy(state);
		const bid = placeBid(opened, 10).state;
		expect(() => placeBid(bid, 10)).toThrow(/beat the standing bid/);
		expect(() => placeBid(bid, 5)).toThrow(/beat the standing bid/);
		expect(() => placeBid(opened, 9)).toThrow(/below the opening bid/);
		expect(() => placeBid(opened, 10.5)).toThrow(/whole credits/);
		const poor = {
			...opened,
			players: opened.players.map((p) => (p.id === "p2" ? { ...p, credits: 5 } : p)),
		};
		expect(() => placeBid(poor, 10)).toThrow(/exceeds available credits/);
	});

	it("a cursor pointing at a dropped seat refuses to act; an exhausted rotation is malformed", () => {
		const state = createGame(3);
		const stale: AuctionState = {
			spaceIndex: 2,
			currentBid: 0,
			highBidderId: null,
			order: ["p1", "p2", "p3"],
			cursor: 0,
			dropped: ["p1"],
		};
		expect(() => dropOut({ ...state, auction: stale })).toThrow(/already dropped out/);
		expect(() => placeBid({ ...state, auction: stale }, 10)).toThrow(/already dropped out/);
		const exhausted: AuctionState = {
			spaceIndex: 2,
			currentBid: 0,
			highBidderId: null,
			order: ["p1", "p2"],
			cursor: 7,
			dropped: [],
		};
		expect(() => dropOut({ ...state, auction: exhausted })).toThrow(/malformed/);
	});

	it("a non-high bidder dropping leaves the standing bid intact — the high bidder wins", () => {
		const state = place(createGame(2), "p1", 2);
		const { state: opened } = passBuy(state);
		const bid = placeBid(opened, 30).state; // p2 bids 30; cursor → p1
		const dropped = dropOut(bid); // p1 drops (not the high bidder — bid stands)
		// p2 is alone WITH the standing bid → wins at 30 immediately.
		expect(dropped.state.auction).toBeNull();
		expect(dropped.events).toContainEqual({
			type: "auction-won",
			playerId: "p2",
			spaceIndex: 2,
			amount: 30,
		});
	});

	it("the high bidder dropping voids the bid: the rotation fails instead of auto-winning", () => {
		// In pure rotation the high bidder only reaches the cursor when alone
		// (they win), so the void branch is defensive — pin it with a built state.
		const state = createGame(3);
		const handBuilt: AuctionState = {
			spaceIndex: 2,
			currentBid: 30,
			highBidderId: "p1",
			order: ["p1", "p2", "p3"],
			cursor: 0,
			dropped: ["p3"],
		};
		const dropped = dropOut({ ...state, auction: handBuilt }); // p1 (high) drops
		expect(dropped.events).toContainEqual({ type: "auction-dropped", playerId: "p1" });
		expect(dropped.events.some((e) => e.type === "auction-failed")).toBe(true);
		expect(dropped.events.some((e) => e.type === "auction-won")).toBe(false);
		expect(dropped.state.auction).toBeNull();
		expect(dropped.state.ownership[2]).toBeUndefined(); // space stays unowned
	});
});

describe("winning payment", () => {
	it("the last bidder standing pays the bid and claims a fresh estate", () => {
		const state = place(createGame(2), "p1", 2, { credits: 500 });
		const { state: opened } = passBuy(state);
		const bid = placeBid(opened, 45).state; // p2 bids 45
		const won = dropOut(bid); // p1 drops → p2 wins at 45
		expect(won.state.auction).toBeNull();
		expect(credits(won.state, "p2")).toBe(STARTING_CREDITS - 45);
		expect(won.state.ownership[2]).toEqual({
			ownerId: "p2",
			outposts: 0,
			starbase: false,
			mortgaged: false,
		});
		expect(won.events.filter((e) => e.type === "auction-won")).toHaveLength(1);
	});

	it("the winner never drops below zero credits (bids are credit-bounded)", () => {
		const state = place(createGame(2), "p1", 2, { credits: 500 });
		const { state: opened } = passBuy(state);
		const broke = {
			...opened,
			players: opened.players.map((p) => (p.id === "p2" ? { ...p, credits: 12 } : p)),
		};
		const bid = placeBid(broke, 12).state;
		const won = dropOut(bid);
		expect(credits(won.state, "p2")).toBe(0);
		expect(won.state.pendingDebt).toBeNull(); // auctions never create debt
	});
});

describe("the 2p edge", () => {
	it("never force-wins: an all-drop rotation with no bid fails safely", () => {
		const state = place(createGame(2), "p1", 2);
		const { state: opened } = passBuy(state);
		const dropped = dropOut(opened); // p2 drops; p1 remains but never bid
		expect(dropped.state.auction).toBeNull();
		expect(dropped.events.some((e) => e.type === "auction-failed")).toBe(true);
		expect(dropped.events.some((e) => e.type === "auction-won")).toBe(false);
		expect(dropped.state.ownership[2]).toBeUndefined();
	});
});

describe("termination (deadlock-free proof by simulation)", () => {
	it("seeded random bid/drop chaos always resolves within a bounded step count", () => {
		for (let seed = 1; seed <= 25; seed += 1) {
			const rng = mulberry32(seed);
			let state = createGame(4);
			const opened = openAuction(state, 1, "p4"); // Mercury, all solvent
			state = opened.state;
			let steps = 0;
			while (state.auction !== null) {
				if (++steps > 800) throw new Error(`seed ${seed}: auction did not converge`);
				const bidder = auctionCursorPlayer(state, state.auction);
				if (!bidder) throw new Error("malformed rotation");
				if (rng() < 0.5 && bidder.credits >= (state.auction.currentBid || 10) + 1) {
					state = placeBid(
						state,
						Math.min(bidder.credits, (state.auction.currentBid || 10) + 10),
					).state;
				} else {
					state = dropOut(state).state;
				}
			}
			expect(state.auction).toBeNull();
		}
	});

	it("bid wars terminate: players raising to their credit ceiling still resolve", () => {
		let state = createGame(3);
		state = openAuction(state, 27, "p1").state; // The Moon (600) opens at 60
		let steps = 0;
		while (state.auction !== null) {
			if (++steps > 200) throw new Error("bid war did not converge");
			const bidder = auctionCursorPlayer(state, state.auction);
			if (!bidder) throw new Error("malformed rotation");
			const floor = state.auction.currentBid === 0 ? 60 : state.auction.currentBid + 10;
			if (bidder.credits >= floor) {
				state = placeBid(state, Math.min(bidder.credits, floor + 5)).state;
			} else {
				state = dropOut(state).state;
			}
		}
		expect(state.auction).toBeNull();
	});
});

describe("engine guards", () => {
	it("endTurn and roll refuse to run while an auction is open", () => {
		const state = place(createGame(2), "p1", 2);
		const { state: opened } = passBuy(state);
		expect(() => endTurn(opened)).toThrow(/orbital auction/i);
		expect(() => rollDiceAndMove(opened, [1, 1])).toThrow(/orbital auction/i);
	});

	it("openAuction refuses owned, non-saleable, and double auctions", () => {
		const state = createGame(2);
		const owned: GameState = {
			...state,
			ownership: { 1: { ownerId: "p1", outposts: 0, starbase: false, mortgaged: false } },
		};
		expect(() => openAuction(owned, 1, "p1")).toThrow(/already owned/);
		expect(() => openAuction(state, 0, "p1")).toThrow(/not for sale/); // Earth is a corner
		const opened = openAuction(state, 1, "p1").state;
		expect(() => openAuction(opened, 2, "p1")).toThrow(/already running/);
	});

	it("bidding without an auction throws", () => {
		expect(() => placeBid(createGame(2), 10)).toThrow(/no orbital auction/);
		expect(() => dropOut(createGame(2))).toThrow(/no orbital auction/);
	});
});

describe("purity", () => {
	it("never mutates the state it reads", () => {
		const state = place(createGame(3), "p1", 2);
		const snapshot = JSON.parse(JSON.stringify(state));
		const opened = openAuction(state, 2, "p1");
		placeBid(opened.state, 10);
		dropOut(opened.state);
		expect(JSON.parse(JSON.stringify(state))).toEqual(snapshot);
	});
});
