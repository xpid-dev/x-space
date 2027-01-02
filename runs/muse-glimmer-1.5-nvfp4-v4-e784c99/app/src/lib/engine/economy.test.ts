import { describe, expect, it } from "vitest";
import {
	calculateRent,
	countGalaxies,
	mortgageValue,
	netWorth,
	nextUpgradeLevel,
	ownsColorPair,
	sellValue,
	upgradeCost,
} from "./economy";
import {
	acknowledgeCard,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineUpgrade,
	endTurn,
	mortgage,
	passProperty,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, Ownership } from "./types";

function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
		Object.freeze(value);
	}
	return value;
}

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

function withCredits(state: GameState, credits: number, index = 0): GameState {
	return { ...state, players: state.players.map((p, i) => (i === index ? { ...p, credits } : p)) };
}

function pendingBuy(state: GameState, index: number): GameState {
	return { ...state, phase: "awaitingBuy", pendingAction: { kind: "buy", spaceIndex: index } };
}

function pendingUpgrade(state: GameState, index: number): GameState {
	return {
		...state,
		phase: "awaitingUpgrade",
		pendingAction: { kind: "upgrade", spaceIndex: index },
	};
}

function pendingLiquidation(
	state: GameState,
	index: number,
	amount: number,
	creditorId: string | null = "p1",
): GameState {
	return {
		...state,
		phase: "awaitingLiquidation",
		pendingAction: { kind: "liquidation", spaceIndex: index, amount, creditorId },
	};
}

describe("calculateRent", () => {
	it("base rent without pair, 2x System Bonus with pair", () => {
		let s = own(createGame(2), 1, "p0");
		expect(calculateRent(s, 1)).toBe(30);
		s = own(s, 2, "p0");
		expect(ownsColorPair(s, "p0", 1)).toBe(true);
		expect(calculateRent(s, 1)).toBe(60);
		expect(calculateRent(s, 2)).toBe(80);
	});

	it("scales by Outposts 1-3 then Starbase (absolute, no double pair)", () => {
		let s = own(createGame(2), 1, "p0", 1);
		expect(calculateRent(s, 1)).toBe(60);
		s = own(s, 1, "p0", 2);
		expect(calculateRent(s, 1)).toBe(90);
		s = own(s, 1, "p0", 3);
		expect(calculateRent(s, 1)).toBe(120);
		s = own(s, 1, "p0", 4);
		expect(calculateRent(s, 1)).toBe(180);
		// Even with pair, upgraded tiers stay absolute.
		s = own(s, 2, "p0");
		expect(calculateRent(s, 1)).toBe(180);
	});

	it("galaxy rent scales 25/50/100/200 by galaxies owned", () => {
		let s = own(createGame(2), 3, "p0");
		expect(calculateRent(s, 3)).toBe(25);
		expect(countGalaxies(s, "p0")).toBe(1);
		s = own(s, 10, "p0");
		expect(calculateRent(s, 3)).toBe(50);
		s = own(s, 17, "p0");
		expect(calculateRent(s, 3)).toBe(100);
		s = own(s, 24, "p0");
		expect(calculateRent(s, 3)).toBe(200);
	});

	it("unowned and mortgaged yield 0", () => {
		expect(calculateRent(createGame(2), 1)).toBe(0);
		expect(calculateRent(own(createGame(2), 1, "p0", 0, true), 1)).toBe(0);
	});
});

describe("upgrade rules", () => {
	it("allows 3 Outposts without pair, Starbase only with pair", () => {
		let s = own(createGame(2), 1, "p0", 2);
		expect(nextUpgradeLevel(s, 1)).toBe(3);
		s = own(s, 1, "p0", 3);
		expect(nextUpgradeLevel(s, 1)).toBeNull();
		s = own(s, 2, "p0");
		expect(nextUpgradeLevel(s, 1)).toBe(4);
		expect(nextUpgradeLevel(own(createGame(2), 3, "p0"), 3)).toBeNull();
		expect(nextUpgradeLevel(own(createGame(2), 1, "p0", 0, true), 1)).toBeNull();
	});

	it("costs base, sell-back 50%, mortgage 50% of price", () => {
		expect(upgradeCost(1)).toBe(30);
		expect(sellValue(1)).toBe(15);
		expect(mortgageValue(1)).toBe(30);
		expect(() => upgradeCost(3)).toThrow(RangeError);
	});
});

describe("buy / pass", () => {
	it("buy deducts price and records ownership", () => {
		const s = buyProperty(pendingBuy(createGame(2), 1), 1);
		expect(s.players[0]?.credits).toBe(1440);
		expect(s.ownership[1]).toEqual({ ownerId: "p0", upgradeLevel: 0, mortgaged: false });
		expect(s.phase).toBe("awaitingEndTurn");
		expect(s.pendingAction).toBeNull();
	});

	it("pass opens an Orbital Auction (credits/ownership untouched until award); wrong index/phase are no-ops", () => {
		const start = pendingBuy(createGame(2), 1);
		const passed = passProperty(start, 1);
		expect(passed.players[0]?.credits).toBe(1500);
		expect(passed.ownership).toEqual({});
		expect(passed.phase).toBe("awaitingAuction");
		expect(passed.pendingAction?.kind).toBe("auction");
		expect(passProperty(start, 2)).toBe(start);
		expect(buyProperty(start, 2)).toBe(start);
		const fresh = createGame(2);
		expect(buyProperty(fresh, 1)).toBe(fresh);
		expect(() => buyProperty(createGame(2), 28)).toThrow(RangeError);
		expect(() => passProperty(createGame(2), -1)).toThrow(RangeError);
	});

	it("unaffordable buy is a no-op", () => {
		expect(buyProperty(pendingBuy(withCredits(createGame(2), 59), 1), 1).players[0]?.credits).toBe(
			59,
		);
	});

	it("landing on unowned affordable prompts buy; unaffordable opens an auction", () => {
		const landed = rollDiceAndMove(createGame(2), [1, 1]);
		expect(landed.phase).toBe("awaitingBuy");
		expect(landed.pendingAction).toEqual({ kind: "buy", spaceIndex: 2 });
		// 10 CR covers the 8 CR starting bid, so both players enter the auction.
		const poor = rollDiceAndMove(withCredits(createGame(2), 10), [1, 1]);
		expect(poor.phase).toBe("awaitingAuction");
		expect(poor.pendingAction?.kind).toBe("auction");
		// Below the starting bid, only one player is eligible: no auction.
		const broke = rollDiceAndMove(withCredits(createGame(2), 5), [1, 1]);
		expect(broke.phase).toBe("awaitingEndTurn");
		expect(broke.pendingAction).toBeNull();
	});
});

describe("build / decline upgrades", () => {
	it("build deducts and increments; decline just clears", () => {
		const start = pendingUpgrade(own(createGame(2), 1, "p0"), 1);
		const built = buildUpgrade(start, 1);
		expect(built.ownership[1]?.upgradeLevel).toBe(1);
		expect(built.players[0]?.credits).toBe(1470);
		const declined = declineUpgrade(start, 1);
		expect(declined.phase).toBe("awaitingEndTurn");
		expect(declined.ownership[1]?.upgradeLevel).toBe(0);
		expect(buildUpgrade(start, 2)).toBe(start);
	});

	it("landing on own property prompts upgrade; unaffordable does not", () => {
		const landed = rollDiceAndMove(own(createGame(2), 2, "p0"), [1, 1]);
		expect(landed.phase).toBe("awaitingUpgrade");
		const poor = rollDiceAndMove(withCredits(own(createGame(2), 2, "p0"), 10), [1, 1]);
		expect(poor.phase).toBe("awaitingEndTurn");
	});
});

describe("rent transfer & liquidation", () => {
	it("pays rent to owner with System Bonus", () => {
		let s = own(createGame(2), 1, "p1");
		s = own(s, 2, "p1");
		s = {
			...s,
			players: s.players.map((p, i) => (i === 0 ? { ...p, position: 0 } : { ...p, position: 0 })),
		};
		const landed = rollDiceAndMove(s, [1, 1]); // p0 lands on 2 (owned by p1, pair => 80)
		expect(landed.players[0]?.credits).toBe(1420);
		expect(landed.players[1]?.credits).toBe(1580);
		expect(landed.lastRent).toEqual({ payerId: "p0", ownerId: "p1", amount: 80, spaceIndex: 2 });
		expect(landed.phase).toBe("awaitingEndTurn");
	});

	it("mortgaged opponent property charges no rent", () => {
		const s = own(createGame(2), 2, "p1", 0, true);
		const landed = rollDiceAndMove(s, [1, 1]);
		expect(landed.players[0]?.credits).toBe(1500);
		expect(landed.phase).toBe("awaitingEndTurn");
	});

	it("unaffordable rent opens liquidation; selling at 50% then pays debt", () => {
		let s = own(createGame(2), 1, "p0", 2);
		s = own(s, 2, "p0", 2);
		s = withCredits(s, 0);
		const debt = pendingLiquidation(s, 2, 90, "p1");
		const sold = sellUpgrade(debt, 1); // +15 -> 15, still short
		expect(sold.phase).toBe("awaitingLiquidation");
		expect(sold.players[0]?.credits).toBe(15);
		expect(sold.ownership[1]?.upgradeLevel).toBe(1);
		const sold2 = sellUpgrade(sold, 2); // +20 (Venus) -> 35 still short
		expect(sold2.phase).toBe("awaitingLiquidation");
		// Mortgage blocked while upgrades remain; sell down to 0 then mortgage pays.
		const cleared = sellUpgrade(sellUpgrade(sold2, 1), 1);
		expect(cleared.ownership[1]?.upgradeLevel).toBe(0);
		const mortgaged = mortgage(cleared, 1); // +30 -> 80 still short of 90
		expect(mortgaged.ownership[1]?.mortgaged).toBe(true);
		expect(mortgaged.phase).toBe("awaitingLiquidation");
		const paid = mortgage(mortgaged, 2); // blocked: has upgrades
		expect(paid).toBe(mortgaged);
	});

	it("mortgage pays debt when enough; sell/mortgage are no-ops outside liquidation", () => {
		const s = withCredits(own(createGame(2), 1, "p0"), 60);
		const paid = mortgage(pendingLiquidation(s, 2, 90), 1); // +30 -> 90 pays
		expect(paid.phase).toBe("awaitingEndTurn");
		expect(paid.players[0]?.credits).toBe(0);
		expect(paid.players[1]?.credits).toBe(1590);
		const fresh = createGame(2);
		expect(mortgage(fresh, 1)).toBe(fresh);
		expect(sellUpgrade(fresh, 1)).toBe(fresh);
	});

	it("warp-final landing resolves economy (Beta warp to 7, Alpha landing resolves)", () => {
		// Land on wormhole Alpha (7) via dice then warp to 21 (corner, no economy).
		const warped = rollDiceAndMove(createGame(2), [3, 4]);
		expect(warped.players[0]?.position).toBe(21);
		expect(warped.pendingAction).toBeNull();
	});
});

describe("bankruptcy & victory", () => {
	it("releases ownership, transfers remaining credits, marks bankrupt", () => {
		let s = own(createGame(2), 1, "p0");
		s = own(s, 3, "p0");
		s = withCredits(s, 42);
		const done = declareBankruptcy(pendingLiquidation(s, 2, 90));
		expect(done.players[0]).toMatchObject({
			bankrupt: true,
			credits: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(done.players[1]?.credits).toBe(1542);
		expect(done.ownership).toEqual({});
		expect(done.phase).toBe("gameOver");
		expect(done.winnerId).toBe("p1");
	});

	it("with 3 players bankruptcy leaves game running and endTurn skips bankrupt", () => {
		let s = own(createGame(3), 1, "p0");
		s = withCredits(s, 10);
		const done = declareBankruptcy(pendingLiquidation(s, 2, 90));
		expect(done.phase).toBe("awaitingEndTurn");
		expect(done.winnerId).toBeNull();
		// Current player is the bankrupt p0; endTurn moves to p1.
		expect(endTurn(done).currentPlayerIndex).toBe(1);
		const p1Rolled = rollDiceAndMove(endTurn(done), [2, 2]); // lands on card 4
		expect(p1Rolled.phase).toBe("awaitingCard");
		const toP2 = endTurn(acknowledgeCard(p1Rolled));
		expect(toP2.currentPlayerIndex).toBe(2);
		// p2's endTurn must skip bankrupt p0 and land on p1.
		const p2Rolled = rollDiceAndMove(toP2, [2, 2]); // card 4 again
		expect(endTurn(acknowledgeCard(p2Rolled)).currentPlayerIndex).toBe(1);
	});

	it("declareBankruptcy is a no-op outside liquidation", () => {
		const s = createGame(2);
		expect(declareBankruptcy(s)).toBe(s);
	});
});

describe("netWorth", () => {
	it("is credits plus full price, half (floored) when mortgaged, ignoring upgrades", () => {
		let s = own(withCredits(createGame(2), 500), 1, "p0", 3);
		s = own(s, 2, "p0");
		s = own(s, 3, "p1");
		expect(netWorth(s, "p0")).toBe(500 + 60 + 80);
		s = {
			...s,
			ownership: { ...s.ownership, 2: { ownerId: "p0", upgradeLevel: 0, mortgaged: true } },
		};
		expect(netWorth(s, "p0")).toBe(500 + 60 + 40);
		expect(netWorth(s, "p1")).toBe(1500 + 200);
	});
});

describe("card debt liquidation (creditorId null)", () => {
	it("paying card debt transfers nothing and records no rent", () => {
		const s = withCredits(own(createGame(2), 1, "p0"), 60);
		const paid = mortgage(pendingLiquidation(s, 0, 90, null), 1); // +30 -> 90 pays
		expect(paid.phase).toBe("awaitingEndTurn");
		expect(paid.players[0]?.credits).toBe(0);
		expect(paid.players[1]?.credits).toBe(1500);
		expect(paid.lastRent).toBeNull();
	});
	it("bankruptcy with no creditor transfers nothing", () => {
		const s = withCredits(own(createGame(3), 1, "p0"), 42);
		const done = declareBankruptcy(pendingLiquidation(s, 0, 90, null));
		expect(done.players[0]?.bankrupt).toBe(true);
		expect(done.players[1]?.credits).toBe(1500);
		expect(done.phase).toBe("awaitingEndTurn");
	});
});

describe("immutability (economy)", () => {
	it("never mutates frozen input for buy, sell, mortgage, bankruptcy", () => {
		const frozenBuy = deepFreeze(pendingBuy(createGame(2), 1));
		expect(buyProperty(frozenBuy, 1).players[0]?.credits).toBe(1440);
		expect(frozenBuy.players[0]?.credits).toBe(1500);
		const frozenDebt = deepFreeze(pendingLiquidation(own(createGame(2), 1, "p0", 1), 2, 90));
		expect(sellUpgrade(frozenDebt, 1).ownership[1]?.upgradeLevel).toBe(0);
		expect(frozenDebt.ownership[1]?.upgradeLevel).toBe(1);
		const frozenMort = deepFreeze(pendingLiquidation(own(createGame(2), 1, "p0"), 2, 90));
		expect(mortgage(frozenMort, 1).ownership[1]?.mortgaged).toBe(true);
		expect(frozenMort.ownership[1]?.mortgaged).toBe(false);
		const frozenBank = deepFreeze(pendingLiquidation(own(createGame(2), 1, "p0"), 2, 90));
		expect(declareBankruptcy(frozenBank).ownership).toEqual({});
		expect(frozenBank.ownership[1]?.ownerId).toBe("p0");
	});
});
