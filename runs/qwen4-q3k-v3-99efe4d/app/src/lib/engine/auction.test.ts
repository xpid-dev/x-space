import { describe, expect, it } from "vitest";
import {
	auctionOpenBid,
	currentBidderId,
	dropBidder,
	nextBidFor,
	openAuction,
	placeBid,
} from "./auction";
import { getSpace } from "./board";
import { createGame } from "./game";
import type { AuctionState, GameState } from "./types";

/**
 * Milestone 7 — Orbital Auctions. Pins the RFC-review blocking semantics:
 * the passer IS eligible (2P auctions exist), bidding starts clockwise after
 * the passer, the auction closes at ≤1 eligible, a winner requires an actual
 * bid (dropping voids it), and every bid/drop sequence terminates.
 */

/** Mars = idx 5, price 100 → opening bid 10. */
const MARS = 5;

function base(playerCount: 2 | 3 | 4 = 2): GameState {
	return createGame(playerCount, { dealRng: () => 0.5 });
}

/** Puts P0 on Mars; optional per-seat credits. */
function onMars(state: GameState, credits?: number[]): GameState {
	return {
		...state,
		players: state.players.map((p, i) => ({
			...p,
			position: i === 0 ? MARS : p.position,
			credits: credits?.[i] ?? p.credits,
		})),
	};
}

/** Narrows an open auction or fails loudly (no non-null assertions). */
function auctionOf(state: GameState): AuctionState {
	const auction = state.auction;
	if (auction === null) throw new Error("expected an open auction");
	return auction;
}

describe("auction — opening bid math", () => {
	it("opens at 10% of list price, floored at 10 CR", () => {
		expect(auctionOpenBid(100)).toBe(10);
		expect(auctionOpenBid(60)).toBe(10); // floor(6) < 10 → floor
		expect(auctionOpenBid(400)).toBe(40);
		expect(auctionOpenBid(200)).toBe(20);
	});

	it("nextBidFor is minBid cold and highBid + increment after a bid", () => {
		const opened = openAuction(onMars(base()), MARS);
		expect(nextBidFor(auctionOf(opened.state))).toBe(10);
		const bid = placeBid(opened.state, 1);
		expect(nextBidFor(auctionOf(bid.state))).toBe(20);
	});
});

describe("auction — opening & eligibility", () => {
	it("opens with every solvent pilot eligible — the passer included (2P)", () => {
		const opened = openAuction(onMars(base()), MARS);
		const auction = auctionOf(opened.state);
		expect(auction.eligible).toEqual([0, 1]);
		expect(opened.events).toEqual([
			{ kind: "auction-opened", playerId: 0, spaceIndex: MARS, minBid: 10, listPrice: 100 },
		]);
		// Bidding starts clockwise after the passer: player 1 acts first.
		expect(currentBidderId(opened.state)).toBe(1);
	});

	it("skips pilots who cannot cover the opening bid", () => {
		const state = onMars(base(3), [1500, 5, 1500]);
		const opened = openAuction(state, MARS);
		expect(auctionOf(opened.state).eligible).toEqual([0, 2]);
		// First eligible clockwise after the passer is player 2.
		expect(currentBidderId(opened.state)).toBe(2);
	});

	it("cancels cleanly when fewer than two pilots can bid", () => {
		// P1 is broke (5 CR < 10 opening bid) → only the passer remains.
		const state = onMars(base(), [1500, 5]);
		const opened = openAuction(state, MARS);
		expect(opened.state.auction).toBeNull();
		expect(opened.events).toEqual([{ kind: "auction-cancelled", playerId: 0, spaceIndex: MARS }]);
	});

	it("refuses owned, non-property, wrong-position, debt, and nested states", () => {
		const state = onMars(base());
		// Already owned.
		const owned = openAuction(
			{ ...state, ownership: { [MARS]: { ownerId: 1, upgrades: 0, mortgaged: false } } },
			MARS,
		);
		expect(owned.state.auction).toBeNull();
		expect(owned.events).toEqual([]);
		// Card space (idx 4) is not auctionable.
		const onCard = { ...state, players: state.players.map((p) => ({ ...p, position: 4 })) };
		expect(openAuction(onCard, 4).events).toEqual([]);
		// The passer is not standing on the space.
		expect(openAuction(base(), MARS).events).toEqual([]);
		// A debt owns the turn.
		expect(openAuction({ ...state, debt: { amount: 10, creditorId: null } }, MARS).events).toEqual(
			[],
		);
		// An auction already in flight cannot nest.
		const opened = openAuction(state, MARS);
		expect(openAuction(opened.state, MARS).events).toEqual([]);
		// A pending trade owns the turn too.
		const trade = {
			proposerId: 0,
			recipientId: 1,
			creditsA: 10,
			creditsB: 0,
			spacesA: [],
			spacesB: [],
			thrusters: 0,
		};
		expect(openAuction({ ...state, pendingTrade: trade }, MARS).events).toEqual([]);
	});
});

describe("auction — bidding", () => {
	it("advances the pointer and records the bid", () => {
		const opened = openAuction(onMars(base()), MARS);
		const bid = placeBid(opened.state, 1);
		const auction = auctionOf(bid.state);
		expect(auction.highBid).toBe(10);
		expect(auction.highBidderId).toBe(1);
		expect(currentBidderId(bid.state)).toBe(0);
		expect(bid.events).toEqual([
			{ kind: "auction-bid", playerId: 1, spaceIndex: MARS, amount: 10 },
		]);
	});

	it("accepts custom amounts above the increment, within credits", () => {
		const opened = openAuction(onMars(base()), MARS);
		const bid = placeBid(opened.state, 1, 250);
		expect(auctionOf(bid.state).highBid).toBe(250);
		// The next pilot must beat 250 + 10.
		expect(nextBidFor(auctionOf(bid.state))).toBe(260);
	});

	it("rejects: non-current bidders, the high bidder, low amounts, overbid cash", () => {
		const opened = openAuction(onMars(base()), MARS);
		// P0 is not at the pointer yet (P1 acts first).
		expect(placeBid(opened.state, 0).events).toEqual([]);
		const bid = placeBid(opened.state, 1);
		// The high bidder cannot outbid themselves.
		expect(placeBid(bid.state, 1).events).toEqual([]);
		// P0 must beat 20 — anything below is void.
		expect(placeBid(bid.state, 0, 15).events).toEqual([]);
		// …and nobody can bid past their credits.
		const poor = onMars(base(), [1500, 15]);
		const openedPoor = openAuction(poor, MARS);
		expect(placeBid(openedPoor.state, 1, 16).events).toEqual([]);
		expect(placeBid(openedPoor.state, 1).events.length).toBe(1); // 10 ≤ 15 credits
	});
});

describe("auction — resolution", () => {
	it("the last bidder standing wins and pays at their bid", () => {
		const opened = openAuction(onMars(base()), MARS);
		const bid = placeBid(opened.state, 1, 30); // P1 leads at 30 (pointer → P0)
		const dropped = dropBidder(bid.state, 0); // P0 drops → P1 stands alone
		expect(dropped.state.auction).toBeNull();
		expect(dropped.state.ownership[MARS]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(dropped.state.players[1].credits).toBe(1500 - 30);
		expect(dropped.state.players[0].credits).toBe(1500);
		expect(dropped.events.map((e) => e.kind)).toEqual(["auction-dropped", "auction-won"]);
	});

	it("every drop leaves the space unowned", () => {
		const opened = openAuction(onMars(base(3)), MARS);
		// Pointer starts at P1 (clockwise after the passer P0). Two drops shrink
		// eligible to the passer — the auction closes with no bid on the table.
		const d1 = dropBidder(opened.state, 1);
		expect(d1.state.auction).not.toBeNull();
		const d2 = dropBidder(d1.state, 2);
		expect(d2.state.auction).toBeNull();
		expect(d2.state.ownership[MARS]).toBeUndefined();
		expect(d2.events.map((e) => e.kind)).toEqual(["auction-dropped", "auction-closed-unowned"]);
	});

	it("a sole survivor with zero bids does NOT win — the space stays unowned", () => {
		// RFC review blocking #2(a): eligibility shrinks to the passer with no
		// bid ever placed → unowned, not a minBid sale.
		const opened = openAuction(onMars(base(3)), MARS);
		const d1 = dropBidder(opened.state, 1); // P1 drops
		const d2 = dropBidder(d1.state, 2); // P2 drops → only the passer stands
		expect(d2.state.auction).toBeNull();
		expect(d2.state.ownership[MARS]).toBeUndefined();
		expect(d2.events.at(-1)).toEqual({ kind: "auction-closed-unowned", spaceIndex: MARS });
		expect(d2.state.players[0].credits).toBe(1500); // never pays anything
	});

	it("bids escalate across the ring — the last standing pays the final bid", () => {
		// 3P: P1 → P2 → P0 raise by the increment; P1 and P2 drop in turn and
		// P0 (last standing, high bidder at 30) pays exactly 30.
		const opened = openAuction(onMars(base(3)), MARS);
		// eligible [0,1,2], pointer 1 (P1 acts first, clockwise after passer P0).
		let state = placeBid(opened.state, 1, 10).state; // pointer → P2
		state = placeBid(state, 2, 20).state; // pointer → P0
		state = placeBid(state, 0, 30).state; // P0 leads (pointer → P1)
		state = dropBidder(state, 1).state; // P1 drops → eligible [0,2], pointer → P2
		const dropped = dropBidder(state, 2); // P2 drops → eligible [0] → close
		expect(dropped.state.auction).toBeNull();
		expect(dropped.state.ownership[MARS]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(dropped.state.players[0].credits).toBe(1500 - 30);
		expect(dropped.state.players[1].credits).toBe(1500);
		expect(dropped.state.players[2].credits).toBe(1500);
		expect(dropped.events.map((e) => e.kind)).toEqual(["auction-dropped", "auction-won"]);
	});

	it("the high bidder wins when the last drop comes from someone else", () => {
		const opened = openAuction(onMars(base()), MARS);
		const bid = placeBid(opened.state, 1, 10); // P1 leads (pointer → P0)
		const dropped = dropBidder(bid.state, 0); // P0 (not the leader) drops last
		expect(dropped.state.auction).toBeNull();
		expect(dropped.state.ownership[MARS]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(dropped.state.players[1].credits).toBe(1490);
	});
});

describe("auction — deadlock freedom", () => {
	/** mulberry32 — the same tiny seeded PRNG the balance sims use. */
	function mulberry32(seed: number): () => number {
		let a = seed >>> 0;
		return () => {
			a |= 0;
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	it("every random bid/drop sequence terminates with consistent state", () => {
		for (const seed of [1, 7, 99, 424242]) {
			for (const count of [2, 3, 4] as const) {
				const rng = mulberry32(seed);
				const opened = openAuction(onMars(base(count)), MARS);
				expect(opened.state.auction).not.toBeNull();
				let state = opened.state;
				let steps = 0;
				while (state.auction !== null) {
					steps += 1;
					if (steps > 200) throw new Error(`seed ${seed}: auction never settled`);
					const actor = currentBidderId(state);
					if (actor === null) throw new Error(`seed ${seed}: pointer off the roster`);
					const player = state.players[actor];
					if (player === undefined) throw new Error(`seed ${seed}: unknown bidder`);
					const auction = state.auction;
					if (auction === null) break;
					const canRaise = player.credits >= nextBidFor(auction);
					const result =
						canRaise && rng() < 0.6 ? placeBid(state, actor) : dropBidder(state, actor);
					state = result.state;
					// Invariants hold after every transition.
					for (const p of state.players) {
						if (p.credits < 0) throw new Error(`seed ${seed}: negative credits`);
					}
					if (state.auction !== null) {
						if (state.auction.eligible.length < 2) {
							throw new Error(`seed ${seed}: open auction with <2 eligible`);
						}
						if (state.auction.highBidderId !== null) {
							if (!state.auction.eligible.includes(state.auction.highBidderId)) {
								throw new Error(`seed ${seed}: dropped pilot still leads`);
							}
							if (state.auction.highBid < state.auction.minBid) {
								throw new Error(`seed ${seed}: bid below the opening bid`);
							}
						}
					}
				}
				// Settled: exactly one outcome — a paid deed or an unowned space.
				const record = state.ownership[MARS];
				if (record !== undefined) {
					expect(record.ownerId).toBeGreaterThanOrEqual(0);
					expect(record.upgrades).toBe(0);
				}
			}
		}
	});

	it("auction state rides the GameState (persistable, serializable)", () => {
		const opened = openAuction(onMars(base()), MARS);
		const round = JSON.parse(JSON.stringify(opened.state)) as GameState;
		expect(round.auction).toEqual(opened.state.auction);
		expect(getSpace(auctionOf(round).spaceIndex).name).toBe("Mars");
	});
});
