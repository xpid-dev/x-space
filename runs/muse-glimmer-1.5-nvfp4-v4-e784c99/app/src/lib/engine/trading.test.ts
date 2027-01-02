import { describe, expect, it } from "vitest";
import { evaluateAiTrade } from "./ai";
import { calculateRent, netWorth } from "./economy";
import {
	acceptTrade,
	createGame,
	declineTrade,
	endTurn,
	proposeTrade,
	rollDiceAndMove,
} from "./game";
import type { GameState, Ownership, TradeOffer } from "./types";

function own(
	state: GameState,
	index: number,
	ownerId: string,
	level: Ownership["upgradeLevel"] = 0,
	mortgaged = false,
): GameState {
	return {
		...state,
		ownership: { ...state.ownership, [index]: { ownerId, upgradeLevel: level, mortgaged } },
	};
}

function offer(patch: Partial<TradeOffer> = {}): TradeOffer {
	return {
		proposerId: "p0",
		recipientId: "p1",
		creditsFromProposer: 0,
		creditsFromRecipient: 0,
		spacesFromProposer: [],
		spacesFromRecipient: [],
		thrustersFromProposer: false,
		thrustersFromRecipient: false,
		...patch,
	};
}

function tradeState(): GameState {
	// p0 owns Venus (2), p1 owns Mercury (1); p0 to move, awaitingRoll.
	return own(own(createGame(2), 2, "p0"), 1, "p1");
}

describe("proposeTrade validation", () => {
	it("accepts a credits-only proposal and records it without moving the turn", () => {
		const s = proposeTrade(tradeState(), offer({ creditsFromProposer: 100 }));
		expect(s.pendingTrade).toEqual(offer({ creditsFromProposer: 100 }));
		expect(s.phase).toBe("awaitingRoll");
		expect(s.players[0]?.credits).toBe(1500);
	});

	it("rejects empty, self, duplicate, overlapping and excessive offers", () => {
		const state = tradeState();
		expect(proposeTrade(state, offer())).toBe(state);
		expect(proposeTrade(state, offer({ recipientId: "p0", creditsFromProposer: 10 }))).toBe(state);
		expect(proposeTrade(state, offer({ creditsFromProposer: 1501 }))).toBe(state);
		expect(proposeTrade(state, offer({ spacesFromProposer: [2, 2] }))).toBe(state);
		expect(proposeTrade(state, offer({ spacesFromProposer: [2], spacesFromRecipient: [2] }))).toBe(
			state,
		);
		expect(proposeTrade(state, offer({ spacesFromProposer: [1] }))).toBe(state); // owned by p1
		expect(proposeTrade(state, offer({ thrustersFromProposer: true }))).toBe(state); // not held
	});

	it("rejects upgraded and mortgaged spaces", () => {
		const upgraded = own(tradeState(), 2, "p0", 1);
		expect(proposeTrade(upgraded, offer({ spacesFromProposer: [2] }))).toBe(upgraded);
		const mortgaged = own(tradeState(), 2, "p0", 0, true);
		expect(proposeTrade(mortgaged, offer({ spacesFromProposer: [2] }))).toBe(mortgaged);
	});

	it("rejects bankrupt parties, wrong proposer, wrong phase and a second pending trade", () => {
		const bankrupt = {
			...tradeState(),
			players: tradeState().players.map((p, i) => (i === 1 ? { ...p, bankrupt: true } : p)),
		};
		expect(proposeTrade(bankrupt, offer({ creditsFromProposer: 10 }))).toBe(bankrupt);
		const wrongProposer = tradeState();
		expect(
			proposeTrade(
				wrongProposer,
				offer({ proposerId: "p1", recipientId: "p0", creditsFromProposer: 10 }),
			),
		).toBe(wrongProposer);
		const proposed = proposeTrade(tradeState(), offer({ creditsFromProposer: 10 }));
		expect(proposeTrade(proposed, offer({ creditsFromProposer: 20 }))).toBe(proposed);
		const midBuy: GameState = {
			...tradeState(),
			phase: "awaitingBuy",
			pendingAction: { kind: "buy", spaceIndex: 3 },
		};
		expect(proposeTrade(midBuy, offer({ creditsFromProposer: 10 }))).toBe(midBuy);
	});
});

describe("accept / decline atomicity", () => {
	it("credits-only accept transfers exactly and clears the offer", () => {
		const proposed = proposeTrade(
			tradeState(),
			offer({ creditsFromProposer: 100, creditsFromRecipient: 40 }),
		);
		const done = acceptTrade(proposed);
		expect(done.pendingTrade).toBeNull();
		expect(done.players[0]?.credits).toBe(1440);
		expect(done.players[1]?.credits).toBe(1560);
	});

	it("space trade completes a pair: System Bonus rent and net worth update atomically", () => {
		const state = tradeState(); // p1: Mercury, p0: Venus
		expect(calculateRent(state, 1)).toBe(30); // base only, pair incomplete
		const proposed = proposeTrade(
			state,
			offer({ spacesFromProposer: [2], creditsFromRecipient: 100 }),
		);
		const done = acceptTrade(proposed);
		expect(done.ownership[2]?.ownerId).toBe("p1");
		expect(done.ownership[1]?.ownerId).toBe("p1");
		expect(calculateRent(done, 2)).toBe(80); // System Bonus: full pair
		expect(done.players[0]?.credits).toBe(1600);
		expect(done.players[1]?.credits).toBe(1400);
		expect(netWorth(done, "p1")).toBe(1540); // 1400 + Mercury 60 + Venus 80
		expect(netWorth(done, "p0")).toBe(1600);
	});

	it("thruster handoff swaps the held flag", () => {
		const state = {
			...tradeState(),
			players: tradeState().players.map((p, i) =>
				i === 0 ? { ...p, hasEscapeThrusters: true } : p,
			),
		};
		const done = acceptTrade(proposeTrade(state, offer({ thrustersFromProposer: true })));
		expect(done.players[0]?.hasEscapeThrusters).toBe(false);
		expect(done.players[1]?.hasEscapeThrusters).toBe(true);
	});

	it("decline clears only the offer", () => {
		const proposed = proposeTrade(tradeState(), offer({ creditsFromProposer: 100 }));
		const declined = declineTrade(proposed);
		expect(declined.pendingTrade).toBeNull();
		expect(declined.players[0]?.credits).toBe(1500);
		expect(declined).not.toBe(proposed);
		const idle = tradeState();
		expect(declineTrade(idle)).toBe(idle);
	});

	it("a pending trade blocks rolling and ending the turn", () => {
		const proposed = proposeTrade(tradeState(), offer({ creditsFromProposer: 10 }));
		expect(rollDiceAndMove(proposed, [1, 1])).toBe(proposed);
		expect(endTurn(proposed)).toBe(proposed);
	});
});

describe("AI trade valuation", () => {
	function aiTradeState(profile: "conservative" | "aggressive"): GameState {
		const state = createGame(2, {
			configs: [
				{ name: "H", hull: "vanguard", color: "#4be1ff", controller: "human" },
				{ name: "A", hull: "cassini", color: "#ffb84d", controller: "ai", aiProfile: profile },
			],
		});
		return own(own(state, 2, "p0"), 1, "p1"); // p0: Venus 80, AI p1: Mercury 60
	}

	it("conservative accepts a fair swap and rejects a lopsided one", () => {
		const state = aiTradeState("conservative");
		// AI gives Mercury (60) for 60 credits: fair. For 10 credits: lopsided.
		expect(
			evaluateAiTrade(state, offer({ spacesFromRecipient: [1], creditsFromProposer: 60 })),
		).toBe(true);
		expect(
			evaluateAiTrade(state, offer({ spacesFromRecipient: [1], creditsFromProposer: 10 })),
		).toBe(false);
	});

	it("aggressive tolerates up to 10% shortfall, conservative does not", () => {
		const agg = aiTradeState("aggressive");
		expect(
			evaluateAiTrade(agg, offer({ creditsFromProposer: 95, creditsFromRecipient: 100 })),
		).toBe(true);
		expect(
			evaluateAiTrade(agg, offer({ creditsFromProposer: 89, creditsFromRecipient: 100 })),
		).toBe(false);
		const cons = aiTradeState("conservative");
		expect(
			evaluateAiTrade(cons, offer({ creditsFromProposer: 95, creditsFromRecipient: 100 })),
		).toBe(false);
	});

	it("pair completion is worth 1.5x, and human recipients are never evaluated", () => {
		const state = aiTradeState("conservative"); // AI owns Mercury; Venus completes the pair
		expect(
			evaluateAiTrade(state, offer({ spacesFromProposer: [2], creditsFromRecipient: 120 })),
		).toBe(true);
		expect(
			evaluateAiTrade(state, offer({ spacesFromProposer: [2], creditsFromRecipient: 121 })),
		).toBe(false);
		expect(
			evaluateAiTrade(tradeState(), offer({ spacesFromProposer: [2], creditsFromRecipient: 80 })),
		).toBe(false);
	});
});
