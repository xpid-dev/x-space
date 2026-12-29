import { describe, expect, it } from "vitest";
import { chooseAiAction } from "./ai";
import {
	auctionBid,
	auctionDropOut,
	createGame,
	endTurn,
	passProperty,
	rollDiceAndMove,
} from "./game";
import type { GameState, PlayerId } from "./types";

function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

function withCredits(state: GameState, id: PlayerId, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, credits } : p)),
	};
}

/** Player 0 lands on Venus (index 2, price 60) and passes. */
function venusAuction(count: 2 | 3 | 4 = 2): GameState {
	return passProperty(rollDiceAndMove(createGame(count, { rng: () => 0.5 }), diceRng([1, 1])));
}

function auctionPending(state: GameState) {
	const pending = state.pendingAction;
	if (pending?.type !== "auction") throw new Error("expected auction pending");
	return pending;
}

describe("Orbital Auctions", () => {
	it("pass opens an auction excluding the lander, opening at 10% of price", () => {
		const pending = auctionPending(venusAuction(3));
		expect(pending.openingBid).toBe(10);
		expect(pending.increment).toBe(10);
		expect(pending.currentBid).toBe(0);
		expect(pending.highBidderId).toBeNull();
		expect(pending.currentBidderId).toBe(1);
		expect(pending.activeBidders).toEqual([1, 2]);
	});

	it("the sole eligible bidder wins immediately at the opening bid", () => {
		const won = auctionBid(venusAuction());
		expect(won.ownership[2]).toEqual({
			ownerId: 1,
			outposts: 0,
			starbase: false,
			mortgaged: false,
		});
		expect(won.players[1]?.credits).toBe(1490);
		expect(won.pendingAction).toBeNull();
		expect(won.log.at(-1)?.kind).toBe("auction");
		expect(won.log.at(-1)?.message).toContain("won the auction for Venus");
	});

	it("all bidders dropping leaves the space unowned and clears pending", () => {
		const dropped = auctionDropOut(venusAuction());
		expect(dropped.pendingAction).toBeNull();
		expect(dropped.ownership[2]).toBeUndefined();
		expect(dropped.log.at(-1)?.message).toContain("ended unsold");
	});

	it("with no eligible bidder, passing clears pending directly", () => {
		const state = withCredits(
			rollDiceAndMove(createGame(2, { rng: () => 0.5 }), diceRng([1, 1])),
			1,
			5,
		);
		expect(passProperty(state).pendingAction).toBeNull();
	});

	it("rotation advances and the high bidder wins when the other bidders drop", () => {
		let state = venusAuction(3);
		state = auctionBid(state); // player 1 bids 10
		expect(auctionPending(state).currentBidderId).toBe(2);
		state = auctionBid(state, 20); // player 2 bids 20
		expect(auctionPending(state).currentBidderId).toBe(1);
		state = auctionDropOut(state); // player 1 (not high) drops -> player 2 wins
		expect(state.pendingAction).toBeNull();
		expect(state.ownership[2]?.ownerId).toBe(2);
		expect(state.players[2]?.credits).toBe(1480);
	});

	it("wraps back to the high bidder only by awarding them the space", () => {
		let state = venusAuction(4); // seats 1, 2, 3 eligible
		state = auctionBid(state); // 1 bids 10
		state = auctionDropOut(state); // 2 drops -> offer moves to 3
		state = auctionDropOut(state); // 3 drops -> scan wraps to high bidder 1: award
		expect(state.pendingAction).toBeNull();
		expect(state.ownership[2]?.ownerId).toBe(1);
		expect(state.players[1]?.credits).toBe(1490);
	});

	it("insolvent bidders are skipped and permanently dropped during rotation", () => {
		let state = withCredits(venusAuction(3), 2, 15);
		state = auctionBid(state); // player 1 bids 10; nextMin 20 > player 2's 15 -> 2 pruned, 1 wins
		expect(state.pendingAction).toBeNull();
		expect(state.ownership[2]?.ownerId).toBe(1);
		expect(state.players[1]?.credits).toBe(1490);
	});

	it("rejects bids below the minimum, above cash, and non-integer amounts", () => {
		const state = venusAuction(3);
		expect(() => auctionBid(state, 9)).toThrow();
		expect(() => auctionBid(state, 10.5)).toThrow();
		const poor = withCredits(venusAuction(3), 1, 12);
		expect(() => auctionBid(poor, 20)).toThrow();
		expect(() => auctionDropOut(withCredits(venusAuction(3), 1, 12))).not.toThrow();
	});

	it("auction pending blocks roll and endTurn until resolved", () => {
		const state = venusAuction();
		expect(() => rollDiceAndMove(state, diceRng([1, 1]))).toThrow();
		expect(() => endTurn(state)).toThrow();
	});

	it("AI bidders never exceed cash or reserve, and drop on unattractive assets", () => {
		// Conservative player 1 with a pair-completing mate (Mercury owned) bids.
		const pairState = {
			...venusAuction(2),
			ownership: {
				1: { ownerId: 1 as PlayerId, outposts: 0 as const, starbase: false, mortgaged: false },
			},
			players: [
				{ ...createGame(2, { rng: () => 0.5 }).players[0], name: "Ada" },
				{
					...createGame(2, { rng: () => 0.5 }).players[1],
					name: "Bo",
					controller: "ai" as const,
					aiProfile: "conservative" as const,
				},
			],
		};
		expect(chooseAiAction(pairState, () => 0)).toEqual({ type: "auction-bid", amount: 10 });
		// Aggressive bidder with only 160 CR: nextMin 10 leaves 150 = reserve, ok; at 150 cash it drops.
		const poorAi = {
			...venusAuction(2),
			players: [
				{ ...createGame(2, { rng: () => 0.5 }).players[0], name: "Ada" },
				{
					...createGame(2, { rng: () => 0.5 }).players[1],
					name: "Bo",
					controller: "ai" as const,
					aiProfile: "aggressive" as const,
					credits: 159,
				},
			],
		};
		expect(chooseAiAction(poorAi, () => 0)).toEqual({ type: "auction-drop" });
		// No pair/synergy and below conservative threshold: drops even when solvent.
		expect(chooseAiAction(venusAuction(2), () => 0)).toEqual({ type: "auction-drop" });
	});

	it("terminates for every 2/3/4-player seat mix under a greedy proxy", () => {
		for (const count of [2, 3, 4] as const) {
			let state = venusAuction(count);
			for (let steps = 0; steps < 50; steps += 1) {
				const pending = state.pendingAction;
				if (pending?.type !== "auction") break;
				const bidder = state.players[pending.currentBidderId];
				const nextMin =
					pending.currentBid === 0 ? pending.openingBid : pending.currentBid + pending.increment;
				// Greedy proxy: never bid above list price.
				state =
					bidder && bidder.credits >= nextMin && nextMin <= 60
						? auctionBid(state, nextMin)
						: auctionDropOut(state);
				if (steps === 49) throw new Error(`auction did not terminate for ${count} players`);
			}
			expect(state.pendingAction).toBeNull();
			expect(state.players.every((p) => p.credits >= 0)).toBe(true);
		}
	});
});
