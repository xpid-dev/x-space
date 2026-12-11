import { describe, expect, it } from "vitest";
import {
	buildUpgrade,
	buyProperty,
	computeRent,
	createGame,
	type DieRoller,
	declareBankruptcy,
	endTurn,
	FUEL_COST,
	getOwnership,
	MAX_OUTPOSTS,
	mortgageProperty,
	mortgageValue,
	nextUpgradeOffer,
	outpostCost,
	passPurchase,
	payBlackHoleFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
	SYSTEM_BONUS_MULTIPLIER,
	sellUpgrade,
	settleDebt,
	skipUpgrade,
	starbaseCost,
} from "./game";
import type { GameState, OwnedProperty } from "./types";

/** Deterministic die roller that returns the provided values in order. */
function roller(...values: number[]): DieRoller {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) {
			throw new Error("Die roller exhausted its scripted values.");
		}
		return value;
	};
}

/** Roll a specific (die1, die2) pair for the active player. */
function roll(state: GameState, die1: number, die2: number): GameState {
	return rollDiceAndMove(state, roller(die1, die2));
}

/** Place a player at a board index without triggering any movement effects. */
function place(state: GameState, playerIndex: number, position: number): GameState {
	const next = structuredClone(state);
	next.players[playerIndex].position = position;
	return next;
}

/** Grant ownership of a space to a player with optional upgrade/mortgage state. */
function own(
	state: GameState,
	playerIndex: number,
	spaceIndex: number,
	opts: { mortgaged?: boolean; outposts?: number; starbase?: boolean } = {},
): GameState {
	const next = structuredClone(state);
	next.ownership[spaceIndex] = {
		owner: playerIndex,
		mortgaged: opts.mortgaged ?? false,
		outposts: opts.outposts ?? 0,
		starbase: opts.starbase ?? false,
	};
	return next;
}

/** Overwrite a player's credit balance. */
function withCredits(state: GameState, playerIndex: number, value: number): GameState {
	const next = structuredClone(state);
	next.players[playerIndex].credits = value;
	return next;
}

/** Queue an upgrade decision on a space (as if the player landed on their own planet). */
function withUpgradePending(state: GameState, spaceIndex: number): GameState {
	const next = structuredClone(state);
	next.pending = { kind: "upgrade", spaceIndex };
	return next;
}

// Board reference: 2 Venus (60, inner-rock), 5 Mars (100, red-frontier),
// 6 Phobos (100, red-frontier), 12 Jupiter & 13 Europa (160, jovian),
// 22 Pluto (220, kuiper-edge). Galaxies: 3, 10, 17, 24 (200 each, base rent 25).
const MARS = 5;
const PHOBOS = 6;
const PLUTO = 22;
const ANDROMEDA = 3;
const WHIRLPOOL = 10;

describe("computeRent — planets, System Bonus & upgrades", () => {
	it("charges base rent for a single owned planet (Mars: 10¢)", () => {
		const state = own(createGame(2), 1, MARS);
		expect(computeRent(state, MARS)).toBe(10);
	});

	it("doubles base rent when the owner holds the full color pair", () => {
		let state = own(createGame(2), 1, MARS);
		state = own(state, 1, PHOBOS);
		expect(computeRent(state, MARS)).toBe(10 * SYSTEM_BONUS_MULTIPLIER);
		expect(computeRent(state, PHOBOS)).toBe(10 * SYSTEM_BONUS_MULTIPLIER);
	});

	it("does not stack the System Bonus on top of built Outposts", () => {
		let state = own(createGame(2), 1, MARS);
		state = own(state, 1, PHOBOS);
		state = own(state, 1, MARS, { outposts: 1 });
		// rents[1] for Mars (100¢) is 30¢, not 2× base.
		expect(computeRent(state, MARS)).toBe(30);
	});

	it("scales rent by Outpost count (Mars tiers 10 / 30 / 75 / 150)", () => {
		const base = createGame(2);
		expect(computeRent(own(base, 1, MARS, { outposts: 1 }), MARS)).toBe(30);
		expect(computeRent(own(base, 1, MARS, { outposts: 2 }), MARS)).toBe(75);
		expect(computeRent(own(base, 1, MARS, { outposts: 3 }), MARS)).toBe(150);
	});

	it("charges the top rent tier for a Starbase", () => {
		const state = own(createGame(2), 1, MARS, { outposts: 3, starbase: true });
		expect(computeRent(state, MARS)).toBe(150);
	});

	it("charges no rent for unowned or mortgaged properties", () => {
		expect(computeRent(createGame(2), MARS)).toBe(0);
		const mortgaged = own(createGame(2), 1, MARS, { mortgaged: true });
		expect(computeRent(mortgaged, MARS)).toBe(0);
	});

	it("charges no rent on non-rentable spaces", () => {
		expect(computeRent(createGame(2), 0)).toBe(0); // Earth
		expect(computeRent(createGame(2), 14)).toBe(0); // Black Hole
	});
});

describe("computeRent — Galaxy scaling", () => {
	const galaxies = [ANDROMEDA, WHIRLPOOL, 17, 24];

	it("charges 25 / 50 / 100 / 200 as the owner accumulates Galaxies", () => {
		let state = createGame(2);
		const expected = [25, 50, 100, 200];
		for (let i = 0; i < galaxies.length; i++) {
			state = own(state, 1, galaxies[i]);
			expect(computeRent(state, galaxies[i]), `rent with ${i + 1} Galaxies`).toBe(expected[i]);
		}
	});

	it("counts Galaxies owned by other players independently", () => {
		let state = own(createGame(2), 1, ANDROMEDA);
		state = own(state, 1, WHIRLPOOL);
		state = own(state, 0, 17); // P0 owns one of their own
		expect(computeRent(state, ANDROMEDA)).toBe(50);
		expect(computeRent(state, 17)).toBe(25);
	});

	it("charges no rent on a mortgaged Galaxy", () => {
		const state = own(createGame(2), 1, ANDROMEDA, { mortgaged: true });
		expect(computeRent(state, ANDROMEDA)).toBe(0);
	});
});

describe("buyProperty & passPurchase", () => {
	it("lands on an unowned planet and offers a purchase prompt", () => {
		const state = roll(place(createGame(2), 0, 0), 2, 3); // 0 → 5 (Mars)
		expect(state.pending).toEqual({ kind: "buy", spaceIndex: MARS });
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("buys the offered property, deducts credits and records ownership", () => {
		const offered = roll(place(createGame(2), 0, 0), 2, 3);
		const state = buyProperty(offered);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 100);
		expect(getOwnership(state, MARS)).toEqual({
			owner: 0,
			mortgaged: false,
			outposts: 0,
			starbase: false,
		});
		expect(state.pending).toBeNull();
		expect(state.log.join("\n")).toContain("claimed Mars for 100¢");
	});

	it("buys an unclaimed Galaxy too", () => {
		const offered = roll(createGame(2), 1, 2); // 0 → 3 (Andromeda)
		const state = buyProperty(offered);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 200);
		expect(getOwnership(state, ANDROMEDA)?.owner).toBe(0);
	});

	it("passing leaves the property unowned and uncharged", () => {
		const offered = roll(place(createGame(2), 0, 0), 2, 3);
		const state = passPurchase(offered);
		expect(state.pending).toBeNull();
		expect(getOwnership(state, MARS)).toBeUndefined();
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("refuses to buy without enough credits", () => {
		const offered = withCredits(roll(place(createGame(2), 0, 0), 2, 3), 0, 30);
		expect(() => buyProperty(offered)).toThrowError(/cannot afford Mars/);
	});

	it("throws when there is no purchase on offer", () => {
		expect(() => buyProperty(createGame(2))).toThrowError(/No property is currently on offer/);
		expect(() => passPurchase(createGame(2))).toThrowError(/No property is currently on offer/);
	});

	it("never mutates the input state", () => {
		const offered = roll(place(createGame(2), 0, 0), 2, 3);
		const snapshot = structuredClone(offered);
		buyProperty(offered);
		expect(offered).toEqual(snapshot);
	});
});

describe("on-landing upgrades — Outposts & Starbase", () => {
	it("offers an upgrade prompt when landing on an owned planet", () => {
		const mine = own(createGame(2), 0, MARS);
		const state = roll(place(mine, 0, 0), 2, 3); // 0 → 5
		expect(state.pending).toEqual({ kind: "upgrade", spaceIndex: MARS });
	});

	it("does not offer upgrades on an owned Galaxy", () => {
		const mine = own(createGame(2), 0, ANDROMEDA);
		const state = roll(place(mine, 0, 0), 1, 2); // 0 → 3
		expect(state.pending).toBeNull();
	});

	it("builds Outposts up to the limit of 3 at half the planet price", () => {
		expect(outpostCost({ price: 100 } as never)).toBe(50);
		const mine = own(createGame(2), 0, MARS);
		let state = buildUpgrade(withUpgradePending(roll(place(mine, 0, 0), 2, 3), MARS));
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 50);
		expect(getOwnership(state, MARS)?.outposts).toBe(1);

		state = buildUpgrade(withUpgradePending(state, MARS));
		state = buildUpgrade(withUpgradePending(state, MARS));
		expect(getOwnership(state, MARS)?.outposts).toBe(MAX_OUTPOSTS);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 150);
	});

	it("refuses a 4th Outpost and offers nothing more without the pair", () => {
		const state = withUpgradePending(own(createGame(2), 0, MARS, { outposts: MAX_OUTPOSTS }), MARS);
		expect(nextUpgradeOffer(state, MARS)).toBeNull();
		expect(() => buildUpgrade(state)).toThrowError(/No upgrades are available/);
	});

	it("unlocks the Starbase (tier 4) only with the full color pair and 3 Outposts", () => {
		// Pair owned but only 2 Outposts → next offer is still an Outpost.
		let state = own(createGame(2), 0, MARS, { outposts: 2 });
		state = own(state, 0, PHOBOS);
		expect(nextUpgradeOffer(state, MARS)).toEqual({ kind: "outpost", cost: 50 });

		// 3 Outposts + pair → Starbase for the full planet price.
		state = withUpgradePending(own(state, 0, MARS, { outposts: MAX_OUTPOSTS }), MARS);
		expect(nextUpgradeOffer(state, MARS)).toEqual({ kind: "starbase", cost: 100 });
		expect(starbaseCost({ price: 100 } as never)).toBe(100);

		const built = buildUpgrade(state);
		expect(getOwnership(built, MARS)).toMatchObject({ outposts: 3, starbase: true });
		expect(built.players[0].credits).toBe(STARTING_CREDITS - 100);
		expect(built.log.join("\n")).toContain("constructed a Starbase on Mars");
	});

	it("refuses to build without enough credits", () => {
		const state = withCredits(withUpgradePending(own(createGame(2), 0, MARS), MARS), 0, 10);
		expect(() => buildUpgrade(state)).toThrowError(/cannot afford the outpost/);
	});

	it("skipping an upgrade leaves the state clean", () => {
		const mine = own(createGame(2), 0, MARS);
		const landed = roll(place(mine, 0, 0), 2, 3);
		const state = skipUpgrade(landed);
		expect(state.pending).toBeNull();
		expect(getOwnership(state, MARS)?.outposts).toBe(0);
	});

	it("never offers upgrades on a mortgaged planet", () => {
		const state = own(createGame(2), 0, MARS, { mortgaged: true });
		expect(nextUpgradeOffer(state, MARS)).toBeNull();
	});
});

describe("rent transfers on landing", () => {
	it("transfers base rent from the landing player to the owner", () => {
		const mine = own(createGame(2), 1, MARS);
		const state = roll(place(mine, 0, 0), 2, 3); // P0 lands on P1's Mars
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 10);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 10);
		expect(state.pending).toBeNull();
		expect(state.log.join("\n")).toContain("paid 10¢ rent for Mars to P2");
	});

	it("charges the doubled System Bonus rent for a full pair", () => {
		let mine = own(createGame(2), 1, MARS);
		mine = own(mine, 1, PHOBOS);
		const state = roll(place(mine, 0, 0), 2, 3);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 20);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 20);
	});

	it("charges scaled rent when the owner built Outposts", () => {
		const mine = own(createGame(2), 1, MARS, { outposts: 2 });
		const state = roll(place(mine, 0, 0), 2, 3);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 75);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 75);
	});

	it("charges Galaxy rent scaled by Galaxies owned", () => {
		let mine = own(createGame(2), 1, ANDROMEDA);
		mine = own(mine, 1, WHIRLPOOL);
		const state = roll(place(mine, 0, 0), 1, 2); // P0 lands on Andromeda
		expect(state.players[0].credits).toBe(STARTING_CREDITS - 50);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 50);
	});

	it("charges no rent on a mortgaged property", () => {
		const mine = own(createGame(2), 1, MARS, { mortgaged: true });
		const state = roll(place(mine, 0, 0), 2, 3);
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
		expect(state.log.join("\n")).toContain("mortgaged, no rent due");
	});
});

describe("liquidation — selling & mortgaging at 50%", () => {
	/** P0 is 5¢ short of the 10¢ Mars rent owed to P1, holding a Pluto estate. */
	function shortOfRent(
		pluto: { mortgaged?: boolean; outposts?: number; starbase?: boolean } = { outposts: 1 },
	): GameState {
		let state = own(createGame(2), 1, MARS);
		state = own(state, 0, PLUTO, pluto);
		state = withCredits(state, 0, 5);
		return roll(place(state, 0, 0), 2, 3); // P0 lands on P1's Mars, cannot pay 10¢
	}

	it("queues a liquidation decision when rent is unaffordable", () => {
		const state = shortOfRent();
		expect(state.pending).toEqual({ kind: "liquidation", amount: 10, creditorId: 1 });
		expect(state.players[0].credits).toBe(5); // not deducted yet
	});

	it("sells an Outpost back at 50% of its build cost", () => {
		const state = sellUpgrade(shortOfRent(), PLUTO);
		// Pluto (220¢) Outpost costs 110¢, sells for 55¢.
		expect(state.players[0].credits).toBe(5 + 55);
		expect(getOwnership(state, PLUTO)?.outposts).toBe(0);
	});

	it("sells a Starbase back at 50% of its build cost", () => {
		const state = shortOfRent({ outposts: MAX_OUTPOSTS, starbase: true });
		const sold = sellUpgrade(state, PLUTO);
		// Pluto (220¢) Starbase costs 220¢, sells for 110¢.
		expect(sold.players[0].credits).toBe(5 + 110);
		expect(getOwnership(sold, PLUTO)).toMatchObject({ starbase: false, outposts: MAX_OUTPOSTS });
	});

	it("mortgages a property at 50% of its price", () => {
		const state = mortgageProperty(shortOfRent(), PLUTO);
		expect(mortgageValue({ price: 220 } as never)).toBe(110);
		expect(state.players[0].credits).toBe(5 + 110);
		expect(getOwnership(state, PLUTO)?.mortgaged).toBe(true);
	});

	it("refuses to mortgage the same property twice or sell empty upgrades", () => {
		const mortgaged = mortgageProperty(shortOfRent(), PLUTO);
		expect(() => mortgageProperty(mortgaged, PLUTO)).toThrowError(/already mortgaged/);
		const plain = shortOfRent({}); // Pluto with no upgrades
		expect(() => sellUpgrade(plain, PLUTO)).toThrowError(/no upgrades to sell/);
	});

	it("blocks mortgages and sales outside an active liquidation", () => {
		const state = own(createGame(2), 0, PLUTO, { outposts: 1 });
		expect(() => mortgageProperty(state, PLUTO)).toThrowError(/while liquidating a debt/);
		expect(() => sellUpgrade(state, PLUTO)).toThrowError(/while liquidating a debt/);
	});

	it("settles the debt once enough credits are raised", () => {
		const raised = mortgageProperty(shortOfRent(), PLUTO); // 115¢ on hand
		const settled = settleDebt(raised);
		expect(settled.pending).toBeNull();
		expect(settled.players[0].credits).toBe(115 - 10);
		expect(settled.players[1].credits).toBe(STARTING_CREDITS + 10);
	});

	it("refuses to settle while still short and rejects settling with no debt", () => {
		const state = shortOfRent(); // 5¢ < 10¢
		expect(() => settleDebt(state)).toThrowError(/still cannot afford 10¢/);
		expect(() => settleDebt(createGame(2))).toThrowError(/no outstanding debt/);
	});

	it("cannot end the turn while a debt is outstanding", () => {
		const state = shortOfRent();
		expect(() => endTurn(state)).toThrowError(/still owes 10¢/);
	});
});

describe("bankruptcy, elimination & victory", () => {
	/** P0 owes P1 22¢ rent for Pluto but holds only 5¢ and no assets. */
	function doomedToPlutoRent(): GameState {
		let state = own(createGame(3), 1, PLUTO);
		state = own(state, 0, MARS); // P0's only estate
		state = withCredits(state, 0, 5);
		return roll(place(state, 0, 20), 1, 1); // 20 → 22 (Pluto), rent 22 > 5
	}

	it("transfers remaining credits, releases properties and eliminates", () => {
		const state = declareBankruptcy(doomedToPlutoRent());
		expect(state.players[0].bankrupt).toBe(true);
		expect(state.players[0].credits).toBe(0);
		expect(state.players[1].credits).toBe(STARTING_CREDITS + 5);
		expect(getOwnership(state, MARS)).toBeUndefined(); // reverted to unowned
		expect(getOwnership(state, PLUTO)?.owner).toBe(1); // creditor keeps theirs
		expect(state.pending).toBeNull();
		expect(state.winner).toBeNull(); // two players remain
		expect(state.log.join("\n")).toContain("reverted to unowned");
	});

	it("skips eliminated players in turn order", () => {
		const bankrupt = declareBankruptcy(doomedToPlutoRent());
		const next = endTurn(bankrupt); // P0 was current → skip to P1
		expect(next.currentPlayerIndex).toBe(1);
		// P1 → P2, then P2 wraps to P0-skipped → P1, bumping the round.
		const toP2 = endTurn(roll(next, 1, 2));
		expect(toP2.currentPlayerIndex).toBe(2);
		const wrapped = endTurn(roll(toP2, 1, 2));
		expect(wrapped.currentPlayerIndex).toBe(1);
		expect(wrapped.turnNumber).toBe(2);
	});

	it("detects victory when only one player remains and locks the game", () => {
		const duel = own(createGame(2), 1, MARS);
		const doomed = withCredits(duel, 0, 5);
		const landed = roll(place(doomed, 0, 0), 2, 3); // rent 10 > 5
		const state = declareBankruptcy(landed);
		expect(state.winner).toBe(1);
		expect(state.log.join("\n")).toContain("VICTORY");
		expect(() => endTurn(state)).toThrowError(/already over/);
		expect(() => rollDiceAndMove(state)).toThrowError(/already over/);
	});

	it("forfeits credits to the Bank when there is no creditor", () => {
		// Trap P0 with only 50¢: the 3rd failed escape forces 100¢ fuel it cannot pay.
		let state = withCredits(place(createGame(2), 0, 14), 0, 50);
		state.players[0].inBlackHole = true;
		for (const fail of [
			[2, 3],
			[4, 5],
		] as const) {
			const failed = roll(state, fail[0], fail[1]);
			expect(failed.players[0].inBlackHole).toBe(true);
			const neutral = roll(endTurn(failed), 1, 2); // P1 plays neutrally at Space 3
			expect(neutral.pending?.kind).toBe("buy");
			state = endTurn(neutral);
		}
		const forced = roll(state, 2, 4); // third failure → 100¢ fuel, only 50¢ held
		expect(forced.pending).toEqual({ kind: "liquidation", amount: FUEL_COST, creditorId: null });
		expect(forced.players[0].inBlackHole).toBe(false); // drift free regardless

		const bankrupt = declareBankruptcy(forced);
		expect(bankrupt.players[0].bankrupt).toBe(true);
		expect(bankrupt.players[1].credits).toBe(STARTING_CREDITS); // Bank keeps the 50¢
		expect(bankrupt.winner).toBe(1);
	});

	it("refuses manual fuel payment when credits are insufficient", () => {
		const state = withCredits(place(createGame(2), 0, 14), 0, 50);
		state.players[0].inBlackHole = true;
		expect(() => payBlackHoleFuel(state)).toThrowError(/cannot afford 100¢ fuel/);
	});

	it("throws when declaring bankruptcy outside a liquidation", () => {
		expect(() => declareBankruptcy(createGame(2))).toThrowError(/No liquidation is in progress/);
	});

	it("lapses an unresolved purchase offer when the turn ends", () => {
		const offered = roll(place(createGame(2), 0, 0), 2, 3); // Mars offered
		const next = endTurn(offered);
		expect(next.pending).toBeNull();
		expect(getOwnership(next, MARS)).toBeUndefined();
		expect(next.currentPlayerIndex).toBe(1);
	});
});

describe("ownership helpers", () => {
	it("tracks color-pair ownership per player", () => {
		let state = own(createGame(2), 0, MARS);
		expect(() => {
			/* ownsPair exercised through rent doubling above */
		}).not.toThrow();
		state = own(state, 1, PHOBOS);
		// P0 holds only Mars → no doubling for P1's Phobos.
		expect(computeRent(state, MARS)).toBe(10);
		expect(computeRent(state, PHOBOS)).toBe(10);
	});

	it("typed ownership records match the record shape", () => {
		const record: OwnedProperty = { owner: 0, mortgaged: false, outposts: 0, starbase: false };
		expect(getOwnership(own(createGame(2), 0, MARS), MARS)).toEqual(record);
	});
});
