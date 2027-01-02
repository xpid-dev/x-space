/**
 * M7 Orbital Auction engine tests (docs/8-milestone-trading-auctions.md §1):
 * open threshold, clockwise order, bid ladder + hard caps, final claim/drop
 * decision, all-pass, AI bidding bounds, termination, purity, and the
 * persisted-shape guard. Deterministic — no rng anywhere in the auction path.
 */
import { describe, expect, it } from "vitest";
import { chooseAiAuctionAction } from "./ai";
import {
	auctionBidCap,
	auctionMinNextBid,
	auctionOpeningBid,
	canOpenAuction,
	claimAuction,
	cursorBidderId,
	dropOut,
	isAuctionState,
	openAuction,
	placeBid,
	solventBidders,
} from "./auction";
import { pass, resolveLanding } from "./economy";
import { createGame, STARTING_CREDITS_CR } from "./game";
import type { AuctionState, GameState } from "./types";

const VENUS = 2; // price 60 → opening bid 10
const ANDROMEDA = 3; // Galaxy, price 200 → opening bid 20

function landedOnUnclaimed(tile: number, credits?: [number, number]): GameState {
	let game = createGame(2);
	if (credits) {
		game = {
			...game,
			players: game.players.map((p, i) => ({ ...p, credits: credits[i] ?? p.credits })),
		};
	}
	const positioned = {
		...game,
		players: game.players.map((p) => (p.id === 0 ? { ...p, pos: tile } : { ...p })),
	};
	return resolveLanding(positioned).state;
}

function openedAuction(tile = ANDROMEDA, credits?: [number, number]): GameState {
	const state = pass(landedOnUnclaimed(tile, credits)).state;
	if (state.phase !== "awaitingAuction" || !state.auction) {
		throw new Error("expected the auction to open");
	}
	return state;
}

describe("open threshold and order", () => {
	it("opens on pass over an unclaimed rentable tile with ≥2 solvent seats", () => {
		const state = openedAuction();
		expect(state.phase).toBe("awaitingAuction");
		expect(state.auction).toMatchObject({ tile: ANDROMEDA, currentBid: 0, highBidderId: null });
		// Clockwise from the landing seat (0) across solvent seats.
		expect(state.auction?.order).toEqual([0, 1]);
		expect(state.auction?.cursor).toBe(0);
	});

	it("orders clockwise from the landing seat in 4-player matches", () => {
		const game = createGame(4);
		const positioned = {
			...game,
			currentPlayerIndex: 2,
			players: game.players.map((p) => (p.id === 2 ? { ...p, pos: ANDROMEDA } : p)),
		};
		const landed = resolveLanding(positioned).state;
		const state = pass(landed).state;
		expect(state.auction?.order).toEqual([2, 3, 0, 1]);
	});

	it("skips bankrupt and insolvent seats from the order", () => {
		const game = createGame(3);
		const broke = {
			...game,
			players: game.players.map((p) =>
				p.id === 1 ? { ...p, credits: 4 } : p.id === 0 ? { ...p, pos: ANDROMEDA } : p,
			),
		};
		const landed = resolveLanding(broke).state;
		expect(solventBidders(landed, ANDROMEDA)).toEqual([0, 2]);
		const state = pass(landed).state;
		expect(state.auction?.order).toEqual([0, 2]);
	});

	it("leaves the tile unowned when fewer than two seats are solvent", () => {
		const state = pass(landedOnUnclaimed(ANDROMEDA, [STARTING_CREDITS_CR, 5])).state;
		expect(state.phase).toBe("rolling");
		expect(state.auction).toBeNull();
		expect(canOpenAuction(state, ANDROMEDA)).toBe(false);
	});

	it("never opens on owned or non-rentable tiles", () => {
		const game = openedAuction(); // sanity: an open auction exists
		expect(game.auction).not.toBeNull();
		const rolling = { ...game, phase: "rolling" as const, auction: null };
		expect(canOpenAuction(rolling, 0)).toBe(false); // Earth corner
		expect(() => openAuction(rolling, ANDROMEDA, 0)).toThrow(/outside a landing decision/);
	});
});

describe("bid ladder and hard caps", () => {
	it("derives the opening bid, minimum raise, and cap", () => {
		expect(auctionOpeningBid(60)).toBe(10); // 10% floors at the increment
		expect(auctionOpeningBid(200)).toBe(20);
		const open = openedAuction().auction;
		if (!open) throw new Error("expected an open auction");
		expect(auctionMinNextBid(open)).toBe(20); // opening bid first
		const bid = placeBid(openedAuction(), 0, 20).state;
		const raised = bid.auction;
		if (!raised) throw new Error("expected an open auction");
		expect(auctionMinNextBid(raised)).toBe(30); // +10 minimum raise
		expect(auctionBidCap(bid, 0)).toBe(200); // min(credits, list price)
	});

	it("advances the cursor clockwise after each bid", () => {
		let state = openedAuction();
		state = placeBid(state, 0, 20).state;
		expect(state.auction?.cursor).toBe(1);
		expect(state.auction?.currentBid).toBe(20);
		expect(state.auction?.highBidderId).toBe(0);
		expect(cursorBidderId(state)).toBe(1);
	});

	it("rejects bids at or below the minimum, above the cap, and out of turn", () => {
		const state = openedAuction();
		expect(() => placeBid(state, 0, 19)).toThrow(/minimum/);
		const raised = placeBid(state, 0, 20).state; // cursor now seat 1
		expect(() => placeBid(raised, 1, 20)).toThrow(/minimum/); // must raise
		expect(() => placeBid(state, 1, 30)).toThrow(/turn order/); // not the cursor
		const poor = openedAuction(ANDROMEDA, [35, STARTING_CREDITS_CR]);
		expect(() => placeBid(poor, 0, 36)).toThrow(/cap/); // 35 credits + price 200 → 35
	});

	it("enforces the list-price cap even when credits are deep", () => {
		const state = openedAuction(ANDROMEDA, [5000, STARTING_CREDITS_CR]);
		expect(auctionBidCap(state, 0)).toBe(200);
		expect(() => placeBid(state, 0, 201)).toThrow(/cap/);
		expect(() => placeBid(state, 0, 200)).not.toThrow();
	});

	it("throws outside an open auction", () => {
		const rolling = { ...createGame(2), phase: "rolling" as const };
		expect(() => placeBid(rolling, 0, 10)).toThrow(/outside an open auction/);
		expect(() => dropOut(rolling, 0)).toThrow(/outside an open auction/);
	});
});

describe("final decision: claim or all-pass", () => {
	it("the final seat claims at the standing bid and pays", () => {
		let state = openedAuction();
		state = placeBid(state, 0, 50).state; // 0 leads, cursor 1
		state = dropOut(state, 1).state; // final decision for seat 0
		expect(state.phase).toBe("awaitingAuction"); // stays open for the claim
		expect(state.auction?.order).toEqual([0]);
		const won = claimAuction(state, 0);
		expect(won.state.phase).toBe("rolling");
		expect(won.state.auction).toBeNull();
		expect(won.state.ownership[ANDROMEDA]).toEqual({
			ownerId: 0,
			outposts: 0,
			starbase: false,
			mortgaged: false,
		});
		expect(won.state.players[0]?.credits).toBe(STARTING_CREDITS_CR - 50);
		expect(won.events).toContainEqual({
			type: "auctionWon",
			tile: ANDROMEDA,
			amount: 50,
			bidderId: 0,
		});
	});

	it("claims at the opening bid when no bid ever landed", () => {
		let state = openedAuction(); // 200 CR gate → opening 20
		state = dropOut(state, 0).state; // seat 0 drops first → final seat 1
		expect(state.auction?.order).toEqual([1]);
		const won = claimAuction(state, 1);
		expect(won.state.ownership[ANDROMEDA]?.ownerId).toBe(1);
		expect(won.state.players[1]?.credits).toBe(STARTING_CREDITS_CR - 20);
	});

	it("the final drop leaves the sector unclaimed (all-pass)", () => {
		let state = openedAuction();
		state = placeBid(state, 0, 30).state;
		state = dropOut(state, 1).state; // seat 0 is final
		const closed = dropOut(state, 0);
		expect(closed.state.phase).toBe("rolling");
		expect(closed.state.auction).toBeNull();
		expect(closed.state.ownership[ANDROMEDA]).toBeUndefined();
		expect(closed.events).toContainEqual({ type: "auctionAllPass", tile: ANDROMEDA });
		expect(closed.state.log.join("\n")).toContain("remains unclaimed");
	});

	it("rejects bids once the final seat stands and claims with >1 seat", () => {
		const state = openedAuction();
		expect(() => claimAuction(state, 0)).toThrow(/final seat/);
		const finalSeat = dropOut(state, 0).state; // seat 1 stands alone
		expect(() => placeBid(finalSeat, 1, 40)).toThrow(/claim or drop/);
	});

	it("never lets a claim go for free below the opening bid", () => {
		const state = openedAuction(VENUS); // opening 10
		const finalSeat = dropOut(state, 0).state;
		const won = claimAuction(finalSeat, 1);
		expect(won.state.players[1]?.credits).toBe(STARTING_CREDITS_CR - 10);
	});
});

describe("AI bidding bounds (chooseAiAuctionAction)", () => {
	function aiSeat(state: GameState, id: number, profile: "conservative" | "aggressive"): GameState {
		return {
			...state,
			players: state.players.map((p) =>
				p.id === id ? { ...p, controller: "ai", aiProfile: profile } : p,
			),
		};
	}

	it("yields (null) when the cursor seat is human", () => {
		expect(chooseAiAuctionAction(openedAuction())).toBeNull();
	});

	it("never bids above min(credits, list price) at any profile", () => {
		const thin = aiSeat(openedAuction(ANDROMEDA, [55, STARTING_CREDITS_CR]), 0, "aggressive");
		const action = chooseAiAuctionAction(thin);
		expect(action?.kind).toBe("auction");
		if (action?.kind === "auction" && action.choice === "bid") {
			expect(action.amount).toBeLessThanOrEqual(55);
			expect(action.amount).toBeGreaterThanOrEqual(20);
		}
	});

	it("drops when the cash ceiling cannot cover the minimum raise", () => {
		// Conservative bidReserve 200: a seat holding 205 keeps only 5 CR of
		// cash ceiling — far below the 20 CR opening bid on the gate.
		const thin = aiSeat(openedAuction(ANDROMEDA, [205, STARTING_CREDITS_CR]), 0, "conservative");
		expect(chooseAiAuctionAction(thin)).toMatchObject({ choice: "drop" });
		// Aggressive (reserve 40) clears the same bar and bids.
		const liquid = aiSeat(openedAuction(ANDROMEDA, [205, STARTING_CREDITS_CR]), 0, "aggressive");
		expect(chooseAiAuctionAction(liquid)).toMatchObject({ choice: "bid", amount: 20 });
	});

	it("claims or drops as the final seat based on the same ceiling", () => {
		let state = openedAuction(ANDROMEDA, [500, STARTING_CREDITS_CR]);
		state = aiSeat(state, 1, "aggressive");
		// Seat 0 (human) drops first → seat 1 stands alone with the final call.
		const finalSeat = dropOut(state, 0).state;
		expect(finalSeat.auction?.order).toEqual([1]);
		expect(finalSeat.auction?.cursor).toBe(0);
		expect(chooseAiAuctionAction(finalSeat)).toMatchObject({ choice: "claim" });
	});

	it("is pure: never mutates the state it reads", () => {
		const state = openedAuction();
		const snapshot = JSON.stringify(state);
		chooseAiAuctionAction(aiSeat(state, 0, "aggressive"));
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});

describe("termination, purity, and persistence shape", () => {
	it("terminates any ladder within a bounded number of steps", () => {
		// Every seat bids to its cap, then drops: bounded by cap/min-increment.
		let state = openedAuction(ANDROMEDA, [300, 300]);
		let steps = 0;
		while (state.phase === "awaitingAuction" && state.auction) {
			steps += 1;
			if (steps > 100) throw new Error("auction did not terminate");
			const auction: AuctionState = state.auction;
			const bidderId = auction.order[auction.cursor];
			if (bidderId === undefined) throw new Error("empty order");
			const minimum = auctionMinNextBid(auction);
			const cap = auctionBidCap(state, bidderId);
			if (auction.order.length === 1) {
				state =
					minimum <= cap ? claimAuction(state, bidderId).state : dropOut(state, bidderId).state;
			} else if (minimum <= cap) {
				state = placeBid(state, bidderId, minimum).state;
			} else {
				state = dropOut(state, bidderId).state;
			}
		}
		expect(state.phase).toBe("rolling");
		expect(steps).toBeLessThanOrEqual(60);
	});

	it("placeBid/dropOut never mutate their input state", () => {
		const state = openedAuction();
		const snapshot = JSON.stringify(state);
		placeBid(state, 0, 20);
		dropOut(state, 0);
		expect(JSON.stringify(state)).toBe(snapshot);
	});

	it("auction state survives a JSON round-trip (persistence parity)", () => {
		const state = openedAuction();
		const bid = placeBid(state, 0, 25).state;
		const restored = JSON.parse(JSON.stringify(bid)) as GameState;
		expect(restored.auction).toEqual(bid.auction);
		expect(isAuctionState(restored.auction)).toBe(true);
	});

	it("isAuctionState rejects malformed blocks", () => {
		const good = openedAuction().auction;
		expect(isAuctionState(good)).toBe(true);
		expect(isAuctionState(null)).toBe(false);
		expect(isAuctionState({ ...good, tile: 99 })).toBe(false);
		expect(isAuctionState({ ...good, currentBid: -1 })).toBe(false);
		expect(isAuctionState({ ...good, order: [0, 0] })).toBe(false); // duplicate seat
		expect(isAuctionState({ ...good, order: [] })).toBe(false);
		expect(isAuctionState({ ...good, cursor: 5 })).toBe(false);
		expect(isAuctionState({ ...good, highBidderId: "x" })).toBe(false);
	});
});
