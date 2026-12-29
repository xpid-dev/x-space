import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { releaseAssets, rentTable } from "./economy";
import {
	buildUpgrade,
	buyProperty,
	calculateRent,
	cancelUpgrade,
	canDeclareBankruptcy,
	createGame,
	declareBankruptcy,
	dropAuction,
	endTurn,
	mortgageProperty,
	passPurchase,
	payDebt,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
} from "./game";
import { upgradeCost, upgradeResaleValue } from "./rules";
import type { AssetTier, GameState, PlayerCount } from "./types";
import { assertGameState } from "./validation";

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	tier: AssetTier = 0,
): GameState {
	return {
		...state,
		assets: state.assets.map((asset) =>
			asset.spaceIndex === spaceIndex ? { ...asset, ownerId, tier, mortgaged: false } : asset,
		),
	};
}

function credits(state: GameState, playerId: number, amount: number): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === playerId ? { ...player, credits: amount } : player,
		),
	};
}

function at(state: GameState, playerId: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === playerId
				? { ...player, position, inBlackHole: position === 14, blackHoleTurns: 0 }
				: player,
		),
	};
}

function upgradePhase(state: GameState, spaceIndex: number, targetTier: AssetTier): GameState {
	return {
		...state,
		phase: { status: "upgrade", dice: [1, 1], spaceIndex, targetTier },
	};
}

function insolventLiquidation(playerCount: PlayerCount): GameState {
	let state = createGame(playerCount);
	for (const index of [3, 10, 17, 24]) state = own(state, index, 1);
	state = own(state, 2, 1);
	state = own(state, 5, 0, 2);
	state = own(state, 6, 0);
	state = credits(at(state, 0, 22), 0, 0);
	return rollDiceAndMove(state, [1, 1]);
}

describe("purchasing and rent", () => {
	it("buys an unowned asset once and passes without charging", () => {
		let state = at(createGame(2), 0, 0);
		state = rollDiceAndMove(state, [1, 1]);
		expect(state.phase).toMatchObject({ status: "purchase", spaceIndex: 2 });
		const bought = buyProperty(state);
		expect(bought.assets.find((asset) => asset.spaceIndex === 2)).toMatchObject({
			ownerId: 0,
			tier: 0,
		});
		expect(bought.players[0].credits).toBe(1440);
		expect(() => buyProperty(bought)).toThrow("No purchase");

		state = at(createGame(2), 0, 0);
		let passed = passPurchase(rollDiceAndMove(state, [1, 1]));
		while (passed.phase.status === "auction") passed = dropAuction(passed);
		expect(passed.phase.status).toBe("awaiting-end");
		expect(passed.players[0].credits).toBe(1500);
		expect(passed.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBeNull();
	});

	it("transfers base rent and doubles it for a full color pair", () => {
		let state = own(createGame(2), 2, 1);
		state = at(state, 0, 0);
		const base = rollDiceAndMove(state, [1, 1]);
		expect(base.players[0].credits).toBe(1496);
		expect(base.players[1].credits).toBe(1504);

		state = own(state, 1, 1);
		expect(calculateRent(state, 2)).toBe(8);
		const pair = rollDiceAndMove(at(state, 0, 0), [1, 1]);
		expect(pair.players[0].credits).toBe(1492);
		expect(pair.players[1].credits).toBe(1508);
	});

	it("scales property rent by tier and Galaxy rent by owned Galaxy count", () => {
		let state = own(createGame(2), 1, 1, 3);
		expect(calculateRent(state, 1)).toBe(16);
		state = own(state, 2, 1, 3);
		expect(calculateRent(state, 1)).toBe(32);

		for (let count = 1; count <= 4; count += 1) {
			let galaxyState = createGame(2);
			for (const index of [3, 10, 17, 24].slice(0, count)) {
				galaxyState = own(galaxyState, index, 1);
			}
			expect(calculateRent(galaxyState, 3)).toBe(BOARD[3].rentTiers[count - 1]);
		}
	});

	it("uses canonical pair and escalation rules for inspector rent rows", () => {
		let state = own(createGame(2), 1, 1);
		state = own(state, 2, 1);
		expect(rentTable(state, 1)[0]).toMatchObject({ baseRent: 4, escalatedRent: 8 });
		expect(rentTable(state, 1)[3]).toMatchObject({ baseRent: 16, escalatedRent: 32 });
		expect(rentTable({ ...state, round: 3 }, 1)[0]).toMatchObject({
			baseRent: 4,
			escalatedRent: 16,
		});
	});

	it("rejects malformed rent table tiers before ownership branches", () => {
		const base = createGame(2);
		for (const [spaceIndex, ownerId, mortgaged] of [
			[2, null, false],
			[2, 0, true],
			[3, 0, false],
		] as const) {
			const state: GameState = {
				...base,
				assets: base.assets.map((asset) =>
					asset.spaceIndex === spaceIndex
						? { ...asset, ownerId, tier: 99 as AssetTier, mortgaged }
						: asset,
				),
			};
			expect(() => rentTable(state, spaceIndex)).toThrow(
				"Asset tier must be a canonical asset tier",
			);
		}
	});

	it("applies the documented Deep Space Escalation without changing base rent tables", () => {
		const state = own(createGame(2), 2, 1);
		expect(calculateRent({ ...state, round: 2 }, 2)).toBe(4);
		expect(calculateRent({ ...state, round: 3 }, 2)).toBe(8);
		expect(calculateRent({ ...state, round: 4 }, 2)).toBe(12);
		expect(BOARD[2].rentTiers[0]).toBe(4);
	});

	it("opens liquidation instead of transferring an unaffordable rent", () => {
		let state = own(createGame(2), 2, 1);
		state = credits(at(state, 0, 0), 0, 3);
		const landed = rollDiceAndMove(state, [1, 1]);
		expect(landed.phase).toMatchObject({
			status: "liquidation",
			debt: 4,
			creditorId: 1,
			continuation: { kind: "end-turn" },
		});
		expect(landed.players[0].credits).toBe(3);
		expect(landed.players[1].credits).toBe(1500);
	});
});

describe("on-landing upgrades", () => {
	it("offers an upgrade only on the owner's landing and builds three Outposts", () => {
		let state = own(createGame(2), 2, 0);
		state = at(state, 0, 0);
		const landed = rollDiceAndMove(state, [1, 1]);
		expect(landed.phase).toMatchObject({ status: "upgrade", targetTier: 1 });
		state = buildUpgrade(landed);
		expect(state.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(1);
		for (const targetTier of [2, 3] as const) {
			state = buildUpgrade(upgradePhase(state, 2, targetTier));
		}
		expect(state.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(3);
		expect(() => buildUpgrade(upgradePhase(state, 2, 4))).toThrow();
	});

	it("requires the color pair for Starbase and skips without charging", () => {
		let state = own(createGame(2), 2, 0, 3);
		state = at(state, 0, 0);
		expect(rollDiceAndMove(state, [1, 1]).phase.status).toBe("awaiting-end");
		state = own(state, 1, 0, 3);
		const landed = rollDiceAndMove(state, [1, 1]);
		expect(landed.phase).toMatchObject({ status: "upgrade", targetTier: 4 });
		const skipped = skipUpgrade(landed);
		expect(skipped.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(3);
		const built = buildUpgrade(landed);
		expect(built.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(4);
		expect(built.players[0].credits).toBe(1500 - upgradeCost(60));
	});

	it("allows unrelated pair assets to fund a pending Starbase", () => {
		let state = own(createGame(2), 2, 0, 3);
		state = own(state, 1, 0, 1);
		state = own(state, 5, 0);
		state = credits(at(state, 0, 0), 0, 0);
		const liquidated = buildUpgrade(rollDiceAndMove(state, [1, 1]));
		expect(liquidated.phase).toMatchObject({
			status: "liquidation",
			continuation: { kind: "upgrade", targetTier: 4 },
		});
		const sold = sellUpgrade(liquidated, 1);
		const paid = payDebt(mortgageProperty(sold, 5));
		expect(paid.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(4);
	});

	it("uses liquidation to finish an upgrade exactly once", () => {
		let state = own(createGame(2), 2, 0);
		state = own(state, 1, 0, 1);
		state = own(state, 5, 0);
		state = credits(at(state, 0, 0), 0, 0);
		const landed = rollDiceAndMove(state, [1, 1]);
		const liquidated = buildUpgrade(landed);
		expect(liquidated.phase).toMatchObject({
			status: "liquidation",
			debt: upgradeCost(60),
			continuation: { kind: "upgrade", targetTier: 1 },
		});
		expect(() => sellUpgrade(liquidated, 2)).toThrow("pending upgrade");
		const sold = sellUpgrade(liquidated, 1);
		const mortgaged = mortgageProperty(sold, 5);
		const paid = payDebt(mortgaged);
		expect(paid.phase.status).toBe("awaiting-end");
		expect(paid.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(1);
		expect(paid.assets.find((asset) => asset.spaceIndex === 1)?.tier).toBe(0);
	});

	it("cancels an unaffordable pending upgrade without charging or declaring bankruptcy", () => {
		let state = own(createGame(2), 2, 0, 1);
		state = credits(at(state, 0, 0), 0, 0);
		const liquidated = buildUpgrade(rollDiceAndMove(state, [1, 1]));
		expect(liquidated.phase).toMatchObject({
			status: "liquidation",
			continuation: { kind: "upgrade", targetTier: 2 },
		});
		expect(canDeclareBankruptcy(liquidated)).toBe(false);
		expect(() => declareBankruptcy(liquidated)).toThrow("Cancel the pending upgrade");

		const canceled = cancelUpgrade(liquidated);
		expect(canceled.phase.status).toBe("awaiting-end");
		expect(canceled.players[0].credits).toBe(0);
		expect(canceled.assets.find((asset) => asset.spaceIndex === 2)?.tier).toBe(1);
		expect(endTurn(canceled).currentPlayerIndex).toBe(1);
	});
});

describe("liquidation, elimination, and Victory", () => {
	it("rejects malformed rent and upgrade liquidation financial terms", () => {
		let rent = own(createGame(3), 2, 1);
		rent = credits(at(rent, 0, 0), 0, 3);
		const rentDebt = rollDiceAndMove(rent, [1, 1]);
		if (rentDebt.phase.status !== "liquidation") throw new Error("Expected rent liquidation");
		expect(() => assertGameState(rentDebt)).not.toThrow();
		const rentPhase = rentDebt.phase;
		expect(() =>
			assertGameState({
				...rentDebt,
				phase: { ...rentPhase, debt: rentPhase.debt + 1 },
			}),
		).toThrow(/rent debt/);
		expect(() =>
			assertGameState({
				...rentDebt,
				phase: { ...rentPhase, creditorId: 2 },
			}),
		).toThrow(/rent debt/);

		let upgrade = own(createGame(2), 2, 0);
		upgrade = credits(at(upgrade, 0, 0), 0, 0);
		const upgradeDebt = buildUpgrade(rollDiceAndMove(upgrade, [1, 1]));
		if (upgradeDebt.phase.status !== "liquidation") throw new Error("Expected upgrade liquidation");
		expect(() => assertGameState(upgradeDebt)).not.toThrow();
		const upgradePhase = upgradeDebt.phase;
		expect(() =>
			assertGameState({
				...upgradeDebt,
				phase: { ...upgradePhase, debt: upgradePhase.debt + 1 },
			}),
		).toThrow(/upgrade debt/);
		expect(() =>
			assertGameState({
				...upgradeDebt,
				phase: { ...upgradePhase, creditorId: 1 },
			}),
		).toThrow(/upgrade debt/);
	});

	it("rejects bankruptcy while cash or legal liquidation can settle the debt", () => {
		let state = own(createGame(2), 2, 1);
		state = own(state, 6, 0);
		state = credits(at(state, 0, 0), 0, 0);
		const liquidated = rollDiceAndMove(state, [1, 1]);
		expect(canDeclareBankruptcy(liquidated)).toBe(false);
		expect(() => declareBankruptcy(liquidated)).toThrow("still be settled");

		const mortgaged = mortgageProperty(liquidated, 6);
		expect(mortgaged.players[0].credits).toBe(50);
		expect(canDeclareBankruptcy(mortgaged)).toBe(false);
		expect(() => declareBankruptcy(mortgaged)).toThrow("still be settled");
	});

	it("sells upgrades at half value and mortgages unupgraded assets", () => {
		let state = own(createGame(2), 2, 1);
		state = own(state, 5, 0, 2);
		state = own(state, 6, 0);
		state = credits(at(state, 0, 0), 0, 0);
		const liquidated = rollDiceAndMove(state, [1, 1]);
		const sold = sellUpgrade(liquidated, 5);
		expect(sold.players[0].credits).toBe(upgradeResaleValue(100));
		expect(sold.assets.find((asset) => asset.spaceIndex === 5)?.tier).toBe(1);
		const mortgaged = mortgageProperty(sold, 6);
		expect(mortgaged.players[0].credits).toBe(upgradeResaleValue(100) + 50);
		expect(mortgaged.assets.find((asset) => asset.spaceIndex === 6)?.mortgaged).toBe(true);
		const paid = payDebt(mortgaged);
		expect(paid.players[0].credits).toBe(upgradeResaleValue(100) + 50 - 4);
		expect(paid.players[1].credits).toBe(1504);
	});

	it("cleans up bankrupt assets, skips eliminated players, and declares Victory", () => {
		const liquidated = insolventLiquidation(3);
		expect(canDeclareBankruptcy(liquidated)).toBe(true);
		const bankrupt = declareBankruptcy(liquidated);
		expect(bankrupt.assets).toEqual(releaseAssets(liquidated, 0));
		expect(bankrupt.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(bankrupt.currentPlayerIndex).toBe(1);
		expect(bankrupt.phase.status).toBe("awaiting-roll");
		for (const index of [5, 6]) {
			expect(bankrupt.assets.find((asset) => asset.spaceIndex === index)).toMatchObject({
				ownerId: null,
				tier: 0,
				mortgaged: false,
			});
		}

		const victory = declareBankruptcy(insolventLiquidation(2));
		expect(victory.phase).toEqual({ status: "victory", winnerId: 1, reason: "elimination" });
		expect(victory.currentPlayerIndex).toBe(1);
		expect(() => endTurn(victory)).toThrow("already over");
		expect(() => rollDiceAndMove(victory, [1, 1])).toThrow("Cannot roll");
	});

	it("skips eliminated players during rotation and awards Victory to the last active player", () => {
		let state = createGame(3);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 1 ? { ...player, bankrupt: true } : player,
			),
			phase: { status: "awaiting-end", dice: [1, 1], outcome: "moved" },
		};
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(2);
		state = {
			...state,
			currentPlayerIndex: 0,
			players: state.players.map((player) =>
				player.id === 2 ? { ...player, bankrupt: true } : player,
			),
			phase: { status: "awaiting-end", dice: [1, 1], outcome: "moved" },
		};
		const victory = endTurn(state);
		expect(victory.phase).toEqual({ status: "victory", winnerId: 0, reason: "elimination" });
		expect(victory.currentPlayerIndex).toBe(0);
	});

	it("does not mutate the prior state during liquidation", () => {
		let state = own(createGame(2), 2, 1);
		state = own(state, 5, 0, 1);
		state = credits(at(state, 0, 0), 0, 0);
		const liquidated = rollDiceAndMove(state, [1, 1]);
		const snapshot = structuredClone(liquidated);
		sellUpgrade(liquidated, 5);
		expect(liquidated).toEqual(snapshot);
	});
});
