import { describe, expect, it } from "vitest";
import { netWorth } from "./economy";
import { createGame } from "./game";
import {
	evaluateAiTrade,
	executeTrade,
	type TradeOffer,
	tradeValue,
	validateTrade,
} from "./trading";

function baseGame() {
	const game = createGame(2);
	game.properties[1] = { ownerId: 0, tier: 0, mortgaged: false }; // Mercury, P0
	game.properties[2] = { ownerId: 1, tier: 0, mortgaged: false }; // Venus, P1
	return game;
}

const empty = { credits: 0, spaces: [] as number[], thrusters: 0 };

describe("validateTrade", () => {
	it("accepts a fair credits-for-planet offer", () => {
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [1] },
			recipientGives: { ...empty, credits: 60 },
		};
		expect(validateTrade(baseGame(), offer).ok).toBe(true);
	});
	it("rejects self-trades, non-current proposers, and empty offers", () => {
		const self: TradeOffer = {
			proposerId: 0,
			recipientId: 0,
			proposerGives: empty,
			recipientGives: empty,
		};
		expect(validateTrade(baseGame(), self).ok).toBe(false);
		const notCurrent: TradeOffer = {
			proposerId: 1,
			recipientId: 0,
			proposerGives: empty,
			recipientGives: { ...empty, credits: 1 },
		};
		expect(validateTrade(baseGame(), notCurrent).ok).toBe(false);
		const emptyOffer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: empty,
			recipientGives: empty,
		};
		expect(validateTrade(baseGame(), emptyOffer).ok).toBe(false);
	});
	it("rejects upgraded, mortgaged, unowned, and over-balance bundles", () => {
		const upgraded = baseGame();
		upgraded.properties[1] = { ownerId: 0, tier: 1, mortgaged: false };
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [1] },
			recipientGives: { ...empty, credits: 60 },
		};
		expect(validateTrade(upgraded, offer).ok).toBe(false);
		const mortgaged = baseGame();
		mortgaged.properties[1] = { ownerId: 0, tier: 0, mortgaged: true };
		expect(validateTrade(mortgaged, offer).ok).toBe(false);
		const unowned: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [5] },
			recipientGives: { ...empty, credits: 60 },
		};
		expect(validateTrade(baseGame(), unowned).ok).toBe(false);
		const overdraw: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, credits: 9999 },
			recipientGives: empty,
		};
		expect(validateTrade(baseGame(), overdraw).ok).toBe(false);
	});
	it("rejects thruster trades to a player who already holds one", () => {
		const game = baseGame();
		game.players[0] = { ...game.players[0], heldCards: ["escape-thrusters"] };
		game.players[1] = { ...game.players[1], heldCards: ["escape-thrusters"] };
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, thrusters: 1 },
			recipientGives: empty,
		};
		expect(validateTrade(game, offer).ok).toBe(false);
	});
	it("rejects out-of-range space indices without throwing", () => {
		for (const bad of [999, 28, -1]) {
			const offer: TradeOffer = {
				proposerId: 0,
				recipientId: 1,
				proposerGives: { ...empty, spaces: [bad] },
				recipientGives: { ...empty, credits: 60 },
			};
			expect(() => validateTrade(baseGame(), offer)).not.toThrow();
			expect(validateTrade(baseGame(), offer).ok).toBe(false);
			expect(() => executeTrade(baseGame(), offer)).not.toThrow();
			expect(executeTrade(baseGame(), offer).ok).toBe(false);
		}
		// Valuation also skips out-of-range indices instead of throwing.
		// Mercury (60) + 25% pair bonus for Venus owner = 75; 999 skipped.
		expect(tradeValue(baseGame(), 1, { ...empty, spaces: [999, 1] })).toBe(75);
	});
	it("rejects overlapping spaces across both bundles", () => {
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [1] },
			recipientGives: { ...empty, spaces: [1] },
		};
		expect(validateTrade(baseGame(), offer).ok).toBe(false);
	});
});

describe("executeTrade", () => {
	it("atomically swaps ownership and credits, updating net worth", () => {
		const game = baseGame();
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [1] },
			recipientGives: { ...empty, credits: 60 },
		};
		const result = executeTrade(game, offer);
		expect(result.ok).toBe(true);
		expect(result.state.properties[1]?.ownerId).toBe(1);
		expect(result.state.players[0]?.credits).toBe(1500 + 60);
		expect(result.state.players[1]?.credits).toBe(1500 - 60);
		expect(netWorth(result.state, 1)).toBe(1440 + 60 + 80);
		// Original state untouched.
		expect(game.properties[1]?.ownerId).toBe(0);
	});
	it("moves Escape Thrusters", () => {
		const game = baseGame();
		game.players[0] = { ...game.players[0], heldCards: ["escape-thrusters"] };
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, thrusters: 1 },
			recipientGives: { ...empty, credits: 150 },
		};
		const result = executeTrade(game, offer);
		expect(result.ok).toBe(true);
		expect(result.state.players[0]?.heldCards).toEqual([]);
		expect(result.state.players[1]?.heldCards).toEqual(["escape-thrusters"]);
	});
	it("refuses invalid offers without mutating state", () => {
		const game = baseGame();
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [2] },
			recipientGives: empty,
		};
		const result = executeTrade(game, offer);
		expect(result.ok).toBe(false);
		expect(result.state).toBe(game);
	});
});

describe("AI trade evaluation", () => {
	function aiGame() {
		return createGame(2, undefined, {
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
	}
	it("accepts a fair-value trade and rejects a lopsided one", () => {
		const game = aiGame();
		game.properties[1] = { ownerId: 0, tier: 0, mortgaged: false };
		game.properties[2] = { ownerId: 1, tier: 0, mortgaged: false };
		const fair: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, spaces: [1] },
			recipientGives: { ...empty, credits: 60 },
		};
		expect(evaluateAiTrade(game, fair)).toBe(true);
		const lopsided: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, credits: 10 },
			recipientGives: { ...empty, spaces: [2] },
		};
		expect(evaluateAiTrade(game, lopsided)).toBe(false);
	});
	it("never accepts below its reserve floor", () => {
		const game = aiGame();
		game.players[1] = { ...game.players[1], credits: 120 };
		game.properties[2] = { ownerId: 1, tier: 0, mortgaged: false };
		const offer: TradeOffer = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { ...empty, credits: 10 },
			recipientGives: { ...empty, credits: 100 },
		};
		// Post-trade credits 30 < aggressive reserve 100.
		expect(evaluateAiTrade(game, offer)).toBe(false);
		expect(tradeValue(game, 1, { credits: 0, spaces: [2], thrusters: 0 })).toBe(80);
	});
});
