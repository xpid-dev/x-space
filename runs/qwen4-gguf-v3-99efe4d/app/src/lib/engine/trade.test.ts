/**
 * Milestone 7 Direct Asset Trading: offer validation (every rejection code),
 * atomic execution (credits, ownership both ways, thruster hand-over, derived
 * System Bonus / net worth), the tradeable-holdings gate, the deterministic AI
 * valuation, and determinism. Every test runs against the pure engine — no
 * DOM, no timers.
 */
import { describe, expect, it } from "vitest";
import { GALAXY_PRICE, galaxyRentFor, netWorth, ownsFullPair, priceOf } from "./economy";
import { createGame } from "./game";
import {
	assetValueFor,
	describeOffer,
	emptyTradeAssets,
	evaluateTradeFor,
	executeTrade,
	logTradeDecline,
	logTradeWithdrawn,
	proposeTradeOffer,
	TRADE_GALAXY_SYNERGY,
	TRADE_PAIR_PREMIUM,
	TRADE_THRUSTER_VALUE,
	tradeableHoldings,
	tradeRejectionText,
	validateTradeOffer,
} from "./trade";
import type { AuctionState, GameState, LiquidationDemand, TradeAssets, TradeOffer } from "./types";

const START = createGame(2).players[0].credits;

// ---- Pure test-setup helpers (they never touch the state under test). ----

function setOwner(state: GameState, index: number, playerId: number): GameState {
	return { ...state, owners: { ...state.owners, [index]: playerId } };
}

function setUpgrades(state: GameState, index: number, level: number): GameState {
	return { ...state, upgrades: { ...state.upgrades, [index]: level } };
}

function setMortgaged(state: GameState, index: number, value: boolean): GameState {
	return { ...state, mortgaged: { ...state.mortgaged, [index]: value } };
}

function withCredits(state: GameState, playerId: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
	};
}

function withThrusters(state: GameState, playerId: number, count: number): GameState {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === playerId
				? {
						...p,
						heldCards: [
							...p.heldCards,
							...Array.from({ length: count }, () => "escapeThrusters" as const),
						],
					}
				: p,
		),
	};
}

function withEliminated(state: GameState, playerId: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, isEliminated: true } : p)),
	};
}

/** P0 holds Mercury (innerRock), P1 holds Venus (innerRock) — a trade pair. */
function baseGame(): GameState {
	return setOwner(setOwner(createGame(2), 1, 0), 2, 1);
}

function assets(partial: Partial<TradeAssets> = {}): TradeAssets {
	return { ...emptyTradeAssets(), ...partial };
}

function offer(
	fromId: number,
	toId: number,
	from: TradeAssets,
	to: TradeAssets,
	proposedTurn = 0,
): TradeOffer {
	return { fromId, toId, from, to, proposedTurn };
}

const THRUSTERS = (state: GameState, playerId: number): number =>
	state.players.find((p) => p.id === playerId)?.heldCards.filter((c) => c === "escapeThrusters")
		.length ?? 0;

describe("validateTradeOffer — global gates", () => {
	const legal = () => offer(0, 1, assets({ credits: 10 }), assets({ planetIndexes: [2] }));

	it("accepts a legal offer", () => {
		expect(validateTradeOffer(baseGame(), legal())).toBeNull();
	});

	it("rejects a self-trade", () => {
		expect(
			validateTradeOffer(baseGame(), offer(0, 0, assets({ credits: 10 }), assets({}))),
		).toEqual({ code: "selfTrade" });
	});

	it("rejects once the match is over", () => {
		const over = { ...baseGame(), winner: 0 };
		expect(validateTradeOffer(over, legal())).toEqual({ code: "matchOver" });
	});

	it("rejects while an Orbital Auction is open", () => {
		const gavel: AuctionState = {
			index: 6,
			listPrice: 180,
			startBid: 18,
			currentBid: 0,
			activeBidders: [0, 1],
			turnPlayerId: 0,
		};
		expect(validateTradeOffer({ ...baseGame(), auction: gavel }, legal())).toEqual({
			code: "auctionOpen",
		});
	});

	it("rejects while a debt is open", () => {
		const debt: LiquidationDemand = { owed: 100, creditorId: null, source: "fuel" };
		expect(validateTradeOffer({ ...baseGame(), liquidation: debt }, legal())).toEqual({
			code: "liquidationOpen",
		});
	});

	it("rejects an eliminated party", () => {
		expect(validateTradeOffer(withEliminated(baseGame(), 1), legal())).toEqual({
			code: "eliminated",
			playerId: 1,
		});
	});

	it("rejects an offer that puts nothing on the table", () => {
		expect(validateTradeOffer(baseGame(), offer(0, 1, assets({}), assets({})))).toEqual({
			code: "emptyOffer",
		});
	});
});

describe("validateTradeOffer — side gates", () => {
	it("rejects credits beyond the proposer's balance", () => {
		const poor = withCredits(baseGame(), 0, 50);
		expect(
			validateTradeOffer(
				poor,
				offer(0, 1, assets({ credits: 100 }), assets({ planetIndexes: [2] })),
			),
		).toEqual({ code: "creditsExceed", side: "from" });
	});

	it("rejects credits beyond the recipient's balance", () => {
		expect(
			validateTradeOffer(
				baseGame(),
				offer(0, 1, assets({ credits: 10 }), assets({ planetIndexes: [2], credits: 5000 })),
			),
		).toEqual({ code: "creditsExceed", side: "to" });
	});

	it("rejects thrusters the proposer does not hold", () => {
		expect(
			validateTradeOffer(
				baseGame(),
				offer(0, 1, assets({ thrusters: 1 }), assets({ credits: 10 })),
			),
		).toEqual({ code: "thrustersNotHeld", playerId: 0 });
	});

	it("rejects an upgraded holding", () => {
		const upgraded = setUpgrades(baseGame(), 1, 1);
		expect(
			validateTradeOffer(
				upgraded,
				offer(0, 1, assets({ planetIndexes: [1] }), assets({ credits: 10 })),
			),
		).toEqual({ code: "upgraded", playerId: 0, index: 1 });
	});

	it("rejects a mortgaged holding (the debt-dodge hole)", () => {
		const mortgaged = setMortgaged(baseGame(), 1, true);
		expect(
			validateTradeOffer(
				mortgaged,
				offer(0, 1, assets({ planetIndexes: [1] }), assets({ credits: 10 })),
			),
		).toEqual({ code: "mortgaged", playerId: 0, index: 1 });
	});

	it("rejects a holding the proposer does not own", () => {
		// P0 offers Mars (5), which P0 does not own.
		expect(
			validateTradeOffer(
				baseGame(),
				offer(0, 1, assets({ planetIndexes: [5] }), assets({ credits: 10 })),
			),
		).toEqual({ code: "notOwned", playerId: 0, index: 5 });
	});

	it("rejects a planet listed in the galaxy slot (and vice versa)", () => {
		// Index 3 is a galaxy; listing it as a planet is not tradeable.
		expect(
			validateTradeOffer(
				baseGame(),
				offer(0, 1, assets({ planetIndexes: [3] }), assets({ credits: 10 })),
			),
		).toEqual({ code: "notTradeableKind", index: 3 });
	});

	it("rejects a duplicated asset", () => {
		expect(
			validateTradeOffer(
				baseGame(),
				offer(0, 1, assets({ planetIndexes: [1, 1] }), assets({ credits: 10 })),
			),
		).toEqual({ code: "duplicateAsset", index: 1 });
	});
});

describe("tradeRejectionText", () => {
	it("explains rejections in UI copy", () => {
		expect(tradeRejectionText({ code: "selfTrade" })).toContain("yourself");
		expect(tradeRejectionText({ code: "upgraded", playerId: 0, index: 1 })).toContain("Mercury");
		expect(tradeRejectionText({ code: "mortgaged", playerId: 0, index: 1 })).toContain("mortgaged");
		expect(tradeRejectionText({ code: "auctionOpen" })).toContain("Auction");
		expect(tradeRejectionText({ code: "emptyOffer" })).toContain("nothing");
	});
});

describe("proposeTradeOffer", () => {
	it("logs a submitted offer", () => {
		const next = proposeTradeOffer(
			baseGame(),
			offer(0, 1, assets({ credits: 100 }), assets({ planetIndexes: [2] })),
		);
		expect(next.log.some((e) => e.text.includes("offered") && e.text.includes("a trade"))).toBe(
			true,
		);
	});

	it("throws on an invalid offer", () => {
		expect(() =>
			proposeTradeOffer(baseGame(), offer(0, 0, assets({ credits: 10 }), assets({}))),
		).toThrow(/Trade proposal rejected/);
	});
});

describe("executeTrade — atomic settlement", () => {
	it("moves credits, flips ownership both ways, hands over thrusters, logs", () => {
		const state = withThrusters(baseGame(), 0, 2); // P0 holds two thrusters
		// P0 gives Mercury + 1 thruster + 40₡; P1 gives Venus + 100₡.
		const o = offer(
			0,
			1,
			assets({ planetIndexes: [1], thrusters: 1, credits: 40 }),
			assets({ planetIndexes: [2], credits: 100 }),
		);
		const next = executeTrade(state, o);
		expect(next.owners[1]).toBe(1); // P1 takes Mercury
		expect(next.owners[2]).toBe(0); // P0 takes Venus
		// P0: -40 (gives) + 100 (receives) = +60.  P1: +40 - 100 = -60.
		expect(next.players[0].credits).toBe(START + 60);
		expect(next.players[1].credits).toBe(START - 60);
		expect(THRUSTERS(next, 0)).toBe(1); // P0: 2 → 1
		expect(THRUSTERS(next, 1)).toBe(1); // P1: 0 → 1
		expect(next.log.some((e) => e.text.includes("completed a trade"))).toBe(true);
	});

	it("throws on an accepted-but-stale offer instead of executing", () => {
		const o = offer(0, 1, assets({ planetIndexes: [1] }), assets({ planetIndexes: [2] }));
		// The world drifts: P1 mortgages Venus while the offer waits.
		const drifted = setMortgaged(baseGame(), 2, true);
		expect(() => executeTrade(drifted, o)).toThrow(/Trade execution rejected/);
	});

	it("a pair-completing trade updates the derived System Bonus + net worth", () => {
		// P0 owns Mercury; buys Venus from P1 for 100₡ → the innerRock pair.
		const next = executeTrade(
			baseGame(),
			offer(0, 1, assets({ credits: 100 }), assets({ planetIndexes: [2] })),
		);
		expect(ownsFullPair(baseGame(), 0, "innerRock")).toBe(false);
		expect(ownsFullPair(next, 0, "innerRock")).toBe(true);
		// Net worth is derived: 1400 credits + Mercury 60 + Venus 100.
		expect(netWorth(next, 0)).toBe(START - 100 + priceOf(1) + priceOf(2));
	});
});

describe("tradeableHoldings", () => {
	it("excludes upgraded and mortgaged holdings", () => {
		let state = setOwner(baseGame(), 5, 0); // P0 also owns Mars
		state = setUpgrades(state, 5, 1); // Mars upgraded
		state = setMortgaged(state, 1, true); // Mercury mortgaged
		expect(tradeableHoldings(state, 0).planets).toEqual([]);
	});

	it("lists bare planets and galaxies", () => {
		let state = setOwner(createGame(2), 1, 0); // P0 owns Mercury
		state = setOwner(state, 3, 0); // P0 owns Andromeda (galaxy)
		const holdings = tradeableHoldings(state, 0);
		expect(holdings.planets).toContain(1);
		expect(holdings.galaxies).toContain(3);
	});
});

describe("assetValueFor — the deterministic AI valuation", () => {
	it("values credits and thrusters at face", () => {
		const s = baseGame();
		expect(assetValueFor(s, 0, assets({ credits: 300 }))).toBe(300);
		expect(assetValueFor(s, 0, assets({ thrusters: 2 }))).toBe(2 * TRADE_THRUSTER_VALUE);
	});

	it("values a pair-completing planet above list", () => {
		const s = baseGame(); // P0 owns Mercury; Venus completes the pair
		expect(assetValueFor(s, 0, assets({ planetIndexes: [2] }))).toBe(
			priceOf(2) + Math.round(priceOf(2) * TRADE_PAIR_PREMIUM),
		);
	});

	it("values a non-pair planet at list", () => {
		const s = baseGame(); // P0 owns no redFrontier
		expect(assetValueFor(s, 0, assets({ planetIndexes: [5] }))).toBe(priceOf(5));
	});

	it("values a galaxy at price plus capitalized rent synergy", () => {
		const s = baseGame(); // P0 owns zero galaxies
		const expected = GALAXY_PRICE + (galaxyRentFor(1) - galaxyRentFor(0)) * TRADE_GALAXY_SYNERGY;
		expect(assetValueFor(s, 0, assets({ galaxyIndexes: [3] }))).toBe(expected);
	});
});

describe("evaluateTradeFor", () => {
	it("scores an offer as received minus given", () => {
		const s = baseGame();
		expect(
			evaluateTradeFor(s, 1, offer(0, 1, assets({ credits: 300 }), assets({ credits: 100 }))),
		).toBe(200);
		expect(
			evaluateTradeFor(s, 1, offer(0, 1, assets({ credits: 100 }), assets({ credits: 300 }))),
		).toBe(-200);
	});
});

describe("describeOffer + decline/withdraw logs", () => {
	it("renders offer copy with soft hyphens stripped", () => {
		const o = offer(
			0,
			1,
			assets({ credits: 300, planetIndexes: [5] }),
			assets({ planetIndexes: [2], thrusters: 1 }),
		);
		expect(describeOffer(o)).toBe("300₡ + Mars for Venus + Thrusters ×1");
	});

	it("logs a decline and a withdrawal", () => {
		const o = offer(0, 1, assets({ credits: 100 }), assets({ planetIndexes: [2] }));
		const declined = logTradeDecline(baseGame(), o, "the recipient turned it down");
		expect(declined.log.some((e) => e.text.includes("turned down"))).toBe(true);
		const withdrawn = logTradeWithdrawn(baseGame(), o);
		expect(withdrawn.log.some((e) => e.text.includes("withdrew the trade offer"))).toBe(true);
	});
});

describe("determinism", () => {
	it("identical inputs yield identical scores and settlements", () => {
		const s = baseGame();
		const o = offer(
			0,
			1,
			assets({ planetIndexes: [1], credits: 50 }),
			assets({ planetIndexes: [2] }),
		);
		expect(evaluateTradeFor(s, 1, o)).toBe(evaluateTradeFor(s, 1, o));
		expect(executeTrade(s, o)).toEqual(executeTrade(s, o));
	});
});
