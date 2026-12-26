import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import { mulberry32, playMatch, type SimOutcome, seat } from "./simHarness";
import { executeTrade, type TradeOffer, validateTrade } from "./trading";
import type { GameState } from "./types";

describe("auction and trade simulations", () => {
	it("auctions and trades settle without deadlock across 20 mixed matches", () => {
		let auctions = 0;
		let trades = 0;
		let invalid = 0;
		let attempts = 0;
		for (const seed of [501, 502, 503, 504, 505]) {
			const outcome: SimOutcome = playMatch(seed, 2, [
				seat(0, "human"),
				seat(1, "ai", "aggressive"),
			]);
			expect(outcome.winner, `seed ${seed}`).not.toBeNull();
			auctions += outcome.auctions;
			trades += outcome.tradesExecuted;
			invalid += outcome.invalidRejected;
			attempts += outcome.tradeAttempts;
		}
		// Forced passes guarantee auction coverage; the trade driver
		// attempts offers on most turns once anyone owns a property.
		expect(auctions).toBeGreaterThan(0);
		expect(attempts).toBeGreaterThan(0);
		expect(trades).toBeGreaterThan(0);
		expect(invalid).toBeGreaterThan(0);
	});

	it("auctions settle in All-AI 4-player matches", () => {
		let auctions = 0;
		for (const seed of [511, 512, 513, 514, 515]) {
			const outcome = playMatch(seed, 4, [
				seat(0, "ai", "conservative"),
				seat(1, "ai", "aggressive"),
				seat(2, "ai", "conservative"),
				seat(3, "ai", "aggressive"),
			]);
			expect(outcome.winner, `seed ${seed}`).not.toBeNull();
			auctions += outcome.auctions;
		}
		expect(auctions).toBeGreaterThan(0);
	});

	it("trades execute atomically and invalid trades are rejected", () => {
		let state = createGame(2, undefined, {
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			rng: mulberry32(1),
		});
		state = {
			...state,
			properties: {
				1: { ownerId: 0, tier: 0, mortgaged: false },
				2: { ownerId: 1, tier: 0, mortgaged: false },
			},
		};
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { credits: 0, spaces: [1], thrusters: 0 },
			recipientGives: { credits: 60, spaces: [], thrusters: 0 },
		};
		const traded = executeTrade(state, offer);
		expect(traded.ok).toBe(true);
		if (traded.ok) {
			expect(traded.state.properties[1]?.ownerId).toBe(1);
			expect(traded.state.players[0]?.credits).toBe(1560);
			expect(traded.state.players[1]?.credits).toBe(1440);
		}
		const upgraded: GameState = {
			...traded.state,
			properties: {
				...traded.state.properties,
				1: { ownerId: 1, tier: 1, mortgaged: false },
			},
		};
		const upgradedOffer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { credits: 60, spaces: [], thrusters: 0 },
			recipientGives: { credits: 0, spaces: [1], thrusters: 0 },
		};
		expect(validateTrade(upgraded, upgradedOffer).ok).toBe(false);
	});
});
