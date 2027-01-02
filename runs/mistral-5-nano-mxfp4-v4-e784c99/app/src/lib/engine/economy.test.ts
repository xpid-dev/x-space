import { describe, expect, it } from "vitest";
import { dropAuctionBidder } from "./auction";
import { getSpace } from "./board";
import {
	canBuild,
	mortgageValue,
	netWorth,
	passPurchase,
	purchaseProperty,
	rentFor,
	rentMultiplier,
	resolveLanding,
	saleRefund,
	upgradeCost,
	upgradeProperty,
} from "./economy";
import { createGame, endTurn, rollDiceAndMove, STARTING_CREDITS } from "./game";
import { createHoldings, ownsPair } from "./holdings";
import {
	declareBankruptcy,
	mortgageAsset,
	payDebt,
	refinanceAsset,
	sellStructure,
} from "./liquidation";
import type {
	GameState,
	Holding,
	PropertySpace,
	PurchasableIndex,
	SpaceIndex,
	StructureTier,
} from "./types";

function stateAt(
	position: SpaceIndex,
	credits = STARTING_CREDITS,
	count: 2 | 3 | 4 = 2,
): GameState {
	const state = createGame(count);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, credits } : player,
		),
	};
}

function give(
	state: GameState,
	index: PurchasableIndex,
	ownerId: number,
	tier: StructureTier = 0,
	mortgaged = false,
): GameState {
	const space = getSpace(index);
	const holding: Holding =
		space.kind === "property"
			? { status: "owned", ownerId, kind: "property", tier, mortgaged }
			: { status: "owned", ownerId, kind: "galaxy", mortgaged };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

function property(index: PurchasableIndex): PropertySpace {
	const space = getSpace(index);
	if (space.kind !== "property") throw new Error(`Expected property at ${index}`);
	return space;
}

function player(state: GameState, id = 0) {
	const found = state.players.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`Missing player ${id}`);
	return found;
}

describe("purchasing and canonical rent", () => {
	it("buys an unowned final landing once and preserves the input state", () => {
		const initial = stateAt(0);
		const before = structuredClone(initial);
		const landing = rollDiceAndMove(initial, [1, 1]);
		expect(landing.state.phase).toBe("purchase");
		expect(landing.economyEvents).toEqual([]);
		const purchased = purchaseProperty(landing.state);
		expect(player(purchased.state).credits).toBe(STARTING_CREDITS - 60);
		expect(purchased.state.holdings[2]).toMatchObject({ status: "owned", ownerId: 0, tier: 0 });
		expect(purchased.events.map((event) => event.type)).toEqual(["property-purchased"]);
		expect(initial).toEqual(before);
	});

	it("passes into an auction without charging and closes unowned after all drop", () => {
		const landing = rollDiceAndMove(stateAt(0), [1, 1]);
		const passed = passPurchase(landing.state);
		expect(player(passed.state).credits).toBe(STARTING_CREDITS);
		expect(passed.state.holdings[2].status).toBe("unowned");
		expect(passed.state.phase).toBe("auction");
		const closed = dropAuctionBidder(passed.state).state;
		expect(closed.phase).toBe("end-turn");
		expect(closed.holdings[2].status).toBe("unowned");
	});

	it("applies base, Outpost, Starbase, and full-pair rent multipliers", () => {
		let state = give(stateAt(0), 2, 1);
		expect(rentFor(state.holdings, 2)).toBe(4);
		state = give(state, 2, 1, 2);
		expect(rentFor(state.holdings, 2)).toBe(60);
		state = give(state, 1, 1);
		expect(ownsPair(state.holdings, 2)).toBe(true);
		expect(rentFor(state.holdings, 2)).toBe(120);
		state = give(state, 2, 1, 4);
		expect(rentFor(state.holdings, 2)).toBe(640);
		state = give(state, 2, 1, 4, true);
		expect(rentFor(state.holdings, 2)).toBe(0);
	});

	it("transfers rent atomically and scales galaxies from one through four", () => {
		const state = give(stateAt(0), 2, 1);
		const landing = rollDiceAndMove(state, [1, 1]);
		expect(player(landing.state).credits).toBe(STARTING_CREDITS - 4);
		expect(player(landing.state, 1).credits).toBe(STARTING_CREDITS + 4);
		expect(landing.economyEvents.map((event) => event.type)).toEqual(["rent-paid"]);

		const galaxies = [3, 10, 17, 24] as const;
		const expected = [25, 50, 100, 200];
		let galaxyState = stateAt(0);
		for (let count = 1; count <= galaxies.length; count += 1) {
			const index = galaxies[count - 1];
			if (index === undefined) throw new Error("Missing galaxy fixture");
			galaxyState = give(galaxyState, index, 1);
			expect(rentFor(galaxyState.holdings, index)).toBe(expected[count - 1]);
		}
		galaxyState = give(galaxyState, 3, 1, 0, true);
		expect(rentFor(galaxyState.holdings, 3)).toBe(0);
	});
});

describe("visible rent escalation", () => {
	it("uses the documented four-round curve and canonical rent helper", () => {
		expect([1, 7, 8, 11, 12, 16].map(rentMultiplier)).toEqual([1, 1, 2, 2, 3, 4]);
		const state = give(stateAt(0), 2, 0);
		expect(rentFor(state.holdings, 2, 8)).toBe(8);
		expect(rentFor(state.holdings, 2, 12)).toBe(12);
	});
});

describe("on-landing upgrades", () => {
	it("builds three Outposts at half price and rejects Starbase without a pair", () => {
		for (const tier of [1, 2, 3] as const) {
			const state = give(stateAt(2), 2, 0, (tier - 1) as StructureTier);
			const prompt = resolveLanding(state, 0);
			expect(prompt.state.phase).toBe("upgrade");
			expect(canBuild(prompt.state, 2)).toBe(true);
			const built = upgradeProperty(prompt.state);
			expect(player(built.state).credits).toBe(STARTING_CREDITS - upgradeCost(property(2)));
			expect(built.state.holdings[2]).toMatchObject({ tier });
		}
		const maxed = give(stateAt(2), 2, 0, 3);
		const prompt = resolveLanding(maxed, 0);
		expect(() => upgradeProperty(prompt.state)).toThrow("full color pair");
	});

	it("unlocks Starbase with the pair and sells one tier for half its build cost", () => {
		let state = give(stateAt(2), 2, 0, 3);
		state = give(state, 1, 0, 0);
		const built = upgradeProperty(resolveLanding(state, 0).state);
		expect(built.state.holdings[2]).toMatchObject({ tier: 4 });
		expect(player(built.state).credits).toBe(STARTING_CREDITS - upgradeCost(property(2)));

		let liquid = give(stateAt(0, 0), 2, 1);
		liquid = give(liquid, 1, 0, 4);
		const sold = sellStructure(rollDiceAndMove(liquid, [1, 1]).state, 1);
		expect(sold.state.holdings[1]).toMatchObject({ tier: 3 });
		expect(saleRefund(property(1))).toBe(15);
	});
});

describe("liquidation, bankruptcy, and victory", () => {
	it("sells structures, pays exact debt, and supports mortgage/refinance", () => {
		let state = give(stateAt(0, 2), 2, 1);
		state = give(state, 1, 0, 1);
		state = give(state, 3, 0);
		const liquid = rollDiceAndMove(state, [1, 1]);
		expect(liquid.state.phase).toBe("liquidation");
		expect(player(liquid.state, 1).credits).toBe(STARTING_CREDITS);
		expect(() => refinanceAsset(liquid.state, 1)).toThrow("owned landing");
		const sold = sellStructure(liquid.state, 1);
		expect(player(sold.state).credits).toBe(17);
		const paid = payDebt(sold.state);
		expect(player(paid.state).credits).toBe(13);
		expect(player(paid.state, 1).credits).toBe(STARTING_CREDITS + 4);
		expect(paid.state.phase).toBe("end-turn");

		const managed = give(stateAt(3), 3, 0);
		const prompt = resolveLanding(managed, 0);
		const mortgaged = mortgageAsset(prompt.state, 3);
		expect(player(mortgaged.state).credits).toBe(STARTING_CREDITS + mortgageValue(getSpace(3)));
		expect(mortgaged.state.holdings[3]).toMatchObject({ mortgaged: true });
		const refinanced = refinanceAsset(mortgaged.state, 3);
		expect(player(refinanced.state).credits).toBe(STARTING_CREDITS);
		expect(refinanced.state.holdings[3]).toMatchObject({ mortgaged: false });
	});

	it("bankrupts an insolvent debtor, releases holdings, and skips eliminated seats", () => {
		let state = createGame(4);
		state = {
			...state,
			players: state.players.map((candidate) =>
				candidate.id === 0
					? { ...candidate, credits: 0 }
					: candidate.id === 1
						? { ...candidate, active: false, bankrupt: true }
						: candidate,
			),
		};
		state = give(state, 2, 2);
		state = give(state, 1, 0, 2);
		state = give(state, 3, 0);
		const bankrupt = declareBankruptcy(rollDiceAndMove(state, [1, 1]).state);
		expect(player(bankrupt.state).active).toBe(false);
		expect(player(bankrupt.state).bankrupt).toBe(true);
		expect(player(bankrupt.state).credits).toBe(0);
		expect(bankrupt.state.holdings[1].status).toBe("unowned");
		expect(bankrupt.state.holdings[3].status).toBe("unowned");
		expect(bankrupt.state.currentPlayerIndex).toBe(2);
		expect(bankrupt.state.phase).toBe("roll");
	});

	it("detects Victory and locks further turn actions", () => {
		let duel = give(stateAt(0, 0), 2, 1);
		duel = give(duel, 1, 0);
		const final = declareBankruptcy(rollDiceAndMove(duel, [1, 1]).state);
		expect(final.state.phase).toBe("victory");
		expect(final.state.resolution).toMatchObject({
			kind: "victory",
			winnerId: 1,
			reason: "elimination",
		});
		expect(() => endTurn(final.state)).toThrow("Cannot end turn");
		expect(netWorth(final.state, 1)).toBeGreaterThan(0);

		const solo = stateAt(0);
		const ended = endTurn({
			...solo,
			players: solo.players.map((candidate) =>
				candidate.id === 1 ? { ...candidate, active: false, bankrupt: true } : candidate,
			),
			phase: "end-turn",
			resolution: null,
		});
		expect(ended.phase).toBe("victory");
		expect(ended.resolution).toMatchObject({ kind: "victory", winnerId: 0, reason: "elimination" });
	});

	it("rejects invalid asset and debt transitions", () => {
		const state = stateAt(0);
		expect(() => payDebt(state)).toThrow("liquidation");
		expect(() => mortgageAsset(state, 1)).toThrow("Asset actions");
		expect(createHoldings()[1].status).toBe("unowned");
	});
});
