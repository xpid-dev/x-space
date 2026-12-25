import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { buyProperty, upgradeSellValue } from "./economy";
import { createGame, resolveBlackHole, rollDiceAndMove, STARTING_CREDITS } from "./game";
import { mortgageProperty, sellUpgrade, settleDebtIfCovered } from "./liquidation";
import type { GameState, Ownership, PendingDebt, UpgradeLevel } from "./types";

function own(ownerId: number, level: UpgradeLevel = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function liquidationState(options: {
	playerCount?: 2 | 3 | 4;
	credits?: number;
	debt?: PendingDebt;
	ownership?: Record<number, Ownership>;
	currentPlayerIndex?: number;
}): GameState {
	const base = createGame(options.playerCount ?? 2);
	const debt = options.debt ?? { amount: 100, creditorId: 1, reason: "rent" as const };
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: "liquidation",
		debt,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) =>
			index === (options.currentPlayerIndex ?? 0)
				? { ...player, credits: options.credits ?? 0 }
				: player,
		),
	};
}

function roll(state: GameState, dice: readonly [number, number]): GameState {
	return rollDiceAndMove(state, { dice });
}

describe("selling upgrades during liquidation", () => {
	it("sells one level for 50% of build cost and keeps liquidating if short", () => {
		const state = liquidationState({
			credits: 20,
			debt: { amount: 100, creditorId: 1, reason: "rent" },
			ownership: { 2: own(0, 2), 1: own(0) },
		});
		const next = sellUpgrade(state, 2);
		expect(next.phase).toBe("liquidation");
		expect(next.debt).toEqual(state.debt);
		expect(next.ownership[2]?.level).toBe(1);
		const venus = getSpace(2);
		if (venus.kind !== "property") throw new Error("Venus must be a property");
		expect(next.players[0].credits).toBe(20 + upgradeSellValue(venus));
		expect(next.players[1].credits).toBe(STARTING_CREDITS);
		expect(next.lastEvent).toMatchObject({ type: "sell-upgrade", soldLevel: 2, amount: 15 });
	});

	it("auto-settles and transfers to the creditor once covered", () => {
		const state = liquidationState({
			credits: 20,
			debt: { amount: 30, creditorId: 1, reason: "rent" },
			ownership: { 2: own(0, 2) },
		});
		const next = sellUpgrade(state, 2);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.debt).toBeNull();
		expect(next.ownership[2]?.level).toBe(1);
		expect(next.players[0].credits).toBe(20 + 15 - 30);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 30);
		expect(next.lastEvent).toMatchObject({ type: "sell-upgrade", amount: 15 });
	});

	it("rejects sales outside liquidation, from other owners, or without upgrades", () => {
		const active = createGame(2);
		expect(sellUpgrade(active, 2)).toBe(active);

		const otherOwner = liquidationState({ ownership: { 2: own(1, 2) } });
		expect(sellUpgrade(otherOwner, 2)).toBe(otherOwner);

		const bare = liquidationState({ ownership: { 2: own(0, 0) } });
		expect(sellUpgrade(bare, 2)).toBe(bare);

		const galaxy = liquidationState({ ownership: { 3: own(0, 0) } });
		expect(sellUpgrade(galaxy, 3)).toBe(galaxy);

		const mortgaged = liquidationState({ ownership: { 2: own(0, 2, true) } });
		expect(sellUpgrade(mortgaged, 2)).toBe(mortgaged);
	});
});

describe("mortgaging during liquidation", () => {
	it("mortgages a bare property for 50% of price", () => {
		const state = liquidationState({
			credits: 20,
			ownership: { 2: own(0, 0), 3: own(0, 0) },
		});
		const next = mortgageProperty(state, 2);
		expect(next.phase).toBe("liquidation");
		expect(next.ownership[2]).toMatchObject({ ownerId: 0, mortgaged: true });
		expect(next.players[0].credits).toBe(20 + 30);
		expect(next.lastEvent).toEqual({
			type: "mortgage",
			playerId: 0,
			spaceIndex: 2,
			amount: 30,
		});
	});

	it("allows mortgaging a galaxy and auto-settles covered debt", () => {
		const state = liquidationState({
			credits: 20,
			debt: { amount: 30, creditorId: 1, reason: "rent" },
			ownership: { 3: own(0, 0) },
		});
		const next = mortgageProperty(state, 3);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.debt).toBeNull();
		expect(next.ownership[3]?.mortgaged).toBe(true);
		expect(next.players[0].credits).toBe(20 + 90 - 30);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 30);
		expect(next.lastEvent).toMatchObject({ type: "mortgage", amount: 90 });
	});

	it("refuses mortgaging upgraded, already-mortgaged, or unowned spaces", () => {
		const upgraded = liquidationState({ ownership: { 2: own(0, 1) } });
		expect(mortgageProperty(upgraded, 2)).toBe(upgraded);
		const mortgaged = liquidationState({ ownership: { 2: own(0, 0, true) } });
		expect(mortgageProperty(mortgaged, 2)).toBe(mortgaged);
		const unowned = liquidationState({});
		expect(mortgageProperty(unowned, 2)).toBe(unowned);
		const corner = liquidationState({});
		expect(mortgageProperty(corner, 0)).toBe(corner);
	});
});

describe("debt settlement helper", () => {
	it("transfers full debt to a creditor when credits cover it", () => {
		const state = liquidationState({
			credits: 75,
			debt: { amount: 40, creditorId: 1, reason: "rent" },
		});
		const next = settleDebtIfCovered(state);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.debt).toBeNull();
		expect(next.players[0].credits).toBe(35);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 40);
		expect(next.lastEvent).toEqual({
			type: "debt-settled",
			playerId: 0,
			amount: 40,
			creditorId: 1,
		});
	});

	it("sinks debt with a null creditor and ignores insufficient credits", () => {
		const bank = liquidationState({
			credits: 75,
			debt: { amount: 40, creditorId: null, reason: "fuel" },
		});
		const settled = settleDebtIfCovered(bank);
		expect(settled.players[0].credits).toBe(35);
		expect(settled.players[1].credits).toBe(STARTING_CREDITS);

		const short = liquidationState({
			credits: 10,
			debt: { amount: 40, creditorId: 1, reason: "rent" },
		});
		expect(settleDebtIfCovered(short)).toBe(short);
		const idle = createGame(2);
		expect(settleDebtIfCovered(idle)).toBe(idle);
	});
});

describe("liquidation guards through gameplay", () => {
	it("does not allow non-liquidation actions to mutate purchases", () => {
		const state = createGame(2);
		const rolled = roll(state, [1, 1]);
		expect(rolled.phase).toBe("buy-decision");
		expect(buyProperty(rolled, true).ownership[2]?.ownerId).toBe(0);
		expect(resolveBlackHole(rolled, "stay")).toBe(rolled);
	});
});
