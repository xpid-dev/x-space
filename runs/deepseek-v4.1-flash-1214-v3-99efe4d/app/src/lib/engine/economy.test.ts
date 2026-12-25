import { describe, expect, it } from "vitest";
import { BOARD, getSpace, propertyGroupIndexes } from "./board";
import {
	buyProperty,
	galaxyRent,
	mortgageValue,
	ownedGalaxiesCount,
	ownsPair,
	propertyRent,
	rentForSpace,
	upgradeBlockReason,
	upgradeCost,
	upgradeSellValue,
} from "./economy";
import { createGame, rollDiceAndMove, STARTING_CREDITS } from "./game";
import type { DiceRoll, GameState, Ownership, Player, PropertySpace, UpgradeLevel } from "./types";

function own(ownerId: number, level: UpgradeLevel = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function stateWith(options: {
	ownership?: Record<number, Ownership>;
	players?: Partial<Player>[];
	currentPlayerIndex?: number;
}): GameState {
	const base = createGame(2);
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) => ({
			...player,
			...(options.players?.[index] ?? {}),
		})),
	};
}

function roll(state: GameState, dice: DiceRoll): GameState {
	return rollDiceAndMove(state, { dice });
}

function mercury(): PropertySpace {
	const space = getSpace(1);
	if (space.kind !== "property") throw new Error("Mercury must be a property");
	return space;
}

describe("economy helpers", () => {
	it("initializes an empty ownership ledger and economy fields", () => {
		const state = createGame(2);
		expect(state.ownership).toHaveLength(28);
		expect(state.ownership.every((entry) => entry === null)).toBe(true);
		expect(state.debt).toBeNull();
		expect(state.pendingPrompt).toBeNull();
		expect(state.winnerId).toBeNull();
		expect(state.lastEvent).toBeNull();
		for (const player of state.players) {
			expect(player.bankrupt).toBe(false);
		}
	});

	it("finds both property spaces for every color group", () => {
		const groups = new Set(
			BOARD.filter((space) => space.kind === "property").map((space) => space.colorGroup),
		);
		for (const group of groups) {
			const indexes = propertyGroupIndexes(group);
			expect(indexes).toHaveLength(2);
			for (const index of indexes) {
				expect(getSpace(index)).toMatchObject({ kind: "property", colorGroup: group });
			}
		}
	});

	it("detects complete color pairs for an owner", () => {
		const state = stateWith({ ownership: { 1: own(0), 2: own(0) } });
		expect(ownsPair(state, 0, "inner-rock")).toBe(true);
		expect(ownsPair(state, 1, "inner-rock")).toBe(false);
		const half = stateWith({ ownership: { 1: own(0) } });
		expect(ownsPair(half, 0, "inner-rock")).toBe(false);
	});

	it("uses fixed build costs, 50% sell-back, and 50% mortgage values", () => {
		expect(upgradeCost(mercury())).toBe(30);
		expect(upgradeSellValue(mercury())).toBe(15);
		expect(mortgageValue(mercury())).toBe(30);
		const moon = getSpace(27);
		if (moon.kind !== "property") throw new Error("The Moon must be a property");
		expect(upgradeCost(moon)).toBe(200);
		expect(upgradeSellValue(moon)).toBe(100);
		expect(mortgageValue(moon)).toBe(200);
		const andromeda = getSpace(3);
		if (andromeda.kind !== "galaxy") throw new Error("Andromeda must be a galaxy");
		expect(mortgageValue(andromeda)).toBe(90);
	});

	it("doubles the active rent tier for a complete pair", () => {
		const space = mercury();
		expect(propertyRent(space, 0, false)).toBe(10);
		expect(propertyRent(space, 0, true)).toBe(20);
		expect(propertyRent(space, 1, false)).toBe(30);
		expect(propertyRent(space, 1, true)).toBe(60);
		expect(propertyRent(space, 4, false)).toBe(250);
		expect(propertyRent(space, 4, true)).toBe(500);
	});

	it("scales galaxy rent across 1–4 owned galaxies and counts mortgaged ones", () => {
		const owned: Record<number, Ownership> = {
			3: own(0),
			10: own(0),
			17: own(0, 0, true),
			24: own(0),
		};
		const andromeda = getSpace(3);
		if (andromeda.kind !== "galaxy") throw new Error("Andromeda must be a galaxy");
		for (const count of [1, 2, 3, 4]) {
			const ownership = Object.fromEntries(
				Object.entries(owned)
					.slice(0, count)
					.map(([key, value]) => [Number(key), value]),
			);
			const state = stateWith({ ownership });
			expect(ownedGalaxiesCount(state, 0)).toBe(count);
			expect(rentForSpace(state, 3)).toBe(andromeda.rentByGalaxyCount[count - 1]);
			expect(galaxyRent(andromeda, count)).toBe(andromeda.rentByGalaxyCount[count - 1]);
		}
		const withMortgage = stateWith({ ownership: owned });
		expect(ownedGalaxiesCount(withMortgage, 0)).toBe(4);
		expect(rentForSpace(withMortgage, 17)).toBe(0);
		expect(rentForSpace(withMortgage, 3)).toBe(200);
	});

	it("returns zero rent for unowned and mortgaged properties", () => {
		expect(rentForSpace(createGame(2), 2)).toBe(0);
		const mortgaged = stateWith({
			ownership: { 1: own(0, 0, true), 2: own(0) },
		});
		expect(rentForSpace(mortgaged, 2)).toBe(24);
		expect(rentForSpace(mortgaged, 1)).toBe(0);
	});

	it("rejects out-of-range or invalid upgrade targets", () => {
		const state = stateWith({ ownership: { 3: own(0) } });
		expect(upgradeBlockReason(state, 3, 0)).toBe("not-property");
		expect(upgradeBlockReason(state, 2, 0)).toBe("not-owned");
	});
});

describe("landing prompts and purchases", () => {
	it("prompts an affordable unowned property and buys it", () => {
		const rolled = roll(stateWith({}), [1, 1]);
		expect(rolled.players[0].position).toBe(2);
		expect(rolled.phase).toBe("buy-decision");
		expect(rolled.pendingPrompt).toEqual({ spaceIndex: 2, playerId: 0 });
		expect(rolled.ownership[2]).toBeNull();
		const bought = buyProperty(rolled, true);
		expect(bought.phase).toBe("awaiting-end-turn");
		expect(bought.pendingPrompt).toBeNull();
		expect(bought.ownership[2]).toEqual({ ownerId: 0, level: 0, mortgaged: false });
		expect(bought.players[0].credits).toBe(STARTING_CREDITS - 60);
		expect(bought.lastEvent).toEqual({ type: "buy", playerId: 0, spaceIndex: 2, price: 60 });
		expect(bought.lastMove).toBe(rolled.lastMove);
	});

	it("prompts and buys a galaxy as well", () => {
		const rolled = roll(stateWith({}), [1, 2]);
		expect(rolled.players[0].position).toBe(3);
		expect(rolled.phase).toBe("buy-decision");
		const bought = buyProperty(rolled, true);
		expect(bought.ownership[3]).toEqual({ ownerId: 0, level: 0, mortgaged: false });
		expect(bought.players[0].credits).toBe(STARTING_CREDITS - 180);
	});

	it("passes a purchase into an auction without taking ownership", () => {
		const rolled = roll(stateWith({}), [1, 1]);
		const passed = buyProperty(rolled, false);
		expect(passed.phase).toBe("auction");
		expect(passed.pendingAuction).toMatchObject({
			spaceIndex: 2,
			triggerPlayerId: 0,
			bidderIds: [1],
			currentBidderId: 1,
		});
		expect(passed.ownership[2]).toBeNull();
		expect(passed.players[0].credits).toBe(STARTING_CREDITS);
		expect(passed.lastEvent).toEqual({ type: "pass", playerId: 0, spaceIndex: 2 });
	});

	it("starts an auction without prompt or debt when an unowned space is unaffordable", () => {
		const state = stateWith({ players: [{ credits: 10 }] });
		const rolled = roll(state, [1, 1]);
		expect(rolled.players[0].position).toBe(2);
		expect(rolled.phase).toBe("auction");
		expect(rolled.pendingPrompt).toBeNull();
		expect(rolled.debt).toBeNull();
		expect(rolled.players[0].credits).toBe(10);
		expect(rolled.pendingAuction).toMatchObject({
			spaceIndex: 2,
			triggerPlayerId: 0,
			bidderIds: [1],
		});
	});

	it("rejects purchases when credits are insufficient or phase is wrong", () => {
		const rolled = roll(stateWith({}), [1, 1]);
		const poor: GameState = {
			...rolled,
			players: rolled.players.map((player, index) =>
				index === 0 ? { ...player, credits: 10 } : player,
			),
		};
		expect(buyProperty(poor, true)).toBe(poor);
		const idle = stateWith({});
		expect(buyProperty(idle, true)).toBe(idle);
		expect(buyProperty(idle, false)).toBe(idle);
	});
});

describe("automatic rent transfers", () => {
	it("transfers base rent from a landing player to the owner", () => {
		const state = stateWith({
			ownership: { 2: own(0) },
			players: [{ credits: 1000 }, { credits: 1500 }],
			currentPlayerIndex: 1,
		});
		const rolled = roll(state, [1, 1]);
		expect(rolled.players[1].position).toBe(2);
		expect(rolled.players[1].credits).toBe(1488);
		expect(rolled.players[0].credits).toBe(1012);
		expect(rolled.phase).toBe("awaiting-end-turn");
		expect(rolled.lastEvent).toEqual({
			type: "rent",
			payerId: 1,
			ownerId: 0,
			spaceIndex: 2,
			amount: 12,
			systemBonus: false,
			galaxyCount: null,
		});
	});

	it("applies the System Bonus and upgrade tier to rent", () => {
		const pairState = stateWith({
			ownership: { 1: own(0), 2: own(0, 2) },
			currentPlayerIndex: 1,
		});
		const rolled = roll(pairState, [1, 1]);
		// Venus tier 2 is 100; the Inner Rock pair doubles it to 200.
		expect(rolled.players[1].credits).toBe(STARTING_CREDITS - 200);
		expect(rolled.players[0].credits).toBe(STARTING_CREDITS + 200);
		expect(rolled.lastEvent).toMatchObject({ type: "rent", amount: 200, systemBonus: true });
	});

	it("charges scaled galaxy rent based on the owner's holdings", () => {
		const state = stateWith({
			ownership: { 3: own(0), 10: own(0), 17: own(0) },
			currentPlayerIndex: 1,
		});
		const rolled = roll(state, [1, 2]);
		expect(rolled.players[1].position).toBe(3);
		expect(rolled.players[1].credits).toBe(STARTING_CREDITS - 100);
		expect(rolled.players[0].credits).toBe(STARTING_CREDITS + 100);
		expect(rolled.lastEvent).toMatchObject({ type: "rent", galaxyCount: 3, amount: 100 });
	});

	it("charges zero rent on a mortgaged property", () => {
		const state = stateWith({
			ownership: { 2: own(0, 0, true) },
			currentPlayerIndex: 1,
		});
		const rolled = roll(state, [1, 1]);
		expect(rolled.players[1].credits).toBe(STARTING_CREDITS);
		expect(rolled.players[0].credits).toBe(STARTING_CREDITS);
		expect(rolled.phase).toBe("awaiting-end-turn");
		expect(rolled.lastEvent).toBeNull();
	});

	it("enters liquidation with the full debt when rent cannot be paid", () => {
		const state = stateWith({
			ownership: { 2: own(0) },
			players: [{ credits: 1000 }, { credits: 10 }],
			currentPlayerIndex: 1,
		});
		const rolled = roll(state, [1, 1]);
		expect(rolled.phase).toBe("liquidation");
		expect(rolled.debt).toEqual({ amount: 12, creditorId: 0, reason: "rent" });
		expect(rolled.players[1].credits).toBe(10);
		expect(rolled.players[0].credits).toBe(1000);
		expect(rolled.lastMove?.to).toBe(2);
		expect(rolled.lastEvent).toMatchObject({ type: "debt", amount: 12, creditorId: 0 });
	});
});
