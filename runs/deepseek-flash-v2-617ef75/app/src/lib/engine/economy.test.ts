import { describe, expect, it } from "vitest";
import { BOARD_SIZE, getSpace, STARTING_CREDITS } from "./board";
import {
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	getHolding,
	mortgageProperty,
	nextUpgradeTier,
	ownedAssets,
	ownsFullGroup,
	passPurchase,
	payDebt,
	playerGalaxyCount,
	RELAY_ESCALATION_INTERVAL_ROUNDS,
	RELAY_ESCALATION_STEP,
	rentEscalationMultiplier,
	rentForGalaxyCount,
	rentForPropertyTier,
	rentForSpace,
	sellUpgrade,
	skipUpgrade,
} from "./economy";
import { createGame, endTurn, getActivePlayer, rollDiceAndMove } from "./game";
import type { GameState, Holding } from "./types";

function setHolding(state: GameState, spaceIndex: number, holding: Holding): GameState {
	return {
		...state,
		holdings: state.holdings.map((current, index) => (index === spaceIndex ? holding : current)),
	};
}

function setCredits(state: GameState, playerIndex: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === playerIndex ? { ...player, credits } : player,
		),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	upgrades = 0,
	mortgaged = false,
): GameState {
	return setHolding(state, spaceIndex, { ownerId, upgrades, mortgaged });
}

function withDebt(
	state: GameState,
	playerId: number,
	creditorId: number | null,
	amount: number,
): GameState {
	return {
		...state,
		pending: {
			kind: "debt",
			playerId,
			creditorId,
			amount,
			reason: creditorId === null ? "fee" : "rent",
			spaceIndex: null,
		},
	};
}

describe("property purchasing", () => {
	it("prompts to buy an unowned property and transfers ownership on purchase", () => {
		const landed = rollDiceAndMove(createGame(2), { dice: [2, 3] });
		expect(getActivePlayer(landed).position).toBe(5);
		expect(landed.pending).toMatchObject({
			kind: "buy",
			playerId: 0,
			spaceIndex: 5,
			price: 100,
		});

		const bought = buyProperty(landed);
		expect(bought.pending).toBeNull();
		expect(getActivePlayer(bought).credits).toBe(STARTING_CREDITS - 100);
		expect(getHolding(bought, 5)).toEqual({
			ownerId: 0,
			upgrades: 0,
			mortgaged: false,
		});
	});

	it("passes without changing credits or ownership", () => {
		const landed = rollDiceAndMove(createGame(2), { dice: [2, 3] });
		const passed = passPurchase(landed);
		expect(passed.pending).toBeNull();
		expect(getActivePlayer(passed).credits).toBe(STARTING_CREDITS);
		expect(getHolding(passed, 5).ownerId).toBeNull();
	});

	it("refuses a purchase the player cannot afford", () => {
		const broke = setCredits(createGame(2), 0, 50);
		const landed = rollDiceAndMove(broke, { dice: [2, 3] });
		expect(landed.pending?.kind).toBe("buy");
		expect(buyProperty(landed)).toBe(landed);
	});

	it("prompts to buy an unowned galaxy", () => {
		const landed = rollDiceAndMove(createGame(2), { dice: [1, 2] });
		expect(getActivePlayer(landed).position).toBe(3);
		expect(landed.pending).toMatchObject({ kind: "buy", spaceIndex: 3, price: 160 });
		const bought = buyProperty(landed);
		expect(getHolding(bought, 3).ownerId).toBe(0);
		expect(getActivePlayer(bought).credits).toBe(STARTING_CREDITS - 160);
	});
});

describe("rent calculation and transfer", () => {
	it("automatically transfers base rent when landing on another player's planet", () => {
		const base = setHolding(createGame(2), 5, {
			ownerId: 1,
			upgrades: 0,
			mortgaged: false,
		});
		const state = rollDiceAndMove(base, { dice: [2, 3] });
		expect(getActivePlayer(state).credits).toBe(STARTING_CREDITS - 10);
		expect(state.players[1]?.credits).toBe(STARTING_CREDITS + 10);
		expect(state.pending).toBeNull();
		expect(state.lastMove?.rent).toMatchObject({
			spaceIndex: 5,
			ownerId: 1,
			amount: 10,
			paid: true,
			systemBonus: false,
		});
	});

	it("doubles rent with the System Bonus when the owner holds the full pair", () => {
		let state = createGame(2);
		state = own(state, 5, 1);
		state = own(state, 6, 1);
		expect(ownsFullGroup(state, 1, "red-frontier")).toBe(true);
		expect(rentForSpace(state, 5)).toBe(20);
		expect(rentForSpace(state, 6)).toBe(24);

		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(getActivePlayer(landed).credits).toBe(STARTING_CREDITS - 20);
		expect(landed.lastMove?.rent).toMatchObject({
			amount: 20,
			systemBonus: true,
			paid: true,
		});
	});

	it("scales planet rent through Outposts and Starbase, then applies System Bonus", () => {
		const mars = getSpace(5);
		if (mars.kind !== "property") throw new Error("unreachable");
		const expected = [10, 40, 100, 220, 420];

		for (let tier = 0; tier <= 4; tier++) {
			let state = createGame(2);
			state = own(state, 5, 1, tier);
			expect(rentForSpace(state, 5)).toBe(expected[tier]);
			state = own(state, 6, 1);
			expect(rentForSpace(state, 5)).toBe((expected[tier] ?? 0) * 2);
		}
	});

	it("charges no rent on mortgaged properties", () => {
		let state = setHolding(createGame(2), 5, {
			ownerId: 1,
			upgrades: 0,
			mortgaged: true,
		});
		expect(rentForSpace(state, 5)).toBe(0);
		state = rollDiceAndMove(state, { dice: [2, 3] });
		expect(getActivePlayer(state).credits).toBe(STARTING_CREDITS);
		expect(state.players[1]?.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove?.rent).toMatchObject({
			skippedMortgaged: true,
			amount: 0,
			paid: true,
		});
	});

	it("scales galaxy rent across 1–4 owned galaxies", () => {
		const galaxyIndices = [3, 10, 17, 24] as const;
		for (let count = 1; count <= 4; count++) {
			let state = createGame(2);
			for (let i = 0; i < count; i++) {
				const index = galaxyIndices[i];
				if (index !== undefined) state = own(state, index, 1);
			}
			expect(playerGalaxyCount(state, 1)).toBe(count);
			expect(rentForSpace(state, 3)).toBe([25, 50, 100, 200][count - 1]);
		}

		let state = createGame(2);
		state = own(state, 3, 1);
		state = own(state, 10, 1);
		const landed = rollDiceAndMove(state, { dice: [1, 2] });
		expect(getActivePlayer(landed).credits).toBe(STARTING_CREDITS - 50);
		expect(landed.lastMove?.rent).toMatchObject({
			spaceIndex: 3,
			amount: 50,
			galaxyCount: 2,
			paid: true,
		});
	});

	it("does not charge rent on your own property", () => {
		const state = own(createGame(2), 5, 0);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(getActivePlayer(landed).credits).toBe(STARTING_CREDITS);
		expect(landed.lastMove?.rent).toBeNull();
	});
});

describe("on-landing upgrades", () => {
	it("prompts the owner when landing on their own planet and builds an Outpost", () => {
		const base = own(createGame(2), 5, 0);
		const landed = rollDiceAndMove(base, { dice: [2, 3] });
		expect(landed.pending).toMatchObject({
			kind: "upgrade",
			playerId: 0,
			spaceIndex: 5,
			currentTier: 0,
			nextTier: 1,
			cost: 50,
		});

		const built = buildUpgrade(landed);
		expect(built.pending).toBeNull();
		expect(getHolding(built, 5).upgrades).toBe(1);
		expect(getActivePlayer(built).credits).toBe(STARTING_CREDITS - 50);
	});

	it("allows Outposts 1–3 without a full color pair but blocks the Starbase until paired", () => {
		let state = own(createGame(2), 5, 0, 2);
		expect(nextUpgradeTier(state, 5, 0)).toBe(3);
		state = own(state, 5, 0, 3);
		expect(nextUpgradeTier(state, 5, 0)).toBeNull();

		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.pending).toBeNull();

		state = own(state, 6, 0);
		expect(nextUpgradeTier(state, 5, 0)).toBe(4);
		const pairedLanding = rollDiceAndMove(state, { dice: [2, 3] });
		expect(pairedLanding.pending).toMatchObject({
			kind: "upgrade",
			nextTier: 4,
		});
		const starbase = buildUpgrade(pairedLanding);
		expect(getHolding(starbase, 5).upgrades).toBe(4);
		expect(rentForSpace(starbase, 5)).toBe(840);
	});

	it("skips an upgrade without spending credits", () => {
		const landed = rollDiceAndMove(own(createGame(2), 5, 0), { dice: [2, 3] });
		const skipped = skipUpgrade(landed);
		expect(skipped.pending).toBeNull();
		expect(getHolding(skipped, 5).upgrades).toBe(0);
		expect(getActivePlayer(skipped).credits).toBe(STARTING_CREDITS);
	});

	it("does not allow building without enough credits or on mortgaged holdings", () => {
		const broke = setCredits(own(createGame(2), 5, 0), 0, 20);
		const landed = rollDiceAndMove(broke, { dice: [2, 3] });
		expect(landed.pending?.kind).toBe("upgrade");
		expect(buildUpgrade(landed)).toBe(landed);

		const mortgaged = own(createGame(2), 5, 0, 1, true);
		expect(nextUpgradeTier(mortgaged, 5, 0)).toBeNull();
		const mortLanding = rollDiceAndMove(mortgaged, { dice: [2, 3] });
		expect(mortLanding.pending).toBeNull();
	});
});

describe("liquidation and bankruptcy", () => {
	it("triggers debt settlement when rent exceeds available credits", () => {
		let state = setCredits(createGame(2), 0, 5);
		state = own(state, 5, 1);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(getActivePlayer(landed).credits).toBe(5);
		expect(landed.players[1]?.credits).toBe(STARTING_CREDITS);
		expect(landed.pending).toMatchObject({
			kind: "debt",
			playerId: 0,
			creditorId: 1,
			amount: 10,
			reason: "rent",
		});
		expect(landed.lastMove?.rent).toMatchObject({ paid: false, amount: 10 });
	});

	it("sells upgrades for 50% of build cost and mortgages property for 50% of base price", () => {
		let state = withDebt(createGame(2), 0, 1, 90);
		state = setCredits(state, 0, 5);
		state = own(state, 5, 0, 2); // Mars: upgradeCost 50, basePrice 100

		const afterSale = sellUpgrade(state, 5);
		expect(getHolding(afterSale, 5).upgrades).toBe(1);
		expect(getActivePlayer(afterSale).credits).toBe(5 + 25);

		const stillUpgraded = mortgageProperty(afterSale, 5);
		expect(stillUpgraded).toBe(afterSale);

		const cleared = sellUpgrade(afterSale, 5);
		expect(getHolding(cleared, 5).upgrades).toBe(0);
		expect(getActivePlayer(cleared).credits).toBe(5 + 50);

		const mortgaged = mortgageProperty(cleared, 5);
		expect(getHolding(mortgaged, 5).mortgaged).toBe(true);
		expect(getActivePlayer(mortgaged).credits).toBe(5 + 50 + 50);
		expect(rentForSpace(mortgaged, 5)).toBe(0);
		expect(mortgageProperty(mortgaged, 5)).toBe(mortgaged);
	});

	it("settles a debt once funds are raised and pays the creditor", () => {
		let state = setCredits(createGame(2), 0, 5);
		state = own(state, 5, 1);
		state = own(state, 1, 0); // Mercury basePrice 60 -> mortgage 30
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.pending?.kind).toBe("debt");

		const paidEarly = payDebt(landed);
		expect(paidEarly).toBe(landed);

		const raised = mortgageProperty(landed, 1);
		expect(getActivePlayer(raised).credits).toBe(35);
		const settled = payDebt(raised);
		expect(settled.pending).toBeNull();
		expect(getActivePlayer(settled).credits).toBe(25);
		expect(settled.players[1]?.credits).toBe(STARTING_CREDITS + 10);
	});

	it("declares bankruptcy, transfers remaining credits, releases holdings, and crowns the survivor", () => {
		let state = setCredits(createGame(2), 0, 5);
		state = own(state, 5, 1);
		state = own(state, 1, 0, 1);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.pending?.kind).toBe("debt");

		const ended = declareBankruptcy(landed);
		expect(ended.players[0]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(ended.players[1]?.credits).toBe(STARTING_CREDITS + 5);
		expect(getHolding(ended, 1)).toEqual({
			ownerId: null,
			upgrades: 0,
			mortgaged: false,
		});
		expect(ended.pending).toBeNull();
		expect(ended.winnerId).toBe(1);
		expect(ended.currentPlayerIndex).toBe(1);
		expect(endTurn(ended)).toBe(ended);
	});

	it("skips an eliminated player in a 3-player match and continues play", () => {
		let state = setCredits(createGame(3), 1, 5);
		state = own(state, 5, 0);
		state = { ...state, currentPlayerIndex: 1 };
		state = rollDiceAndMove(state, { dice: [2, 3] });
		expect(state.pending).toMatchObject({ kind: "debt", playerId: 1, creditorId: 0 });

		const ended = declareBankruptcy(state);
		expect(ended.players[1]?.bankrupt).toBe(true);
		expect(ended.winnerId).toBeNull();
		expect(ended.currentPlayerIndex).toBe(2);
		expect(ended.turnPhase).toBe("roll");
		expect(ended.players[0]?.credits).toBe(STARTING_CREDITS + 5);

		const next = endTurn(ended);
		expect(next.currentPlayerIndex).toBe(0);
	});

	it("lists owned assets with accurate liquidation values", () => {
		let state = createGame(2);
		state = own(state, 5, 0, 2);
		state = own(state, 3, 0);
		state = own(state, 1, 1);
		const assets = ownedAssets(state, 0);
		expect(assets).toHaveLength(2);
		expect(assets.find((asset) => asset.spaceIndex === 5)).toMatchObject({
			upgrades: 2,
			sellRefund: 25,
			mortgageAdvance: null,
		});
		expect(assets.find((asset) => asset.spaceIndex === 3)).toMatchObject({
			kind: "galaxy",
			sellRefund: null,
			mortgageAdvance: 80,
		});
	});

	it("keeps holdings arrays aligned with all 28 board spaces", () => {
		const state = createGame(2);
		expect(state.holdings).toHaveLength(BOARD_SIZE);
		expect(state.holdings.every((holding) => holding.ownerId === null)).toBe(true);
	});
});

describe("Relay Escalation", () => {
	it("keeps base rents for rounds 1-6 then steps rent by +3x every 6 rounds", () => {
		for (let round = 1; round <= RELAY_ESCALATION_INTERVAL_ROUNDS; round++) {
			expect(rentEscalationMultiplier(round)).toBe(1);
		}
		expect(rentEscalationMultiplier(7)).toBe(1 + RELAY_ESCALATION_STEP);
		expect(rentEscalationMultiplier(12)).toBe(1 + RELAY_ESCALATION_STEP);
		expect(rentEscalationMultiplier(13)).toBe(1 + RELAY_ESCALATION_STEP * 2);
		expect(rentEscalationMultiplier(0)).toBe(1);
	});

	it("applies the round multiplier to property, pair bonus, and galaxy rents", () => {
		const mars = getSpace(5);
		if (mars.kind !== "property") throw new Error("unreachable");
		expect(rentForPropertyTier(mars, 0, false, 1)).toBe(10);
		expect(rentForPropertyTier(mars, 0, true, 7)).toBe(10 * 2 * 4);
		const andromeda = getSpace(3);
		if (andromeda.kind !== "galaxy") throw new Error("unreachable");
		expect(rentForGalaxyCount(andromeda, 2, 1)).toBe(50);
		expect(rentForGalaxyCount(andromeda, 2, 13)).toBe(50 * 7);
	});

	it("charges escalated rent on landing and records the multiplier", () => {
		let state = own(createGame(2), 5, 1);
		state = { ...state, round: 7 };
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(getActivePlayer(landed).credits).toBe(STARTING_CREDITS - 40);
		expect(landed.lastMove?.rent).toMatchObject({
			amount: 40,
			escalationMultiplier: 4,
			paid: true,
		});
	});
});
