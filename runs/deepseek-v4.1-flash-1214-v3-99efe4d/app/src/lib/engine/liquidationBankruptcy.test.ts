import { describe, expect, it } from "vitest";
import { buyProperty, upgradeProperty } from "./economy";
import { createGame, endTurn, resolveBlackHole, rollDiceAndMove, STARTING_CREDITS } from "./game";
import {
	declareBankruptcy,
	mortgageProperty,
	sellUpgrade,
	settleDebtIfCovered,
} from "./liquidation";
import { settleAuction } from "./testSupport";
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

describe("bankruptcy and victory", () => {
	it("eliminates a 3-player debtor, releases assets, and advances to the next active player", () => {
		const state = liquidationState({
			playerCount: 3,
			credits: 20,
			debt: { amount: 100, creditorId: 1, reason: "rent" },
			ownership: { 2: own(0), 3: own(0), 6: own(1) },
		});
		const next = declareBankruptcy(state);
		expect(next.phase).toBe("awaiting-roll");
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.winnerId).toBeNull();
		expect(next.players[0]).toMatchObject({ credits: 0, active: false, bankrupt: true });
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 20);
		expect(next.ownership[2]).toBeNull();
		expect(next.ownership[3]).toBeNull();
		expect(next.ownership[6]).toEqual(own(1));
		expect(next.debt).toBeNull();
		expect(next.lastMove).toBeNull();
		expect(next.lastEvent).toMatchObject({
			type: "bankrupt",
			playerId: 0,
			transferred: 20,
			winnerId: null,
		});

		const afterP2 = endTurn({ ...next, phase: "awaiting-end-turn" });
		expect(afterP2.currentPlayerIndex).toBe(2);
		const afterP3 = endTurn({ ...afterP2, phase: "awaiting-end-turn" });
		expect(afterP3.currentPlayerIndex).toBe(1);
	});

	it("declares victory when one active player remains and freezes all actions", () => {
		const state = liquidationState({
			credits: 20,
			debt: { amount: 100, creditorId: 1, reason: "rent" },
			ownership: { 2: own(0), 6: own(1) },
		});
		const next = declareBankruptcy(state);
		expect(next.phase).toBe("game-over");
		expect(next.winnerId).toBe(1);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[0]).toMatchObject({ active: false, bankrupt: true, credits: 0 });
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 20);
		expect(next.ownership[2]).toBeNull();
		expect(next.ownership[6]).toEqual(own(1));
		expect(next.lastEvent).toMatchObject({
			type: "bankrupt",
			winnerId: 1,
			transferred: 20,
		});

		expect(declareBankruptcy(next)).toBe(next);
		expect(rollDiceAndMove(next, { dice: [1, 1] })).toBe(next);
		expect(endTurn(next)).toBe(next);
		expect(resolveBlackHole(next, "stay")).toBe(next);
		expect(buyProperty(next, true)).toBe(next);
		expect(upgradeProperty(next, true)).toBe(next);
		expect(sellUpgrade(next, 2)).toBe(next);
		expect(mortgageProperty(next, 2)).toBe(next);
		expect(settleDebtIfCovered(next)).toBe(next);
	});

	it("settles an unaffordable auto-fuel fee through liquidation before landing rent", () => {
		const base = createGame(2);
		const state: GameState = {
			...base,
			phase: "awaiting-roll",
			ownership: base.ownership.map((entry, index) =>
				index === 2 ? own(0) : index === 17 ? own(1) : entry,
			),
			players: base.players.map((player, index) =>
				index === 0
					? {
							...player,
							position: 14,
							credits: 20,
							inBlackHole: true,
							blackHoleTurns: 2,
						}
					: player,
			),
		};
		const fuelDebt = roll(state, [1, 2]);
		expect(fuelDebt.phase).toBe("liquidation");
		expect(fuelDebt.debt).toEqual({
			amount: 50,
			creditorId: null,
			reason: "fuel",
			escape: "auto-fuel",
		});
		expect(fuelDebt.players[0]).toMatchObject({ credits: 20, position: 14, inBlackHole: true });

		const next = mortgageProperty(fuelDebt, 2);
		expect(next.players[0].credits).toBe(0);
		expect(next.players[0].position).toBe(17);
		expect(next.players[0].inBlackHole).toBe(false);
		expect(next.lastMove?.escapedBlackHole).toBe("auto-fuel");
		expect(next.phase).toBe("liquidation");
		expect(next.debt).toEqual({ amount: 35, creditorId: 1, reason: "rent" });
		expect(next.players[1].credits).toBe(STARTING_CREDITS);
	});

	it("settles a manual fuel fee via upgrade sales and resumes the pending launch", () => {
		const base = createGame(2);
		const state: GameState = {
			...base,
			ownership: base.ownership.map((entry, index) => (index === 2 ? own(0, 3) : entry)),
			players: base.players.map((player, index) =>
				index === 0
					? {
							...player,
							position: 14,
							credits: 10,
							inBlackHole: true,
						}
					: player,
			),
		};
		const choice = resolveBlackHole(roll(state, [1, 2]), "pay");
		expect(choice.phase).toBe("liquidation");
		expect(choice.debt).toEqual({
			amount: 50,
			creditorId: null,
			reason: "fuel",
			escape: "fuel",
		});

		let next = sellUpgrade(choice, 2);
		expect(next.phase).toBe("liquidation");
		expect(next.players[0].credits).toBe(25);
		next = sellUpgrade(next, 2);
		expect(next.phase).toBe("liquidation");
		expect(next.players[0].credits).toBe(40);
		next = sellUpgrade(next, 2);
		expect(next.phase).toBe("auction");
		next = settleAuction(next);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.players[0]).toMatchObject({
			credits: 5,
			position: 17,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(next.lastMove).toMatchObject({ from: 14, to: 17, escapedBlackHole: "fuel" });
		expect(next.pendingRoll).toBeNull();
		expect(next.debt).toBeNull();
	});

	it("eliminates an auto-fuel debtor who cannot pay and advances to the next commander", () => {
		const base = createGame(3);
		const state: GameState = {
			...base,
			ownership: base.ownership.map((entry, index) => (index === 2 ? own(0) : entry)),
			players: base.players.map((player, index) =>
				index === 0
					? {
							...player,
							position: 14,
							credits: 10,
							inBlackHole: true,
							blackHoleTurns: 2,
						}
					: player,
			),
		};
		const debt = roll(state, [1, 2]);
		expect(debt.debt).toMatchObject({ amount: 50, reason: "fuel", creditorId: null });
		const next = declareBankruptcy(debt);
		expect(next.phase).toBe("awaiting-roll");
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.winnerId).toBeNull();
		expect(next.players[0]).toMatchObject({
			credits: 0,
			active: false,
			bankrupt: true,
			inBlackHole: false,
		});
		expect(next.ownership[2]).toBeNull();
		expect(next.debt).toBeNull();
		expect(next.pendingRoll).toBeNull();
		expect(next.lastRoll).toBeNull();
		expect(next.lastEvent).toMatchObject({
			type: "bankrupt",
			playerId: 0,
			creditorId: null,
			transferred: 10,
		});
	});

	it("settles debt after a 4-player bankruptcy and keeps the game running", () => {
		const state = liquidationState({
			playerCount: 4,
			credits: 5,
			debt: { amount: 40, creditorId: 2, reason: "rent" },
		});
		const next = declareBankruptcy(state);
		expect(next.phase).toBe("awaiting-roll");
		expect(next.winnerId).toBeNull();
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[2].credits).toBe(STARTING_CREDITS + 5);
		expect(next.players[0].bankrupt).toBe(true);
	});
});
