/**
 * M7 Direct Asset Trading tests (docs/8-milestone-trading-auctions.md §2):
 * the full validation matrix, atomic execution (credits/thrusters/ownership
 * + derived System Bonus), decline filing, and the deterministic AI
 * valuation bands per profile. Never mutates on rejection; never throws on
 * a structurally valid AI evaluation.
 */
import { describe, expect, it } from "vitest";
import { holdsPair } from "./economy";
import { createGame, STARTING_CREDITS_CR } from "./game";
import { netWorth } from "./modifiers";
import {
	evaluateAiTrade,
	executeTrade,
	isTileTradable,
	recordTradeDecline,
	validateTrade,
} from "./trade";
import type { GameState, Holding, TradeOffer, TradeSide } from "./types";

const MERCURY = 1; // inner-rock pair with VENUS
const VENUS = 2;
const MARS = 5;

function claim(ownerId: number, over?: Partial<Holding>): Holding {
	return { ownerId, outposts: 0, starbase: false, mortgaged: false, ...over };
}

function side(over?: Partial<TradeSide>): TradeSide {
	return { credits: 0, tiles: [], thrusters: 0, ...over };
}

function offer(over?: Partial<TradeOffer>): TradeOffer {
	return { fromId: 0, toId: 1, give: side(), receive: side(), ...over };
}

/** 2P match: seat 0 active; tiles/thrusters/credits placed for trade tests. */
function tradingPost(): GameState {
	const game = createGame(2);
	return {
		...game,
		ownership: { [MERCURY]: claim(0), [VENUS]: claim(1) },
		players: game.players.map((p) => (p.id === 1 ? { ...p, escapeThrusters: 1 } : { ...p })),
	};
}

function aiRecipient(
	game: GameState,
	profile: "conservative" | "aggressive" = "conservative",
): GameState {
	return {
		...game,
		players: game.players.map((p) =>
			p.id === 1 ? { ...p, controller: "ai", aiProfile: profile } : p,
		),
	};
}

describe("validateTrade — the rejection matrix", () => {
	it("accepts a clean credit-for-tile proposal from the active seat", () => {
		const errors = validateTrade(
			tradingPost(),
			offer({ give: side({ credits: 100 }), receive: side({ tiles: [VENUS] }) }),
		);
		expect(errors).toEqual([]);
	});

	it("rejects self-trades and non-active offerers", () => {
		expect(validateTrade(tradingPost(), offer({ toId: 0 }))).toContain("selfTrade");
		expect(
			validateTrade(tradingPost(), offer({ fromId: 1, toId: 0, give: side({ credits: 10 }) })),
		).toContain("offererNotActive");
	});

	it("rejects bankrupt seats on either side", () => {
		const game = tradingPost();
		const broke = {
			...game,
			players: game.players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
		};
		expect(validateTrade(broke, offer({ give: side({ credits: 10 }) }))).toContain("seatBankrupt");
	});

	it("rejects credits beyond the balance and thrusters beyond holdings", () => {
		const game = tradingPost();
		expect(
			validateTrade(game, offer({ give: side({ credits: STARTING_CREDITS_CR + 1 }) })),
		).toContain("creditsExceedBalance");
		expect(
			validateTrade(game, offer({ receive: side({ credits: STARTING_CREDITS_CR + 1 }) })),
		).toContain("creditsExceedBalance"); // recipient side too
		expect(validateTrade(game, offer({ give: side({ thrusters: 1 }) }))).toContain(
			"thrustersExceedHoldings",
		); // seat 0 holds none
		expect(validateTrade(game, offer({ receive: side({ thrusters: 2 }) }))).toContain(
			"thrustersExceedHoldings",
		); // seat 1 holds one
	});

	it("rejects unowned, upgraded, and mortgaged tiles", () => {
		const game = tradingPost();
		expect(validateTrade(game, offer({ give: side({ tiles: [MARS] }) }))).toContain("tileUnowned");
		const built = {
			...game,
			ownership: { ...game.ownership, [VENUS]: claim(1, { outposts: 1 }) },
		};
		expect(validateTrade(built, offer({ receive: side({ tiles: [VENUS] }) }))).toContain(
			"tileNotTradable",
		);
		const mortgaged = {
			...game,
			ownership: { ...game.ownership, [VENUS]: claim(1, { mortgaged: true }) },
		};
		expect(validateTrade(mortgaged, offer({ receive: side({ tiles: [VENUS] }) }))).toContain(
			"tileNotTradable",
		);
		expect(isTileTradable(game, VENUS, 1)).toBe(true);
		expect(isTileTradable(game, MERCURY, 1)).toBe(false); // not the owner
		expect(isTileTradable(game, 0, 0)).toBe(false); // Earth is not tradable
	});

	it("rejects duplicate tiles and empty offers", () => {
		const game = {
			...tradingPost(),
			ownership: { [MERCURY]: claim(0), [VENUS]: claim(1), [MARS]: claim(0) },
		};
		expect(validateTrade(game, offer({ give: side({ tiles: [MARS, MARS] }) }))).toContain(
			"duplicateTile",
		);
		expect(validateTrade(game, offer())).toContain("emptyOffer");
	});

	it("blocks trades outside the rolling phase", () => {
		const game = tradingPost();
		for (const phase of [
			"awaitingLandingAction",
			"awaitingCard",
			"awaitingLiquidation",
			"awaitingBlackHoleChoice",
			"awaitingAuction",
			"gameOver",
		] as const) {
			expect(validateTrade({ ...game, phase }, offer({ give: side({ credits: 10 }) }))).toContain(
				"phaseBlocked",
			);
		}
	});

	it("never mutates the state it validates", () => {
		const game = tradingPost();
		const snapshot = JSON.stringify(game);
		validateTrade(game, offer({ give: side({ credits: 9999, tiles: [VENUS] }) }));
		expect(JSON.stringify(game)).toBe(snapshot);
	});
});

describe("executeTrade — atomic settlement", () => {
	it("transfers credits, thrusters, and ownership in one settled transition", () => {
		const game = tradingPost();
		const { state, events } = executeTrade(
			game,
			offer({ give: side({ credits: 200 }), receive: side({ tiles: [VENUS], thrusters: 1 }) }),
		);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS_CR - 200);
		expect(state.players[1]?.credits).toBe(STARTING_CREDITS_CR + 200);
		expect(state.players[0]?.escapeThrusters).toBe(1);
		expect(state.players[1]?.escapeThrusters).toBe(0);
		expect(state.ownership[VENUS]?.ownerId).toBe(0);
		expect(state.ownership[MERCURY]?.ownerId).toBe(0);
		expect(state.phase).toBe("rolling"); // turn management continues
		expect(events).toEqual([{ type: "tradeExecuted", fromId: 0, toId: 1 }]);
		expect(state.log.join("\n")).toContain("Trade executed");
	});

	it("flips the derived System Bonus the moment a pair completes", () => {
		const game = tradingPost();
		expect(holdsPair(game, VENUS)).toBe(false);
		const { state } = executeTrade(
			game,
			offer({ give: side({ credits: 100 }), receive: side({ tiles: [VENUS] }) }),
		);
		expect(holdsPair(state, VENUS)).toBe(true);
		// Net worth follows ownership automatically (credits 2000 → 1400 + 2 tiles).
		expect(netWorth(state, 0)).toBe(STARTING_CREDITS_CR - 100 + 60 + 60);
	});

	it("throws on any invalid offer instead of mutating", () => {
		const game = tradingPost();
		const snapshot = JSON.stringify(game);
		expect(() => executeTrade(game, offer())).toThrow(/Trade rejected/);
		expect(() => executeTrade(game, offer({ give: side({ credits: 99999 }) }))).toThrow(/rejected/);
		expect(JSON.stringify(game)).toBe(snapshot);
	});

	it("files a decline in the dispatch log without touching anything else", () => {
		const game = tradingPost();
		const proposal = offer({ give: side({ credits: 100 }), receive: side({ tiles: [VENUS] }) });
		const declined = recordTradeDecline(game, proposal);
		expect(declined.log.length).toBe(game.log.length + 1);
		expect(declined.log[declined.log.length - 1]).toContain("declines");
		expect(declined.ownership).toEqual(game.ownership);
		expect(declined.players).toEqual(game.players);
	});
});

describe("evaluateAiTrade — deterministic valuation", () => {
	it("accepts a fair credit-for-tile offer and refuses a lopsided one", () => {
		const game = aiRecipient(tradingPost());
		expect(
			evaluateAiTrade(
				game,
				offer({ give: side({ credits: 100 }), receive: side({ tiles: [VENUS] }) }),
			),
		).toBe(true); // 100 ≥ 1.1 × 60
		expect(
			evaluateAiTrade(
				game,
				offer({ give: side({ credits: 10 }), receive: side({ tiles: [VENUS] }) }),
			),
		).toBe(false);
	});

	it("always accepts a gift toward the AI and never gives for free", () => {
		const game = aiRecipient(tradingPost());
		expect(evaluateAiTrade(game, offer({ give: side({ credits: 500 }) }))).toBe(true);
		expect(evaluateAiTrade(game, offer({ receive: side({ credits: 500 }) }))).toBe(false);
	});

	it("charges a pair premium for breaking the AI's own color pair", () => {
		// Seat 1 (AI) owns BOTH inner-rock sectors: Venus completes its pair,
		// so handing it over costs a premium — conservative refuses 95 CR
		// (95 < 1.1 × 90), aggressive accepts (95 ≥ 1.0 × 72).
		const paired = {
			...tradingPost(),
			ownership: { [MERCURY]: claim(1), [VENUS]: claim(1) },
		};
		const proposal = offer({ give: side({ credits: 95 }), receive: side({ tiles: [VENUS] }) });
		expect(evaluateAiTrade(aiRecipient(paired, "conservative"), proposal)).toBe(false);
		expect(evaluateAiTrade(aiRecipient(paired, "aggressive"), proposal)).toBe(true);
	});

	it("refuses cash drains that breach the profile reserve", () => {
		const thin = {
			...tradingPost(),
			players: tradingPost().players.map((p) => (p.id === 1 ? { ...p, credits: 160 } : p)),
		};
		const game = aiRecipient(thin);
		// Ratio-fair (115 ≥ 1.1 × 100) but 160 − 100 + 15 = 75 < 150 reserve.
		const drained = offer({
			give: side({ credits: 15, tiles: [MARS] }),
			receive: side({ credits: 100 }),
		});
		const withMars = {
			...game,
			ownership: { ...game.ownership, [MARS]: claim(0) },
		};
		expect(evaluateAiTrade(withMars, drained)).toBe(false);
	});

	it("values kept Escape Thrusters at their CR equivalent", () => {
		const game = aiRecipient(tradingPost()); // seat 1 holds one thruster
		expect(
			evaluateAiTrade(
				game,
				offer({ give: side({ credits: 70 }), receive: side({ thrusters: 1 }) }),
			),
		).toBe(false); // 70 < 1.1 × 70
		expect(
			evaluateAiTrade(
				game,
				offer({ give: side({ credits: 80 }), receive: side({ thrusters: 1 }) }),
			),
		).toBe(true);
	});

	it("refuses invalid offers and human recipients without throwing", () => {
		const game = tradingPost(); // seat 1 still human
		expect(evaluateAiTrade(game, offer({ give: side({ credits: 100 }) }))).toBe(false);
		expect(evaluateAiTrade(game, offer())).toBe(false); // empty offer
		const ai = aiRecipient(game);
		expect(evaluateAiTrade(ai, offer({ give: side({ credits: 99999 }) }))).toBe(false);
	});

	it("is pure across every profile and offer shape", () => {
		const game = aiRecipient(tradingPost());
		const snapshot = JSON.stringify(game);
		evaluateAiTrade(
			game,
			offer({ give: side({ credits: 100 }), receive: side({ tiles: [VENUS] }) }),
		);
		evaluateAiTrade(game, offer({ give: side({ credits: 5 }) }));
		expect(JSON.stringify(game)).toBe(snapshot);
	});
});
