import { describe, expect, it } from "vitest";
import {
	applyRent,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	mortgageProperty,
	passProperty,
	sellUpgrade,
	settleDebt,
} from "./actions";
import { getSpace } from "./board";
import {
	canBuildUpgrade,
	computeRent,
	galaxiesOwned,
	liquidationValue,
	mortgageValue,
	nextUpgradeLevel,
	ownsColorPair,
	previousUpgradeLevel,
	upgradeCost,
	upgradeSellValue,
	upgradeTierCount,
} from "./economy";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import {
	BLACK_HOLE_INDEX,
	FUEL_COST,
	type GameState,
	type Ownership,
	type Player,
	type PropertyRecord,
	type Rng,
	STARTING_CREDITS,
} from "./types";

/**
 * Milestone 2 economy suite. Everything here is deterministic: ownership and
 * credits are injected directly, and the only nondeterminism (dice) uses the
 * same scripted-rng seam as the movement suite.
 */

function scriptedRng(faces: number[]): Rng {
	let i = 0;
	return () => {
		const face = faces[i++ % faces.length] as number;
		return (face - 1) / 6 + 1 / 12;
	};
}

function setCredits(state: GameState, credits: Record<number, number>): GameState {
	return {
		...state,
		players: state.players.map((p) => ({ ...p, credits: credits[p.id] ?? p.credits })),
	};
}

function parkAt(state: GameState, playerIdx: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === playerIdx ? { ...p, position } : p)),
	};
}

function own(
	state: GameState,
	records: Record<
		number,
		{ ownerId: number; upgrades?: PropertyRecord["upgrades"]; mortgaged?: boolean }
	>,
): GameState {
	const ownership: Record<number, PropertyRecord> = {};
	for (const [key, r] of Object.entries(records)) {
		ownership[Number(key)] = {
			ownerId: r.ownerId,
			upgrades: r.upgrades ?? 0,
			mortgaged: r.mortgaged ?? false,
		};
	}
	return { ...state, ownership };
}

function withDebt(state: GameState, amount: number, creditorId: number | null): GameState {
	return { ...state, debt: { amount, creditorId } };
}

function p(state: GameState, id: number): Player {
	return state.players[id] as Player;
}

// Board anchors: Mercury=1, Venus=2 (inner-rock pair); Mars=5, Phobos=6
// (red-frontier pair); Andromeda=3, Whirlpool=10, Sombrero=17, Triangulum=24.

describe("rent curve & System Bonus", () => {
	it("charges bare base rent with no pair and no upgrades", () => {
		const ownership: Ownership = { 1: { ownerId: 1, upgrades: 0, mortgaged: false } };
		expect(computeRent(ownership, 1)).toBe(4); // Mercury base
	});

	it("scales rent by Outpost count (5× / 15× / 25×)", () => {
		const mk = (upgrades: PropertyRecord["upgrades"]): Ownership => ({
			1: { ownerId: 1, upgrades, mortgaged: false },
		});
		expect(computeRent(mk(1), 1)).toBe(20); // 4 × 5
		expect(computeRent(mk(2), 1)).toBe(60); // 4 × 15
		expect(computeRent(mk(3), 1)).toBe(100); // 4 × 25
	});

	it("makes the Starbase a distinct capstone tier (40×)", () => {
		const ownership: Ownership = { 1: { ownerId: 1, upgrades: "starbase", mortgaged: false } };
		expect(computeRent(ownership, 1)).toBe(160); // 4 × 40 — not a no-op vs 3 Outposts
	});

	it("doubles rent when the owner holds the full color pair", () => {
		const single: Ownership = { 1: { ownerId: 1, upgrades: 0, mortgaged: false } };
		const pair: Ownership = {
			1: { ownerId: 1, upgrades: 0, mortgaged: false },
			2: { ownerId: 1, upgrades: 0, mortgaged: false },
		};
		expect(computeRent(single, 1)).toBe(4);
		expect(computeRent(pair, 1)).toBe(8); // 4 × 2 System Bonus
		expect(computeRent(pair, 2)).toBe(12); // 6 × 2
	});

	it("combines the pair bonus with upgrade tiers", () => {
		const pair: Ownership = {
			1: { ownerId: 1, upgrades: 2, mortgaged: false },
			2: { ownerId: 1, upgrades: 0, mortgaged: false },
		};
		expect(computeRent(pair, 1)).toBe(120); // 4 × 15 × 2
	});

	it("charges no rent on mortgaged or unowned spaces", () => {
		const mortgaged: Ownership = { 1: { ownerId: 1, upgrades: 0, mortgaged: true } };
		expect(computeRent(mortgaged, 1)).toBe(0);
		expect(computeRent({}, 1)).toBe(0);
	});

	it("recognizes color-pair ownership", () => {
		const pair: Ownership = {
			5: { ownerId: 0, upgrades: 0, mortgaged: false },
			6: { ownerId: 0, upgrades: 0, mortgaged: false },
		};
		const single: Ownership = { 5: { ownerId: 0, upgrades: 0, mortgaged: false } };
		expect(ownsColorPair(pair, 5)).toBe(true);
		expect(ownsColorPair(single, 5)).toBe(false);
	});
});

describe("Galaxy (Warp Gate) scaling", () => {
	const galaxyIdx = [3, 10, 17, 24];
	it("scales 25 / 50 / 100 / 200 by Galaxies owned", () => {
		for (let owned = 1; owned <= 4; owned++) {
			const records: Record<number, { ownerId: number }> = {};
			for (let i = 0; i < owned; i++) records[galaxyIdx[i] as number] = { ownerId: 2 };
			const ownership = own(createGame(2), records).ownership;
			expect(galaxiesOwned(ownership, 2)).toBe(owned);
			expect(computeRent(ownership, galaxyIdx[0] as number)).toBe(25 * 2 ** (owned - 1));
		}
	});

	it("charges no rent on a mortgaged galaxy", () => {
		const ownership: Ownership = { 3: { ownerId: 2, upgrades: 0, mortgaged: true } };
		expect(computeRent(ownership, 3)).toBe(0);
	});
});

describe("upgrade limits & costs", () => {
	it("caps Outposts at 3 and gates the Starbase on the color pair", () => {
		const base = createGame(2);
		const single: Ownership = own(base, { 5: { ownerId: 0, upgrades: 3 } }).ownership;
		const pair: Ownership = own(base, {
			5: { ownerId: 0, upgrades: 3 },
			6: { ownerId: 0, upgrades: 0 },
		}).ownership;
		// 3 Outposts without the pair: Starbase locked.
		expect(canBuildUpgrade(single, 5, 0)).toBe(false);
		// 3 Outposts with the pair: Starbase unlocked.
		expect(canBuildUpgrade(pair, 5, 0)).toBe(true);
		// Fewer than 3 Outposts: always buildable for the owner.
		const early: Ownership = own(base, { 5: { ownerId: 0, upgrades: 1 } }).ownership;
		expect(canBuildUpgrade(early, 5, 0)).toBe(true);
	});

	it("blocks upgrades for non-owners, mortgaged land, and galaxies", () => {
		const base = createGame(2);
		const notOwner: Ownership = own(base, { 5: { ownerId: 1, upgrades: 0 } }).ownership;
		expect(canBuildUpgrade(notOwner, 5, 0)).toBe(false);
		const mortgaged: Ownership = own(base, {
			5: { ownerId: 0, upgrades: 0, mortgaged: true },
		}).ownership;
		expect(canBuildUpgrade(mortgaged, 5, 0)).toBe(false);
		const galaxy: Ownership = own(base, { 3: { ownerId: 0, upgrades: 0 } }).ownership;
		expect(canBuildUpgrade(galaxy, 3, 0)).toBe(false);
	});

	it("prices upgrades at 50% and sells/mortgages at 50% of value", () => {
		const mars = getSpace(5);
		expect(mars.kind === "property" && upgradeCost(mars)).toBe(50); // 100 / 2
		expect(mars.kind === "property" && upgradeSellValue(mars)).toBe(25); // 50 / 2
		expect(mars.kind === "property" && mortgageValue(mars)).toBe(50); // 100 / 2
	});

	it("walks the upgrade ladder in both directions", () => {
		expect(nextUpgradeLevel(0)).toBe(1);
		expect(nextUpgradeLevel(3)).toBe("starbase");
		expect(nextUpgradeLevel("starbase")).toBeNull();
		expect(previousUpgradeLevel("starbase")).toBe(3);
		expect(previousUpgradeLevel(1)).toBe(0);
		expect(previousUpgradeLevel(0)).toBeNull();
		expect(upgradeTierCount("starbase")).toBe(4);
		expect(upgradeTierCount(2)).toBe(2);
	});
});

describe("buying & passing", () => {
	it("buys an unowned property and logs the event", () => {
		const state = parkAt(createGame(2), 0, 1); // Mercury
		const result = buyProperty(state);
		expect(result.state.ownership[1]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(p(result.state, 0).credits).toBe(STARTING_CREDITS - 60);
		expect(result.events).toEqual([{ kind: "bought", playerId: 0, spaceIndex: 1, price: 60 }]);
	});

	it("refuses to buy when unaffordable or already owned", () => {
		const poor = setCredits(parkAt(createGame(2), 0, 1), { 0: 10 });
		expect(buyProperty(poor).state.ownership[1]).toBeUndefined();
		const owned = own(parkAt(createGame(2), 0, 1), { 1: { ownerId: 1 } });
		expect(buyProperty(owned).events).toEqual([]);
	});

	it("passes on an unowned property without changing state", () => {
		const state = parkAt(createGame(2), 0, 1);
		const result = passProperty(state);
		expect(result.state).toBe(state);
		expect(result.events).toEqual([{ kind: "passed", playerId: 0, spaceIndex: 1 }]);
	});
});

describe("automatic rent transfer", () => {
	it("transfers rent to the owner when affordable", () => {
		const state = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 1 } }); // Mars, owned by P1
		const result = applyRent(state);
		expect(p(result.state, 0).credits).toBe(STARTING_CREDITS - 8);
		expect(p(result.state, 1).credits).toBe(STARTING_CREDITS + 8);
		expect(result.state.debt).toBeNull();
		expect(result.events[0]?.kind).toBe("rent-paid");
	});

	it("records a debt to the owner when unaffordable", () => {
		const state = setCredits(own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 1 } }), { 0: 3 });
		const result = applyRent(state);
		expect(result.state.debt).toEqual({ amount: 8, creditorId: 1 });
		expect(p(result.state, 0).credits).toBe(3); // not transferred yet
		expect(result.events[0]?.kind).toBe("rent-debt");
	});

	it("charges nothing on own, mortgaged, or unowned land", () => {
		const ownLand = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0 } });
		expect(applyRent(ownLand).events).toEqual([]);
		const mortgaged = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 1, mortgaged: true } });
		expect(applyRent(mortgaged).events).toEqual([]);
		const unowned = parkAt(createGame(2), 0, 5);
		expect(applyRent(unowned).events).toEqual([]);
	});
});

describe("on-landing upgrades", () => {
	it("builds an Outpost and charges 50% of price", () => {
		const state = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0 } });
		const result = buildUpgrade(state);
		expect(result.state.ownership[5]?.upgrades).toBe(1);
		expect(p(result.state, 0).credits).toBe(STARTING_CREDITS - 50);
		expect(result.events[0]?.kind).toBe("upgrade-built");
	});

	it("builds the Starbase once the color pair is held at 3 Outposts", () => {
		const state = own(parkAt(createGame(2), 0, 5), {
			5: { ownerId: 0, upgrades: 3 },
			6: { ownerId: 0 },
		});
		const result = buildUpgrade(state);
		expect(result.state.ownership[5]?.upgrades).toBe("starbase");
	});

	it("stops at 3 Outposts without the pair and never past the Starbase", () => {
		const noPair = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0, upgrades: 3 } });
		expect(buildUpgrade(noPair).state.ownership[5]?.upgrades).toBe(3);
		const built = own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0, upgrades: "starbase" } });
		expect(buildUpgrade(built).events).toEqual([]);
	});
});

describe("liquidation: sell & mortgage", () => {
	it("sells the top upgrade tier for 50% of its cost", () => {
		const state = withDebt(
			own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0, upgrades: 2 } }),
			8,
			1,
		);
		const result = sellUpgrade(state, 5);
		expect(result.state.ownership[5]?.upgrades).toBe(1);
		expect(p(result.state, 0).credits).toBe(STARTING_CREDITS + 25);
		expect(result.events[0]?.kind).toBe("upgrade-sold");
	});

	it("mortgages an upgrade-free property for 50% of price", () => {
		const state = withDebt(own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0 } }), 8, 1);
		const result = mortgageProperty(state, 5);
		expect(result.state.ownership[5]?.mortgaged).toBe(true);
		expect(p(result.state, 0).credits).toBe(STARTING_CREDITS + 50);
		expect(result.events[0]?.kind).toBe("mortgaged");
	});

	it("refuses to mortgage land that still has upgrades", () => {
		const state = withDebt(
			own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0, upgrades: 1 } }),
			8,
			1,
		);
		expect(mortgageProperty(state, 5).events).toEqual([]);
	});

	it("sums the total raiseable credits for the liquidation UI", () => {
		const state = own(createGame(2), {
			5: { ownerId: 0, upgrades: 2 }, // Mars: 2×25 sell + 50 mortgage = 100
			3: { ownerId: 0 }, // Andromeda: 100 mortgage
			6: { ownerId: 1 }, // Phobos: belongs to P1, excluded
		});
		expect(liquidationValue(state.ownership, 0)).toBe(100 + 100);
	});
});

describe("debt settlement & fuel bankruptcy", () => {
	it("settles a rent debt and clears it", () => {
		const state = setCredits(withDebt(parkAt(createGame(2), 0, 5), 8, 1), { 0: 100 });
		const result = settleDebt(state);
		expect(result.state.debt).toBeNull();
		expect(p(result.state, 0).credits).toBe(92);
		expect(p(result.state, 1).credits).toBe(STARTING_CREDITS + 8);
		expect(result.events[0]?.kind).toBe("debt-settled");
	});

	it("cannot settle while credits fall short", () => {
		const state = setCredits(withDebt(parkAt(createGame(2), 0, 5), 8, 1), { 0: 3 });
		expect(settleDebt(state).state.debt).toEqual({ amount: 8, creditorId: 1 });
	});

	it("settling a fuel debt frees the trapped ship in place", () => {
		const trapped: GameState = {
			...parkAt(createGame(2), 0, BLACK_HOLE_INDEX),
			players: createGame(2).players.map((pl, i) =>
				i === 0 ? { ...pl, inBlackHole: true, blackHoleTurns: 2 } : pl,
			),
		};
		const state = setCredits(withDebt(trapped, FUEL_COST, null), { 0: 100 });
		const result = settleDebt(state);
		expect(result.state.debt).toBeNull();
		expect(p(result.state, 0).inBlackHole).toBe(false);
		expect(p(result.state, 0).blackHoleTurns).toBe(0);
		expect(p(result.state, 0).credits).toBe(100 - FUEL_COST);
	});

	it("routes an unaffordable trapped-turn-3 fuel bill into a bank debt", () => {
		const poor = setCredits(parkAt(createGame(2), 0, 6), { 0: 20, 1: 20 });
		let state = rollDiceAndMove(poor, scriptedRng([4, 4])); // trap at 14
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		state = rollDiceAndMove(state, scriptedRng([2, 5]));
		state = rollDiceAndMove(state, scriptedRng([1, 2])); // trapped turn 3
		expect(state.debt).toEqual({ amount: FUEL_COST, creditorId: null });
		expect(p(state, 0).inBlackHole).toBe(true);
	});
});

describe("bankruptcy, elimination & victory", () => {
	it("transfers credits to the creditor and releases properties", () => {
		const state = setCredits(
			withDebt(own(parkAt(createGame(2), 0, 5), { 5: { ownerId: 0 }, 3: { ownerId: 0 } }), 100, 1),
			{ 0: 30 },
		);
		const result = declareBankruptcy(state);
		expect(p(result.state, 0).bankrupt).toBe(true);
		expect(p(result.state, 0).credits).toBe(0);
		expect(p(result.state, 1).credits).toBe(STARTING_CREDITS + 30);
		expect(result.state.ownership[5]).toBeUndefined();
		expect(result.state.ownership[3]).toBeUndefined();
		expect(result.state.debt).toBeNull();
	});

	it("declares victory the moment one solvent player remains", () => {
		const state = setCredits(withDebt(parkAt(createGame(2), 0, 5), 100, 1), { 0: 5 });
		const result = declareBankruptcy(state);
		expect(result.state.phase).toBe("victory");
		expect(result.state.winnerId).toBe(1);
		expect(result.events.map((e) => e.kind)).toEqual(["bankrupt", "victory"]);
	});

	it("sends a no-creditor (fuel) bankruptcy's credits to the bank", () => {
		const state = setCredits(
			withDebt(
				own(parkAt(createGame(2), 0, BLACK_HOLE_INDEX), { 5: { ownerId: 0 } }),
				FUEL_COST,
				null,
			),
			{ 0: 20 },
		);
		const result = declareBankruptcy(state);
		expect(p(result.state, 0).bankrupt).toBe(true);
		expect(p(result.state, 1).credits).toBe(STARTING_CREDITS); // bank absorbed the 20 CR
		expect(result.state.ownership[5]).toBeUndefined();
		expect(result.state.winnerId).toBe(1);
	});

	it("skips eliminated players in turn order", () => {
		let state = createGame(3);
		state = {
			...state,
			players: state.players.map((pl) => (pl.id === 1 ? { ...pl, bankrupt: true } : pl)),
			currentPlayerIndex: 1,
		};
		state = endTurn(state).state;
		expect(state.currentPlayerIndex).toBe(2); // P1 skipped
		state = endTurn(state).state;
		expect(state.currentPlayerIndex).toBe(0); // wraps past P2
	});

	it("cannot advance a finished match", () => {
		const won: GameState = {
			...createGame(2),
			phase: "victory",
			winnerId: 1,
			currentPlayerIndex: 0,
		};
		expect(endTurn(won).state.currentPlayerIndex).toBe(0);
	});
});
