import { describe, expect, it } from "vitest";
import { BOARD, BOARD_INDEX_MAP } from "./board";
import {
	baseRent,
	buyPrice,
	buyProperty,
	declareBankruptcy,
	GALAXY_BASE_PRICE,
	galaxiesOwned,
	MAX_OUTPOSTS,
	mortgageProperty,
	mortgageValue,
	outpostCost,
	outpostRefund,
	payRent,
	rentFor,
	sellAllUpgrades,
	sellUpgrade,
	starbaseCost,
	starbaseRefund,
	systemPairComplete,
	upgradeAvailability,
	upgradeProperty,
} from "./economy";
import { createGame, endTurn, STARTING_CREDITS } from "./game";
import type { GalaxySpace, GameState, PropertySpace, SpaceOwnership } from "./types";

/** Index of the space — throws if wrong (test bug, never a runtime path). */
function spaceAt(index: number) {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space) throw new Error(`bad index ${index}`);
	return space;
}

function propertyAt(index: number): PropertySpace {
	const space = spaceAt(index);
	if (space.type !== "property") throw new Error(`index ${index} is not a property`);
	return space;
}

function buyableAt(index: number): PropertySpace | GalaxySpace {
	const space = spaceAt(index);
	if (space.type !== "property" && space.type !== "galaxy")
		throw new Error(`index ${index} is not buyable`);
	return space;
}

/** Set ownership directly on a state (test fixture helper, no rules applied). */
function own(state: GameState, index: number, ownership: SpaceOwnership): GameState {
	return { ...state, ownership: { ...state.ownership, [index]: ownership } };
}

/** Both properties in the pair of `index` owned by `ownerId`. */
function ownPair(state: GameState, index: number, ownerId: number): GameState {
	const space = spaceAt(index);
	if (space.type !== "property") throw new Error("not a property");
	// narrowed by the throw above
	let next = state;
	for (const s of BOARD.filter((s) => s.type === "property" && s.group === space.group)) {
		next = own(next, s.index, { ownerId, outposts: 0, starbase: false });
	}
	return next;
}

// Property indices (board.ts): 1 Mercury, 2 Venus, 5 Mars, 6 Phobos, 8 Ceres, 9 Vesta,
// 12 Jupiter, 13 Europa, 15 Saturn, 16 Titan, 19 Uranus, 20 Neptune, 22 Pluto, 23 Eris,
// 26 Orbital Gateway, 27 The Moon. Galaxies: 3 Andromeda, 10 Whirlpool, 17 Sombrero, 24 Triangulum.
const MERCURY = 1;
const VENUS = 2;
const CERES = 8;
const VESTA = 9;
const MOON = 27;
const ANDOMEDA = 3;
const WHIRLPOOL = 10;

describe("pricing", () => {
	it("buys properties at their base price and galaxies at 300", () => {
		expect(buyPrice(propertyAt(CERES))).toBe(110);
		expect(buyPrice(propertyAt(MOON))).toBe(270);
		expect(buyPrice(buyableAt(ANDOMEDA))).toBe(GALAXY_BASE_PRICE);
	});

	it("computes outpost/starbase costs as 35% / 160% rounded to the nearest 5", () => {
		const ceres = propertyAt(CERES);
		expect(outpostCost(ceres)).toBe(40); // 110*0.35 = 38.5 → 40
		expect(starbaseCost(ceres)).toBe(175); // 110*1.6 = 176 → 175
		const moon = propertyAt(MOON);
		expect(outpostCost(moon)).toBe(95); // 270*0.35 = 94.5 → 95
		expect(starbaseCost(moon)).toBe(430); // 270*1.6 = 432 → 430
	});

	it("computes 50% refunds and mortgage values (rounded to 5)", () => {
		const ceres = propertyAt(CERES);
		expect(outpostRefund(ceres)).toBe(20); // 40/2 = 20
		expect(starbaseRefund(ceres)).toBe(90); // 175/2 = 87.5 → 90
		expect(mortgageValue(ceres)).toBe(55); // 110*0.5 = 55
		expect(mortgageValue(buyableAt(ANDOMEDA))).toBe(150); // 300*0.5
	});
});

describe("buyProperty", () => {
	it("buys a space, deducts credits and records ownership + log entry", () => {
		const state = createGame(2);
		const next = buyProperty(state, CERES, 0);
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 110);
		expect(next.ownership[CERES]).toEqual({ ownerId: 0, outposts: 0, starbase: false });
		expect(next.log.at(-1)?.text).toContain("bought");
		expect(next.log.at(-1)?.text).toContain("Ceres");
	});

	it("buys a galaxy", () => {
		const state = createGame(2);
		const next = buyProperty(state, ANDOMEDA, 0);
		expect(next.ownership[ANDOMEDA]).toEqual({ ownerId: 0, outposts: 0, starbase: false });
		expect(next.players[0].credits).toBe(STARTING_CREDITS - GALAXY_BASE_PRICE);
	});

	it("is a no-op when already owned", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: false });
		const next = buyProperty(state, CERES, 1);
		expect(next).toBe(state);
	});

	it("is a no-op when unaffordable", () => {
		const state = createGame(2, { credits: [100, STARTING_CREDITS] });
		const next = buyProperty(state, CERES, 0); // 110 > 100
		expect(next).toBe(state);
	});

	it("is a no-op for a bankrupt player or a terminal match", () => {
		const fresh = createGame(2);
		const bankrupt = {
			...fresh,
			players: fresh.players.map((p, i) => (i === 0 ? { ...p, bankrupt: true } : p)),
		};
		expect(buyProperty(bankrupt, CERES, 0)).toBe(bankrupt);
		const terminal = { ...createGame(2), winnerIndex: 1 };
		expect(buyProperty(terminal, CERES, 0)).toBe(terminal);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		const snapshot = JSON.stringify(state);
		buyProperty(state, CERES, 0);
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});

describe("rentFor", () => {
	it("pays base rent (half of rentTiers[0]) for an unbuilt property", () => {
		// Mercury basePrice 120, rentTiers [20,45,90] → base 10
		const state = own(createGame(2), MERCURY, { ownerId: 0, outposts: 0, starbase: false });
		expect(baseRent(propertyAt(MERCURY))).toBe(10);
		expect(rentFor(state, MERCURY)).toBe(10);
	});

	it("scales by outposts, capped at tier 3", () => {
		// Ceres rentTiers [22,48,95]
		let state = own(createGame(2), CERES, { ownerId: 0, outposts: 1, starbase: false });
		expect(rentFor(state, CERES)).toBe(22);
		state = own(state, CERES, { ownerId: 0, outposts: 2, starbase: false });
		expect(rentFor(state, CERES)).toBe(48);
		state = own(state, CERES, { ownerId: 0, outposts: 3, starbase: false });
		expect(rentFor(state, CERES)).toBe(95);
	});

	it("pays starbase rent — round(rentTiers[2] * 1.6)", () => {
		// The Moon rentTiers [62,115,230] → 230*1.6 = 368
		const state = own(createGame(2), MOON, { ownerId: 0, outposts: 0, starbase: true });
		expect(rentFor(state, MOON)).toBe(368);
	});

	it("doubles rent with a full color pair (System Bonus) at any level", () => {
		let state = ownPair(createGame(2), MERCURY, 0); // both Inner Rock
		expect(systemPairComplete(state, propertyAt(MERCURY))).toBe(true);
		expect(rentFor(state, MERCURY)).toBe(20); // base 10 ×2
		state = own(state, MERCURY, { ownerId: 0, outposts: 2, starbase: false });
		expect(rentFor(state, MERCURY)).toBe(90); // tier 2 = 45 ×2
	});

	it("does not double when the pair is split between players", () => {
		let state = own(createGame(2), MERCURY, { ownerId: 0, outposts: 0, starbase: false });
		state = own(state, VENUS, { ownerId: 1, outposts: 0, starbase: false });
		expect(systemPairComplete(state, propertyAt(MERCURY))).toBe(false);
		expect(rentFor(state, MERCURY)).toBe(10);
	});

	it("scales galaxy rent by the owner's total galaxy count", () => {
		let state = own(createGame(2), ANDOMEDA, { ownerId: 0, outposts: 0, starbase: false });
		expect(rentFor(state, ANDOMEDA)).toBe(25); // 1 galaxy
		state = own(state, WHIRLPOOL, { ownerId: 0, outposts: 0, starbase: false });
		expect(rentFor(state, ANDOMEDA)).toBe(50); // 2 galaxies
		expect(galaxiesOwned(state, 0)).toBe(2);
	});

	it("returns 0 for unowned spaces", () => {
		expect(rentFor(createGame(2), CERES)).toBe(0);
	});
});

describe("upgradeProperty", () => {
	it("builds an Outpost (deducts cost, increments count)", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: false });
		const before = state.players[0].credits;
		const next = upgradeProperty(state, CERES, "outpost", 0);
		expect(next.ownership[CERES].outposts).toBe(1);
		expect(next.players[0].credits).toBe(before - 40); // outpostCost 40
		expect(next.log.at(-1)?.text).toContain("Outpost");
	});

	it("stops at the 3-outpost cap", () => {
		const state = own(createGame(2), CERES, {
			ownerId: 0,
			outposts: MAX_OUTPOSTS,
			starbase: false,
		});
		const next = upgradeProperty(state, CERES, "outpost", 0);
		expect(next).toBe(state);
		expect(next.ownership[CERES].outposts).toBe(MAX_OUTPOSTS);
	});

	it("never builds on a galaxy", () => {
		const state = own(createGame(2), ANDOMEDA, { ownerId: 0, outposts: 0, starbase: false });
		expect(upgradeProperty(state, ANDOMEDA, "outpost", 0)).toBe(state);
		expect(upgradeAvailability(state, ANDOMEDA, 0).canOutpost).toBe(false);
		expect(upgradeAvailability(state, ANDOMEDA, 0).canStarbase).toBe(false);
	});

	it("refuses a Starbase until the color pair is complete", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: false });
		expect(upgradeProperty(state, CERES, "starbase", 0)).toBe(state);
	});

	it("builds a Starbase when the pair is complete — outposts convert", () => {
		let state = ownPair(createGame(2), CERES, 0);
		state = own(state, CERES, { ownerId: 0, outposts: 2, starbase: false });
		const before = state.players[0].credits;
		const next = upgradeProperty(state, CERES, "starbase", 0);
		expect(next.ownership[CERES].starbase).toBe(true);
		expect(next.ownership[CERES].outposts).toBe(0); // converted
		expect(next.players[0].credits).toBe(before - 175); // starbaseCost 175
		expect(next.log.at(-1)?.text).toContain("Starbase");
	});

	it("auto-prefers the Starbase when available", () => {
		let state = ownPair(createGame(2), CERES, 0);
		state = own(state, CERES, { ownerId: 0, outposts: 3, starbase: false });
		const next = upgradeProperty(state, CERES, "auto", 0);
		expect(next.ownership[CERES].starbase).toBe(true);
		expect(next.ownership[CERES].outposts).toBe(0);
	});

	it("refuses when too poor, or when the non-owner builds", () => {
		const poor = own(createGame(2, { credits: [30, STARTING_CREDITS] }), CERES, {
			ownerId: 0,
			outposts: 0,
			starbase: false,
		});
		expect(upgradeProperty(poor, CERES, "outpost", 0)).toBe(poor);
		const theirs = own(createGame(2), CERES, { ownerId: 1, outposts: 0, starbase: false });
		expect(upgradeProperty(theirs, CERES, "outpost", 0)).toBe(theirs);
	});
});

describe("sellUpgrade / sellAllUpgrades", () => {
	it("refunds 50% of the outpost cost and decrements the count", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 2, starbase: false });
		const before = state.players[0].credits;
		const next = sellUpgrade(state, CERES, "outpost", 0);
		expect(next.ownership[CERES].outposts).toBe(1);
		expect(next.players[0].credits).toBe(before + 20); // refund 40/2 = 20
	});

	it("refunds 50% of the starbase cost", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: true });
		const before = state.players[0].credits;
		const next = sellUpgrade(state, CERES, "starbase", 0);
		expect(next.ownership[CERES].starbase).toBe(false);
		expect(next.players[0].credits).toBe(before + 90); // refund 175/2 = 87.5 → 90
	});

	it("is a no-op when there is nothing to sell", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: false });
		expect(sellUpgrade(state, CERES, "outpost", 0)).toBe(state);
		expect(sellAllUpgrades(state, CERES, 0)).toBe(state);
	});

	it("sells all upgrades in one transition (liquidation)", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 2, starbase: false });
		const before = state.players[0].credits;
		const next = sellAllUpgrades(state, CERES, 0);
		expect(next.players[0].credits).toBe(before + 40); // 2 × 20
		expect(next.ownership[CERES]).toEqual({ ownerId: 0, outposts: 0, starbase: false });
	});
});

describe("mortgageProperty", () => {
	it("releases ownership and pays 50% of the base price", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 2, starbase: false });
		const before = state.players[0].credits;
		const next = mortgageProperty(state, CERES, 0);
		expect(next.ownership[CERES]).toBeUndefined();
		expect(next.players[0].credits).toBe(before + 55); // 110*0.5 = 55
		expect(next.log.at(-1)?.text).toContain("mortgaged");
	});

	it("releases a galaxy too (50% of 300 = 150)", () => {
		const state = own(createGame(2), ANDOMEDA, { ownerId: 0, outposts: 0, starbase: false });
		const before = state.players[0].credits;
		const next = mortgageProperty(state, ANDOMEDA, 0);
		expect(next.ownership[ANDOMEDA]).toBeUndefined();
		expect(next.players[0].credits).toBe(before + 150);
	});

	it("is a no-op when not owned by the player", () => {
		const state = own(createGame(2), CERES, { ownerId: 1, outposts: 0, starbase: false });
		expect(mortgageProperty(state, CERES, 0)).toBe(state);
	});
});

describe("payRent", () => {
	it("transfers credits and logs the event", () => {
		const state = own(createGame(2), CERES, { ownerId: 1, outposts: 0, starbase: false });
		// active = player 0 (P1); creditor = player 1 (P2)
		const before = state.players.map((p) => p.credits);
		const { state: next, paid } = payRent(state, 1, 25, "Ceres");
		expect(paid).toBe(true);
		expect(next.players[0].credits).toBe(before[0] - 25);
		expect(next.players[1].credits).toBe(before[1] + 25);
		expect(next.log.at(-1)?.text).toContain("Ceres");
		expect(next.log.at(-1)?.text).toContain("25 CR");
	});

	it("is atomic: unaffordable → unchanged state and paid=false", () => {
		const state = own(createGame(2, { credits: [10, STARTING_CREDITS] }), CERES, {
			ownerId: 1,
			outposts: 0,
			starbase: false,
		});
		const before = state.players.map((p) => p.credits);
		const result = payRent(state, 1, 50);
		expect(result.paid).toBe(false);
		expect(result.state.players.map((p) => p.credits)).toEqual(before);
		expect(result.state.log.length).toBe(state.log.length);
	});

	it("is a no-op when active player pays itself, or the creditor is bankrupt", () => {
		const state = own(createGame(2), CERES, { ownerId: 0, outposts: 0, starbase: false });
		expect(payRent(state, 0, 25).paid).toBe(false);
		const bankrupt = {
			...state,
			players: state.players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
		};
		expect(payRent(bankrupt, 1, 25).paid).toBe(false);
	});

	it("is a no-op for zero or negative amounts", () => {
		const state = own(createGame(2), CERES, { ownerId: 1, outposts: 0, starbase: false });
		expect(payRent(state, 1, 0).paid).toBe(false);
		expect(payRent(state, 1, -10).paid).toBe(false);
	});
});

describe("declareBankruptcy", () => {
	it("releases ownership, transfers credits to the creditor, marks bankrupt, and skips the player", () => {
		let state = createGame(2, { credits: [30, 800] });
		state = own(state, CERES, { ownerId: 0, outposts: 1, starbase: false });
		state = own(state, MOON, { ownerId: 0, outposts: 0, starbase: false });
		const beforeCreditor = state.players[1].credits;
		const next = declareBankruptcy(state, 0, 1);
		expect(next.players[0].bankrupt).toBe(true);
		expect(next.players[0].credits).toBe(0);
		expect(next.players[1].credits).toBe(beforeCreditor + 30);
		expect(next.ownership[CERES]).toBeUndefined();
		expect(next.ownership[MOON]).toBeUndefined();
		expect(next.currentPlayerIndex).toBe(1); // turn moved past the bankrupt player
		expect(next.winnerIndex).toBe(1); // 2 players → 1 active → winner
		expect(next.players[1].bankrupt).toBe(false);
		expect(next.log.at(-1)?.text).toContain("wins the match");
	});

	it("is a no-op when already bankrupt or the match is over", () => {
		const fresh = createGame(2);
		const terminal = { ...fresh, winnerIndex: 1 };
		expect(declareBankruptcy(terminal, 0, 1)).toBe(terminal);
		const bankrupt = {
			...fresh,
			players: fresh.players.map((p) => ({ ...p, bankrupt: true })),
		};
		expect(declareBankruptcy(bankrupt, 0, 1)).toBe(bankrupt);
	});

	it("is a no-op when the only creditor is the bankrupt player themselves", () => {
		const state = createGame(2);
		expect(declareBankruptcy(state, 0, 0)).toBe(state);
	});

	it("selects the landed-space owner as creditor when not specified", () => {
		let state = own(createGame(2, { credits: [40, 200] }), MOON, {
			ownerId: 1,
			outposts: 0,
			starbase: false,
		});
		state = {
			...state,
			lastMove: {
				player: 0,
				from: 0,
				to: MOON,
				path: [MOON],
				earthCredits: 0,
				roll: 4,
				dice: [2, 2],
				landedOn: MOON,
				warped: false,
				trapped: false,
			},
		};
		const next = declareBankruptcy(state, 0);
		expect(next.players[1].credits).toBe(240);
		expect(next.winnerIndex).toBe(1);
	});
});

describe("winner detection + turn order", () => {
	it("skips bankrupt players in endTurn", () => {
		let state = createGame(3);
		state = {
			...state,
			players: state.players.map((p, i) => (i === 0 ? { ...p, bankrupt: true } : p)),
		};
		state = { ...state, currentPlayerIndex: 2 };
		// wraps 2 → 0 (bankrupt) → 1
		expect(endTurn(state).currentPlayerIndex).toBe(1);
	});

	it("does not advance to a bankrupt player", () => {
		let state = createGame(3);
		state = {
			...state,
			players: state.players.map((p, i) => (i === 2 ? { ...p, bankrupt: true } : p)),
		};
		state = { ...state, currentPlayerIndex: 1 };
		expect(endTurn(state).currentPlayerIndex).toBe(0); // 1 → 2 (bankrupt) → 0
	});

	it("endTurn is a no-op once a winner is set", () => {
		let state = createGame(2);
		state = { ...state, winnerIndex: 1 };
		expect(endTurn(state)).toBe(state);
	});
});

describe("upgradeAvailability", () => {
	it("reports cost and affordability for the active player", () => {
		let state = own(createGame(2), CERES, { ownerId: 0, outposts: 1, starbase: false });
		const availability = upgradeAvailability(state, CERES, 0);
		expect(availability.canOutpost).toBe(true);
		expect(availability.outpostCost).toBe(40);
		expect(availability.canStarbase).toBe(false); // pair not complete
		state = own(state, VESTA, { ownerId: 0, outposts: 0, starbase: false });
		const pairAvailability = upgradeAvailability(state, CERES, 0);
		expect(pairAvailability.canStarbase).toBe(true);
		expect(pairAvailability.starbaseUnlocked).toBe(true);
	});

	it("reports the galaxy as empty", () => {
		const state = own(createGame(2), ANDOMEDA, { ownerId: 0, outposts: 0, starbase: false });
		const availability = upgradeAvailability(state, ANDOMEDA, 0);
		expect(availability.canOutpost).toBe(false);
		expect(availability.canStarbase).toBe(false);
		expect(availability.outpostCost).toBeNull();
	});
});
