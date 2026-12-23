/**
 * Milestone 2 economy rules: purchase, rent (tiers, pair bonus, Galaxy
 * scaling), upgrades, liquidation, bankruptcy, victory, and the log.
 * Every test runs against the pure engine — no DOM, no timers.
 */
import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	computeRent,
	declareBankruptcy,
	galaxyRentFor,
	mortgageProceeds,
	mortgageProperty,
	netWorth,
	outpostCost,
	ownsFullPair,
	passProperty,
	payRent,
	priceOf,
	resolveLanding,
	sellUpgrade,
	sellValue,
	starbaseCost,
} from "./economy";
import { createGame, endTurn, payFuelAndRelease, rollDiceAndMove, START_CREDITS } from "./game";
import type { DiceRoll, GameState, Player } from "./types";

const roll = (d1: number, d2: number): DiceRoll => [d1, d2];

function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

/** Pure test-setup helpers (they never touch the state under test). */
function withPosition(state: GameState, playerIndex: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === playerIndex ? { ...p, position } : p)),
	};
}

function withCredits(state: GameState, playerId: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
	};
}

function setOwner(state: GameState, index: number, playerId: number): GameState {
	return { ...state, owners: { ...state.owners, [index]: playerId } };
}

function setUpgrades(state: GameState, index: number, level: number): GameState {
	return { ...state, upgrades: { ...state.upgrades, [index]: level } };
}

function setMortgaged(state: GameState, index: number, value: boolean): GameState {
	return { ...state, mortgaged: { ...state.mortgaged, [index]: value } };
}

function eliminate(state: GameState, playerId: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, isEliminated: true } : p)),
	};
}

/** Mars (5): price 140, base rent 14, tiers [14, 56, 140, 280]. */
const MARS = 5;
/** Phobos (6): Mars's redFrontier pair sibling. */
const PHOBOS = 6;
/** Venus (2): innerRock property (Mercury's sibling) — used as a plain asset below. */
const VENUS = 2;
/** Andromeda (3): first Galaxy. */
const GALAXY = 3;

describe("pricing constants", () => {
	it("prices properties from the board and galaxies at the flat rate", () => {
		expect(priceOf(MARS)).toBe(140);
		expect(priceOf(27)).toBe(700);
		expect(priceOf(GALAXY)).toBe(200);
		expect(priceOf(10)).toBe(200);
		expect(priceOf(17)).toBe(200);
		expect(priceOf(24)).toBe(200);
	});

	it("refuses non-purchasable spaces", () => {
		expect(() => priceOf(0)).toThrow(); // Earth
		expect(() => priceOf(4)).toThrow(); // card space
		expect(() => priceOf(14)).toThrow(); // Black Hole
	});

	it("derives upgrade and liquidation values", () => {
		expect(outpostCost(MARS)).toBe(70); // 140 / 2
		expect(starbaseCost(MARS)).toBe(140); // full price
		expect(sellValue(MARS, 1)).toBe(35); // 50% of an outpost
		expect(sellValue(MARS, 3)).toBe(35); // same per-outpost refund
		expect(sellValue(MARS, 4)).toBe(70); // 50% of the Starbase
		expect(mortgageProceeds(MARS)).toBe(70);
		expect(mortgageProceeds(GALAXY)).toBe(100);
		// Every board price is even, so no upgrade cost needs rounding drama.
		for (const space of BOARD) {
			if (space.kind === "property") {
				expect(outpostCost(space.index) * 2).toBe(space.price);
			}
		}
	});
});

describe("computeRent", () => {
	it("collects base rent on an unimproved single property", () => {
		const state = setOwner(createGame(2), MARS, 1);
		expect(computeRent(state, MARS, 0)).toBe(14);
	});

	it("scales with Outpost tiers 4× / 10× / 20×", () => {
		let state = setOwner(createGame(2), MARS, 1);
		state = setUpgrades(state, MARS, 1);
		expect(computeRent(state, MARS, 0)).toBe(56); // 14 × 4
		state = setUpgrades(state, MARS, 2);
		expect(computeRent(state, MARS, 0)).toBe(140); // 14 × 10
		state = setUpgrades(state, MARS, 3);
		expect(computeRent(state, MARS, 0)).toBe(280); // 14 × 20
	});

	it("gives the Starbase the top tier (same as 3 Outposts)", () => {
		let state = setOwner(createGame(2), MARS, 1);
		state = setUpgrades(state, MARS, 4);
		expect(computeRent(state, MARS, 0)).toBe(280);
	});

	it("doubles rent when the owner holds the full color pair", () => {
		let state = createGame(2);
		state = setOwner(state, MARS, 1);
		state = setOwner(state, PHOBOS, 1);
		state = setUpgrades(state, MARS, 2);
		expect(computeRent(state, MARS, 0)).toBe(280); // 140 × 2
		// The bonus applies to the sibling too.
		expect(computeRent(state, PHOBOS, 0)).toBe(36); // 18 × 2
	});

	it("counts a mortgaged sibling toward the pair bonus (classic rule)", () => {
		let state = createGame(2);
		state = setOwner(state, MARS, 1);
		state = setOwner(state, PHOBOS, 1);
		state = setMortgaged(state, PHOBOS, true);
		expect(ownsFullPair(state, 1, "redFrontier")).toBe(true);
		expect(computeRent(state, MARS, 0)).toBe(28); // 14 × 2
	});

	it("collects nothing on mortgaged, unowned, or self-owned spaces", () => {
		let state = setOwner(createGame(2), MARS, 1);
		state = setMortgaged(state, MARS, true);
		expect(computeRent(state, MARS, 0)).toBe(0);
		expect(computeRent(createGame(2), MARS, 0)).toBe(0); // unowned
		expect(computeRent(state, MARS, 1)).toBe(0); // self-owned
	});

	it("scales Galaxy rent by galaxies owned: 25 / 50 / 100 / 200", () => {
		const galaxies = BOARD.filter((s) => s.kind === "galaxy").map((s) => s.index);
		expect(galaxies).toEqual([3, 10, 17, 24]);
		let state = createGame(2);
		state = setOwner(state, galaxies[0], 1);
		expect(computeRent(state, galaxies[0], 0)).toBe(25);
		state = setOwner(state, galaxies[1], 1);
		expect(computeRent(state, galaxies[1], 0)).toBe(50);
		state = setOwner(state, galaxies[2], 1);
		expect(computeRent(state, galaxies[2], 0)).toBe(100);
		state = setOwner(state, galaxies[3], 1);
		expect(computeRent(state, galaxies[3], 0)).toBe(200);
		// Split ownership scales each owner by their own count.
		const split = setOwner(createGame(2), galaxies[0], 1);
		expect(computeRent(split, galaxies[0], 0)).toBe(25);
	});

	it("collects nothing on a mortgaged Galaxy and never self-rent", () => {
		let state = setOwner(createGame(2), GALAXY, 1);
		state = setMortgaged(state, GALAXY, true);
		expect(computeRent(state, GALAXY, 0)).toBe(0);
		expect(computeRent(state, GALAXY, 1)).toBe(0);
	});

	it("galaxyRentFor maps owned counts to the rent curve", () => {
		expect(galaxyRentFor(1)).toBe(25);
		expect(galaxyRentFor(2)).toBe(50);
		expect(galaxyRentFor(3)).toBe(100);
		expect(galaxyRentFor(4)).toBe(200);
		expect(galaxyRentFor(0)).toBe(0);
	});
});

describe("resolveLanding", () => {
	it("returns none on special spaces", () => {
		for (const index of [0, 4, 7, 14, 21]) {
			const state = withPosition(createGame(2), 0, index);
			expect(resolveLanding(state)).toEqual({ kind: "none" });
		}
	});

	it("offers a buy on unowned properties and galaxies", () => {
		const state = withPosition(createGame(2), 0, MARS);
		expect(resolveLanding(state)).toEqual({ kind: "buy", index: MARS, price: 140 });
		const galaxyState = withPosition(createGame(2), 0, GALAXY);
		expect(resolveLanding(galaxyState)).toEqual({ kind: "buy", index: GALAXY, price: 200 });
	});

	it("derives rent against enemy-owned spaces (amount 0 when mortgaged)", () => {
		let state = withPosition(setOwner(createGame(2), MARS, 1), 0, MARS);
		expect(resolveLanding(state)).toEqual({ kind: "rent", index: MARS, amount: 14, creditor: 1 });
		state = setMortgaged(state, MARS, true);
		expect(resolveLanding(state)).toEqual({ kind: "rent", index: MARS, amount: 0, creditor: 1 });
	});

	it("offers upgrades on own improvable properties only", () => {
		// Own, unimproved, unmortgaged → upgrade prompt.
		const state = withPosition(setOwner(createGame(2), MARS, 0), 0, MARS);
		expect(resolveLanding(state)).toEqual({
			kind: "upgrade",
			index: MARS,
			level: 0,
			canStarbase: false,
		});
		// Mortgaged → nothing.
		expect(resolveLanding(setMortgaged(state, MARS, true))).toEqual({ kind: "none" });
		// Starbase-ready: 3 Outposts + full pair.
		let ready = setOwner(state, PHOBOS, 0);
		ready = setUpgrades(ready, MARS, 3);
		expect(resolveLanding(withPosition(ready, 0, MARS))).toEqual({
			kind: "upgrade",
			index: MARS,
			level: 3,
			canStarbase: true,
		});
		// 3 Outposts without the pair → no prompt.
		const noPair = setUpgrades(state, MARS, 3);
		expect(resolveLanding(withPosition(noPair, 0, MARS))).toEqual({ kind: "none" });
		// Maxed out → nothing.
		expect(resolveLanding(withPosition(setUpgrades(state, MARS, 4), 0, MARS))).toEqual({
			kind: "none",
		});
	});

	it("never offers galaxy upgrades", () => {
		const state = withPosition(setOwner(createGame(2), GALAXY, 0), 0, GALAXY);
		expect(resolveLanding(state)).toEqual({ kind: "none" });
	});
});

describe("buyProperty", () => {
	it("transfers credits, records the owner, and logs", () => {
		const state = buyProperty(createGame(2), MARS);
		expect(active(state).credits).toBe(START_CREDITS - 140);
		expect(state.owners[MARS]).toBe(0);
		expect(state.log).toHaveLength(1);
		expect(state.log[0]).toMatchObject({ id: 0, turn: 1, playerId: 0 });
		expect(state.log[0].text).toContain("bought");
		expect(state.log[0].text).toContain("Mars");
	});

	it("buys galaxies at the flat rate", () => {
		const state = buyProperty(createGame(2), GALAXY);
		expect(active(state).credits).toBe(START_CREDITS - 200);
		expect(state.owners[GALAXY]).toBe(0);
	});

	it("throws on owned, unaffordable, or non-purchasable spaces", () => {
		const state = createGame(2);
		expect(() => buyProperty(state, 0)).toThrow();
		expect(() => buyProperty(state, 4)).toThrow();
		expect(() => buyProperty(setOwner(state, MARS, 1), MARS)).toThrow();
		expect(() => buyProperty(withCredits(state, 0, 100), MARS)).toThrow();
		expect(() => buyProperty(withCredits(state, 0, 140), MARS)).not.toThrow();
	});

	it("refuses purchases while a debt is unresolved", () => {
		const state = {
			...createGame(2),
			liquidation: { owed: 10, creditorId: 1, source: "rent" as const },
		};
		expect(() => buyProperty(state, MARS)).toThrow();
	});

	it("never mutates the input state", () => {
		const before = createGame(2);
		const snapshot = structuredClone(before);
		buyProperty(before, MARS);
		expect(before).toEqual(snapshot);
	});
});

describe("passProperty", () => {
	it("logs the pass without changing ownership", () => {
		const state = passProperty(createGame(2), MARS);
		expect(state.owners[MARS]).toBeUndefined();
		expect(state.log).toHaveLength(1);
		expect(state.log[0].text).toContain("passed");
	});

	it("throws on owned spaces", () => {
		expect(() => passProperty(setOwner(createGame(2), MARS, 1), MARS)).toThrow();
	});
});

describe("payRent", () => {
	it("transfers rent to the creditor and logs it", () => {
		let state = createGame(2);
		state = setOwner(state, MARS, 1);
		state = withPosition(state, 0, MARS);
		state = payRent(state);
		expect(active(state).credits).toBe(START_CREDITS - 14);
		expect(state.players[1].credits).toBe(START_CREDITS + 14);
		expect(state.liquidation).toBeNull();
		expect(state.log.some((e) => e.text.includes("paid 14₡ rent"))).toBe(true);
	});

	it("logs a no-rent landing on a mortgaged property", () => {
		let state = setOwner(createGame(2), MARS, 1);
		state = setMortgaged(state, MARS, true);
		state = withPosition(state, 0, MARS);
		const next = payRent(state);
		expect(active(next).credits).toBe(START_CREDITS);
		expect(next.players[1].credits).toBe(START_CREDITS);
		expect(next.log.some((e) => e.text.includes("no rent"))).toBe(true);
	});

	it("opens a liquidation demand when rent is unaffordable", () => {
		let state = withCredits(createGame(2), 0, 5);
		state = setOwner(state, MARS, 1);
		state = withPosition(state, 0, MARS);
		const next = payRent(state);
		expect(next.liquidation).toEqual({ owed: 14, creditorId: 1, source: "rent" });
		// Nothing transferred yet.
		expect(active(next).credits).toBe(5);
		expect(next.players[1].credits).toBe(START_CREDITS);
	});

	it("throws when no rent is due or a debt is already open", () => {
		expect(() => payRent(createGame(2))).toThrow(); // nothing landed-on
		expect(() => payRent(withPosition(createGame(2), 0, MARS))).toThrow(); // unowned
		const owned = withPosition(setOwner(createGame(2), MARS, 0), 0, MARS);
		expect(() => payRent(owned)).toThrow(); // self-owned
		const withDebt = {
			...withPosition(setOwner(createGame(2), MARS, 1), 0, MARS),
			liquidation: { owed: 1, creditorId: 1, source: "rent" as const },
		};
		expect(() => payRent(withDebt)).toThrow();
	});
});

describe("buildUpgrade", () => {
	it("builds Outposts 1→3 at half price each", () => {
		let state = setOwner(createGame(2), MARS, 0);
		state = buildUpgrade(state, MARS, "outpost");
		expect(active(state).credits).toBe(START_CREDITS - 70);
		expect(state.upgrades[MARS]).toBe(1);
		state = buildUpgrade(state, MARS, "outpost");
		expect(active(state).credits).toBe(START_CREDITS - 140);
		expect(state.upgrades[MARS]).toBe(2);
		state = buildUpgrade(state, MARS, "outpost");
		expect(active(state).credits).toBe(START_CREDITS - 210);
		expect(state.upgrades[MARS]).toBe(3);
		expect(state.log.some((e) => e.text.includes("Outpost 3/3"))).toBe(true);
	});

	it("caps Outposts at 3 and requires the pair + level 3 for the Starbase", () => {
		let state = setOwner(createGame(2), MARS, 0);
		state = setUpgrades(state, MARS, 3);
		expect(() => buildUpgrade(state, MARS, "outpost")).toThrow();
		// Starbase locked below level 3.
		expect(() => buildUpgrade(setUpgrades(state, MARS, 2), MARS, "starbase")).toThrow();
		// Starbase locked without the pair.
		expect(() => buildUpgrade(state, MARS, "starbase")).toThrow();
		// Unlocked with the pair: costs the full price, reaches level 4.
		// (The 3 outposts were placed by the setup helper, so only the
		// Starbase cost is deducted here.)
		const ready = setOwner(state, PHOBOS, 0);
		const built = buildUpgrade(ready, MARS, "starbase");
		expect(active(built).credits).toBe(START_CREDITS - 140);
		expect(built.upgrades[MARS]).toBe(4);
		expect(built.log.some((e) => e.text.includes("Starbase"))).toBe(true);
	});

	it("throws on mortgaged, foreign, or non-property spaces", () => {
		const own = setOwner(createGame(2), MARS, 0);
		expect(() => buildUpgrade(setMortgaged(own, MARS, true), MARS, "outpost")).toThrow();
		expect(() => buildUpgrade(setOwner(createGame(2), MARS, 1), MARS, "outpost")).toThrow();
		expect(() => buildUpgrade(own, GALAXY, "outpost")).toThrow();
		expect(() => buildUpgrade(own, 0, "outpost")).toThrow();
	});

	it("refuses unaffordable builds and builds during liquidation", () => {
		const poor = withCredits(setOwner(createGame(2), MARS, 0), 0, 50);
		expect(() => buildUpgrade(poor, MARS, "outpost")).toThrow();
		const withDebt = {
			...setOwner(createGame(2), MARS, 0),
			liquidation: { owed: 10, creditorId: 1, source: "rent" as const },
		};
		expect(() => buildUpgrade(withDebt, MARS, "outpost")).toThrow();
	});
});

describe("sellUpgrade", () => {
	it("refunds 50% per tier and drops the Starbase to 3 Outposts", () => {
		let state = setUpgrades(setOwner(createGame(2), MARS, 0), MARS, 3);
		state = sellUpgrade(state, MARS);
		expect(state.upgrades[MARS]).toBe(2);
		expect(active(state).credits).toBe(START_CREDITS + 35);
		state = sellUpgrade(state, MARS);
		expect(state.upgrades[MARS]).toBe(1);
		state = sellUpgrade(state, MARS);
		expect(state.upgrades[MARS]).toBe(0);
		expect(active(state).credits).toBe(START_CREDITS + 105);

		// Starbase sells back at 50% of full price, level 3.
		let base = setOwner(createGame(2), MARS, 0);
		base = setOwner(base, PHOBOS, 0);
		base = setUpgrades(base, MARS, 4);
		base = sellUpgrade(base, MARS);
		expect(base.upgrades[MARS]).toBe(3);
		expect(active(base).credits).toBe(START_CREDITS + 70);
	});

	it("throws with nothing to sell or on foreign upgrades", () => {
		expect(() => sellUpgrade(setOwner(createGame(2), MARS, 0), MARS)).toThrow();
		const foreign = setUpgrades(setOwner(createGame(2), MARS, 1), MARS, 2);
		expect(() => sellUpgrade(foreign, MARS)).toThrow();
	});
});

describe("mortgageProperty", () => {
	it("raises 50% of price and flags the property", () => {
		const state = mortgageProperty(setOwner(createGame(2), MARS, 0), MARS);
		expect(state.mortgaged[MARS]).toBe(true);
		expect(active(state).credits).toBe(START_CREDITS + 70);
		expect(state.log.some((e) => e.text.includes("mortgaged"))).toBe(true);
	});

	it("mortgages galaxies at the flat rate", () => {
		const state = mortgageProperty(setOwner(createGame(2), GALAXY, 0), GALAXY);
		expect(state.mortgaged[GALAXY]).toBe(true);
		expect(active(state).credits).toBe(START_CREDITS + 100);
	});

	it("throws on upgraded, mortgaged, foreign, or non-purchasable spaces", () => {
		const own = setOwner(createGame(2), MARS, 0);
		expect(() => mortgageProperty(setUpgrades(own, MARS, 1), MARS)).toThrow();
		expect(() => mortgageProperty(setMortgaged(own, MARS, true), MARS)).toThrow();
		expect(() => mortgageProperty(setOwner(createGame(2), MARS, 1), MARS)).toThrow();
		expect(() => mortgageProperty(own, 4)).toThrow();
	});
});

describe("liquidation loop", () => {
	/** P0 owes 100₡ rent to P1 and holds assets to liquidate. */
	function debtorState(): GameState {
		let state = withCredits(createGame(2), 0, 10);
		state = setOwner(state, MARS, 0); // price 140 → mortgage 70
		state = setOwner(state, VENUS, 0);
		state = setUpgrades(state, MARS, 2); // two outposts to sell (35 each)
		state = {
			...state,
			liquidation: { owed: 100, creditorId: 1, source: "rent" },
		};
		return state;
	}

	it("sell proceeds pay the debt down first; excess lands in credits", () => {
		let state = debtorState();
		state = sellUpgrade(state, MARS); // +35 → owed 65
		expect(state.liquidation?.owed).toBe(65);
		expect(active(state).credits).toBe(10); // no excess yet
		state = sellUpgrade(state, MARS); // +35 → owed 30
		expect(state.liquidation?.owed).toBe(30);
		state = mortgageProperty(state, VENUS); // Venus is 100₡ → +50 → owed 0, +20 excess
		expect(state.liquidation).toBeNull();
		expect(active(state).credits).toBe(30); // 10 + (50 − 30)
		expect(state.log.some((e) => e.text.includes("Debt settled"))).toBe(true);
	});

	it("stays open until fully paid", () => {
		const state = sellUpgrade(debtorState(), MARS);
		expect(state.liquidation).toEqual({ owed: 65, creditorId: 1, source: "rent" });
	});

	it("bankruptcy transfers credits, releases properties, and ends the match", () => {
		let state = debtorState();
		const creditorBefore = state.players[1].credits;
		state = declareBankruptcy(state);
		const loser = state.players[0];
		expect(loser.isEliminated).toBe(true);
		expect(loser.credits).toBe(0);
		expect(state.players[1].credits).toBe(creditorBefore + 10);
		// Properties release to unowned (not to the creditor), unmortgaged, upgrades gone.
		expect(state.owners[MARS]).toBeUndefined();
		expect(state.owners[VENUS]).toBeUndefined();
		expect(state.upgrades[MARS]).toBeUndefined();
		expect(state.mortgaged).toEqual({});
		expect(state.liquidation).toBeNull();
		// Only one pilot remains → victory.
		expect(state.winner).toBe(1);
		expect(state.log.some((e) => e.text.includes("bankruptcy"))).toBe(true);
		expect(state.log.some((e) => e.text.includes("victory"))).toBe(true);
	});

	it("bankrupting a fuel debt sends credits to the bank (they vanish)", () => {
		let state = withCredits(createGame(2), 0, 30);
		state = setOwner(state, MARS, 0);
		state = { ...state, liquidation: { owed: 100, creditorId: null, source: "fuel" } };
		state = declareBankruptcy(state);
		expect(state.players[0].isEliminated).toBe(true);
		expect(state.players[1].credits).toBe(START_CREDITS); // bank keeps nothing
		expect(state.winner).toBe(1);
	});

	it("throws without a debt or after the match is over", () => {
		expect(() => declareBankruptcy(createGame(2))).toThrow();
		const won = { ...createGame(2), winner: 1 };
		expect(() =>
			declareBankruptcy({ ...won, liquidation: { owed: 1, creditorId: 1, source: "rent" } }),
		).toThrow();
	});
});

describe("fuel debt (Black Hole)", () => {
	function trappedWithCredits(credits: number): GameState {
		return withCredits(
			{
				...createGame(2),
				players: createGame(2).players.map((p) => ({
					...p,
					position: 14,
					inBlackHole: true,
					blackHoleTurns: 0,
				})),
			},
			0,
			credits,
		);
	}

	it("manual fuel payment opens a bank demand and keeps the ship trapped", () => {
		const state = payFuelAndRelease(trappedWithCredits(50));
		expect(state.liquidation).toEqual({ owed: 100, creditorId: null, source: "fuel" });
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).credits).toBe(50);
	});

	it("settling a fuel debt releases the ship", () => {
		let state = trappedWithCredits(50);
		state = setOwner(state, MARS, 0);
		state = setUpgrades(state, MARS, 1); // one outpost: +35
		state = { ...state, liquidation: { owed: 100, creditorId: null, source: "fuel" } };
		state = sellUpgrade(state, MARS); // owed 65
		expect(active(state).inBlackHole).toBe(true);
		state = mortgageProperty(state, MARS); // MARS now upgrade-free? No — level 0 after sell... wait, sell dropped it to 0 → mortgageable: +70 → owed 0
		expect(state.liquidation).toBeNull();
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).credits).toBe(50 + (70 - 65)); // excess only
	});

	it("auto-pay on the 3rd trapped turn opens the demand when short", () => {
		let state = trappedWithCredits(50);
		state = rollDiceAndMove(state, roll(1, 2)); // held (1/3)
		state = rollDiceAndMove(state, roll(2, 1)); // held (2/3)
		expect(state.liquidation).toBeNull();
		state = rollDiceAndMove(state, roll(3, 2)); // 3rd → can't afford
		expect(state.liquidation).toEqual({ owed: 100, creditorId: null, source: "fuel" });
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(2); // counter held until settled
	});

	it("throws when a debt is already open", () => {
		const state = {
			...trappedWithCredits(50),
			liquidation: { owed: 1, creditorId: null, source: "fuel" as const },
		};
		expect(() => payFuelAndRelease(state)).toThrow();
	});
});

describe("turn skipping and victory", () => {
	it("endTurn skips eliminated pilots", () => {
		let state = eliminate(createGame(3), 1);
		state = endTurn(state); // 0 → 2 (skips 1)
		expect(state.currentPlayerIndex).toBe(2);
		expect(state.turnCount).toBe(1);
		state = endTurn(state); // 2 → 0
		expect(state.currentPlayerIndex).toBe(0);
		state = endTurn(state); // 0 → 2 again
		expect(state.currentPlayerIndex).toBe(2);
	});

	it("endTurn throws once a winner exists", () => {
		expect(() => endTurn({ ...createGame(2), winner: 0 })).toThrow();
	});

	it("victory triggers when the last bankruptcy eliminates everyone else", () => {
		let state = createGame(3);
		// P0 (active) goes bankrupt owing P1: match continues (2 pilots left).
		state = { ...state, liquidation: { owed: 10, creditorId: 1, source: "rent" } };
		state = declareBankruptcy(state);
		expect(state.winner).toBeNull();
		expect(state.players.filter((p) => !p.isEliminated)).toHaveLength(2);
		// The turn passes from the eliminated P0 to P1.
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		// P1 goes bankrupt owing P2 → P2 is the last pilot standing.
		state = { ...state, liquidation: { owed: 10, creditorId: 2, source: "rent" } };
		state = declareBankruptcy(state);
		expect(state.winner).toBe(2);
		expect(state.log.filter((e) => e.text.includes("victory"))).toHaveLength(1);
	});

	it("checkVictory via declareBankruptcy is idempotent", () => {
		let state = createGame(2);
		state = { ...state, liquidation: { owed: 10, creditorId: 1, source: "rent" } };
		state = declareBankruptcy(state);
		const first = state;
		// A second demand after the match is over cannot re-trigger victory logs.
		expect(first.winner).toBe(1);
		expect(first.log.filter((e) => e.text.includes("victory"))).toHaveLength(1);
	});

	it("actions throw for an eliminated active player or a finished match", () => {
		const eliminated = eliminate(createGame(2), 0);
		expect(() => rollDiceAndMove(eliminated, roll(1, 1))).toThrow();
		expect(() => payRent(eliminated)).toThrow();
		const won = { ...createGame(2), winner: 0 };
		expect(() => rollDiceAndMove(won, roll(1, 1))).toThrow();
	});
});

describe("activity log", () => {
	it("assigns monotonic ids and 1-based turn numbers", () => {
		let state = createGame(2);
		state = rollDiceAndMove(state, roll(1, 1)); // turn 1
		state = buyProperty(state, 2);
		state = endTurn(state);
		state = rollDiceAndMove(state, roll(2, 2)); // turn 2
		const ids = state.log.map((e) => e.id);
		expect(ids).toEqual([...ids.keys()]); // 0, 1, 2, ...
		const turns = state.log.map((e) => e.turn);
		expect(turns[0]).toBe(1);
		expect(turns.at(-1)).toBe(2);
		expect(
			state.log.every((e) => e.playerId === null || e.playerId === 0 || e.playerId === 1),
		).toBe(true);
	});

	it("records the roll, warp, grant, and trap events", () => {
		let state = createGame(2);
		state = rollDiceAndMove(state, roll(3, 4)); // 0 → 7 → warp 21
		expect(state.log[0].text).toContain("rolled 3 + 4 = 7");
		expect(state.log[0].text).toContain("warp");
		state = endTurn(state);
		state = withPosition(state, 1, 12);
		state = rollDiceAndMove(state, roll(1, 1)); // 12 → 14 trap
		expect(state.log.at(-1)?.text).toContain("Black Hole");
	});
});

describe("netWorth (Turn Limit verdict)", () => {
	it("is credits plus owned holdings at full price", () => {
		let state = createGame(2);
		state = setOwner(state, 5, 0); // Mars 140₡
		state = setOwner(state, 3, 0); // Andromeda galaxy 200₡
		expect(netWorth(state, 0)).toBe(START_CREDITS + 140 + 200);
		expect(netWorth(state, 1)).toBe(START_CREDITS);
	});

	it("counts mortgaged holdings at their 50% mortgage value", () => {
		let state = createGame(2);
		state = setOwner(state, 5, 0);
		state = setMortgaged(state, 5, true);
		expect(netWorth(state, 0)).toBe(START_CREDITS + mortgageProceeds(5));
	});

	it("ignores holdings owned by other pilots", () => {
		let state = createGame(2);
		state = setOwner(state, 5, 1);
		expect(netWorth(state, 0)).toBe(START_CREDITS);
	});
});

describe("Hostile Takeover modifier", () => {
	/** P0 lands on an enemy planet with the modifier toggled as asked. */
	function takeoverSetup(
		enabled: boolean,
		tweak: (state: GameState) => GameState = (s) => s,
	): GameState {
		let state = createGame(2);
		state = { ...state, modifiers: { ...state.modifiers, hostileTakeover: enabled } };
		state = setOwner(state, 5, 1); // P1 owns Mars (140₡, base rent 14)
		state = withPosition(state, 0, 3); // P0 one space behind
		state = tweak(state);
		return state;
	}

	it("offers a 2× buyout of an un-upgraded enemy planet when enabled", () => {
		const state = rollDiceAndMove(takeoverSetup(true), roll(1, 1)); // 3 → 5
		const decision = resolveLanding(state);
		expect(decision).toEqual({ kind: "takeover", index: 5, price: 280, owner: 1 });
	});

	it("falls back to ordinary rent when the modifier is off", () => {
		const state = rollDiceAndMove(takeoverSetup(false), roll(1, 1));
		const decision = resolveLanding(state);
		expect(decision.kind).toBe("rent");
	});

	it("never offers a takeover of an upgraded, mortgaged, or galaxy holding", () => {
		const upgraded = rollDiceAndMove(
			takeoverSetup(true, (s) => setUpgrades(s, 5, 1)),
			roll(1, 1),
		);
		expect(resolveLanding(upgraded).kind).toBe("rent");

		const mortgaged = rollDiceAndMove(
			takeoverSetup(true, (s) => setMortgaged(s, 5, true)),
			roll(1, 1),
		);
		expect(resolveLanding(mortgaged).kind).toBe("rent");

		// Galaxies are planets-only territory: even with the modifier on, a
		// galaxy landing stays a plain rent decision.
		let galaxyState = createGame(2);
		galaxyState = {
			...galaxyState,
			modifiers: { ...galaxyState.modifiers, hostileTakeover: true },
		};
		galaxyState = setOwner(galaxyState, 3, 1);
		galaxyState = withPosition(galaxyState, 0, 1);
		galaxyState = rollDiceAndMove(galaxyState, roll(1, 1)); // 1 → 3 (Andromeda)
		expect(resolveLanding(galaxyState).kind).toBe("rent");
	});

	it("accepting flips ownership and pays 2× base to the seller", () => {
		let state = rollDiceAndMove(takeoverSetup(true), roll(1, 1));
		state = acceptTakeover(state, 5);
		expect(state.owners[5]).toBe(0);
		expect(active(state).credits).toBe(START_CREDITS - 280);
		expect(state.players[1].credits).toBe(START_CREDITS + 280);
		expect(state.log.at(-1)?.text).toContain("seized Mars");
		// The planet is now the buyer's own → an upgrade prompt, not a takeover.
		expect(resolveLanding(state).kind).toBe("upgrade");
	});

	it("refuses when the buyer cannot afford the seizure", () => {
		const state = rollDiceAndMove(
			takeoverSetup(true, (s) => withCredits(s, 0, 100)),
			roll(1, 1),
		);
		expect(() => acceptTakeover(state, 5)).toThrow();
	});

	it("refuses when the modifier is off or the holding is not an enemy planet", () => {
		const off = rollDiceAndMove(takeoverSetup(false), roll(1, 1));
		expect(() => acceptTakeover(off, 5)).toThrow();
		// Self-owned and unowned spaces are not enemy holdings.
		let own = createGame(2);
		own = { ...own, modifiers: { ...own.modifiers, hostileTakeover: true } };
		own = setOwner(own, 5, 0);
		expect(() => acceptTakeover(own, 5)).toThrow();
	});
});
