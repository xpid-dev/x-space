import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { declareBankruptcy, mortgageProperty, redeemMortgage, sellUpgrade } from "./debt";
import {
	buildUpgrade,
	buySpace,
	canBuildStarbase,
	computeRent,
	getLandingDecision,
	passBuy,
} from "./economy";
import { createGame, rollDiceAndMove, STARTING_CREDITS } from "./game";
import type { GameState, Ownership, PlayerState } from "./types";

/**
 * M2 economy rules: rent scaling, purchasing, upgrades, liquidation, debt,
 * bankruptcy, victory and turn skipping — all through public engine APIs.
 * Board facts: Mercury(1)/Venus(2) inner-rock 60/100 → tiers [6,18,36,48,60]/[10,30,60,80,100];
 * galaxies 3/10/17/24; Pluto(22) 440 → mortgage 220.
 */

function place(
	state: GameState,
	playerId: string,
	pos: number,
	extra: Partial<PlayerState> = {},
): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos, ...extra } : p)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function debt(
	state: GameState,
	playerId: string,
	creditorId: string | null,
	amount: number,
): GameState {
	return { ...state, pendingDebt: { playerId, creditorId, amount } };
}

function P(state: GameState, id: string): PlayerState {
	const p = state.players.find((x) => x.id === id);
	if (!p) throw new Error(`missing ${id}`);
	return p;
}

const types = (events: readonly { type: string }[]) => events.map((e) => e.type);

describe("computeRent", () => {
	it("charges base rent and doubles it with the color pair", () => {
		let state = own(createGame(2), 1, "p2");
		expect(computeRent(state, 1)).toBe(6);
		state = own(state, 2, "p2");
		expect(computeRent(state, 1)).toBe(12);
		expect(computeRent(state, 2)).toBe(20);
	});

	it("scales with each outpost tier and the starbase", () => {
		let state = own(createGame(2), 1, "p2");
		const tiers = [6, 18, 36, 48, 60];
		for (const outposts of [0, 1, 2, 3] as const) {
			state = own(state, 1, "p2", { outposts });
			expect(computeRent(state, 1)).toBe(tiers[outposts]);
		}
		state = own(state, 1, "p2", { outposts: 3, starbase: true });
		expect(computeRent(state, 1)).toBe(60);
	});

	it("stacks the pair bonus on upgraded tiers", () => {
		const state = own(own(createGame(2), 1, "p2", { outposts: 1 }), 2, "p2");
		expect(computeRent(state, 1)).toBe(36); // (18 base×2) with pair held
	});

	it("charges nothing for unowned, mortgaged, or non-rent spaces", () => {
		const state = createGame(2);
		expect(computeRent(state, 1)).toBe(0);
		expect(computeRent(own(state, 1, "p2", { mortgaged: true }), 1)).toBe(0);
		expect(computeRent(state, 0)).toBe(0);
		expect(computeRent(state, 4)).toBe(0);
	});

	it("cancels the pair bonus while a pair member is mortgaged", () => {
		let state = own(own(createGame(2), 1, "p2"), 2, "p2");
		expect(computeRent(state, 2)).toBe(20);
		state = own(state, 1, "p2", { mortgaged: true });
		expect(computeRent(state, 1)).toBe(0);
		expect(computeRent(state, 2)).toBe(10);
	});

	it.each([
		[1, 25],
		[2, 50],
		[3, 100],
		[4, 200],
	])("scales galaxy rent by owned count: %i → %i cr", (count, expected) => {
		const galaxyIndices = [3, 10, 17, 24];
		let state = createGame(2);
		for (let i = 0; i < count; i += 1) state = own(state, galaxyIndices[i], "p2");
		expect(computeRent(state, 3)).toBe(expected);
	});

	it("excludes mortgaged galaxies from the scaling count", () => {
		let state = own(own(own(createGame(2), 3, "p2"), 10, "p2"), 17, "p2");
		expect(computeRent(state, 3)).toBe(100);
		state = own(state, 10, "p2", { mortgaged: true });
		expect(computeRent(state, 3)).toBe(50);
		expect(computeRent(state, 10)).toBe(0);
	});
});

describe("purchasing", () => {
	it("buys an unowned property: credits, ownership, event", () => {
		const { state: next, events } = buySpace(createGame(2), 1);
		expect(P(next, "p1").credits).toBe(STARTING_CREDITS - 60);
		expect(next.ownership[1]).toEqual({
			ownerId: "p1",
			outposts: 0,
			starbase: false,
			mortgaged: false,
		});
		expect(events).toContainEqual({ type: "purchased", playerId: "p1", spaceIndex: 1, price: 60 });
	});

	it("buys galaxies like properties", () => {
		const { state: next } = buySpace(createGame(2), 3);
		expect(next.ownership[3]?.ownerId).toBe("p1");
		expect(P(next, "p1").credits).toBe(STARTING_CREDITS - 200);
	});

	it("throws on unaffordable, owned, or non-sale spaces", () => {
		const poor = place(createGame(2), "p1", 0, { credits: 59 });
		expect(() => buySpace(poor, 1)).toThrow(/insufficient/);
		expect(() => buySpace(own(createGame(2), 1, "p2"), 1)).toThrow(/already owned/);
		expect(() => buySpace(createGame(2), 0)).toThrow(/not for sale/);
	});

	it("passBuy logs the pass without changing state", () => {
		const state = createGame(2);
		const { state: next, events } = passBuy(state);
		expect(next).toBe(state);
		expect(events).toEqual([{ type: "passed", playerId: "p1", spaceIndex: 0 }]);
	});

	it("M7: passing on an unclaimed saleable space opens the Orbital Auction", () => {
		const state = place(createGame(2), "p1", 1); // Mercury, unclaimed
		const { state: next, events } = passBuy(state);
		expect(events[0]).toMatchObject({ type: "passed", playerId: "p1", spaceIndex: 1 });
		expect(events[1]).toMatchObject({ type: "auction-opened", spaceIndex: 1, openingBid: 10 });
		expect(next.auction).toMatchObject({ spaceIndex: 1, order: ["p2", "p1"], cursor: 0 });
		expect(next.ownership[1]).toBeUndefined();
	});

	it("M7: passing on an owned space is a plain pass (no auction)", () => {
		const state = place(own(createGame(2), 1, "p2"), "p1", 1);
		const { state: next, events } = passBuy(state);
		expect(next).toBe(state);
		expect(events).toEqual([{ type: "passed", playerId: "p1", spaceIndex: 1 }]);
	});
});

describe("upgrades", () => {
	it("builds up to 3 outposts on the landed space without needing the pair", () => {
		let state = place(own(createGame(2), 1, "p1"), "p1", 1);
		for (let i = 0; i < 3; i += 1) {
			const res = buildUpgrade(state, "outpost");
			expect(res.events[0]).toMatchObject({ type: "upgraded", structure: "outpost", cost: 100 });
			state = res.state;
		}
		expect(state.ownership[1]?.outposts).toBe(3);
		expect(P(state, "p1").credits).toBe(STARTING_CREDITS - 300);
		expect(() => buildUpgrade(state, "outpost")).toThrow(/cannot build/);
	});

	it("gates the starbase on the color pair plus 3 outposts", () => {
		let state = place(own(createGame(2), 1, "p1", { outposts: 3 }), "p1", 1);
		expect(canBuildStarbase(state, 1)).toBe(false);
		expect(() => buildUpgrade(state, "starbase")).toThrow(/cannot build/);
		state = own(state, 2, "p1");
		expect(canBuildStarbase(state, 1)).toBe(true);
		const { state: next, events } = buildUpgrade(state, "starbase");
		expect(next.ownership[1]).toMatchObject({ starbase: true, outposts: 3 });
		// The 3 outposts were set up directly (unpaid); only the 400 starbase is deducted here.
		expect(P(next, "p1").credits).toBe(STARTING_CREDITS - 400);
		expect(events[0]).toMatchObject({ type: "upgraded", structure: "starbase", cost: 400 });
	});

	it("refuses builds on mortgaged or galaxy spaces and when unaffordable", () => {
		const mortgaged = place(own(createGame(2), 1, "p1", { mortgaged: true }), "p1", 1);
		expect(() => buildUpgrade(mortgaged, "outpost")).toThrow(/cannot build/);
		const galaxy = place(own(createGame(2), 3, "p1"), "p1", 3);
		expect(() => buildUpgrade(galaxy, "outpost")).toThrow(/cannot build/);
		const poor = place(own(createGame(2), 1, "p1"), "p1", 1, { credits: 99 });
		expect(() => buildUpgrade(poor, "outpost")).toThrow(/insufficient/);
	});
});

describe("liquidation", () => {
	it("sells the starbase first, then outposts, at 50% refund", () => {
		let state = place(own(createGame(2), 1, "p1", { outposts: 3, starbase: true }), "p1", 1);
		let res = sellUpgrade(state, 1);
		expect(res.events[0]).toMatchObject({ type: "sold", structure: "starbase", refund: 200 });
		expect(res.state.ownership[1]).toMatchObject({ starbase: false, outposts: 3 });
		expect(P(res.state, "p1").credits).toBe(STARTING_CREDITS + 200);
		state = res.state;
		res = sellUpgrade(state, 1);
		expect(res.events[0]).toMatchObject({ type: "sold", structure: "outpost", refund: 50 });
		expect(res.state.ownership[1]?.outposts).toBe(2);
	});

	it("throws when there is nothing to sell, it is foreign, or not a planet", () => {
		expect(() => sellUpgrade(place(own(createGame(2), 1, "p1"), "p1", 1), 1)).toThrow(
			/nothing to sell/,
		);
		expect(() => sellUpgrade(createGame(2), 1)).toThrow(/not your property/);
		expect(() => sellUpgrade(own(createGame(2), 3, "p1"), 3)).toThrow(/no structures/);
	});

	it("mortgages for 50% of price and suppresses all rent from it", () => {
		const { state: mortgaged, events } = mortgageProperty(own(createGame(2), 1, "p1"), 1);
		expect(P(mortgaged, "p1").credits).toBe(STARTING_CREDITS + 30);
		expect(events[0]).toMatchObject({ type: "mortgaged", spaceIndex: 1, value: 30 });
		expect(computeRent(mortgaged, 1)).toBe(0);
		expect(() => mortgageProperty(mortgaged, 1)).toThrow(/already mortgaged/);
	});

	it("refuses to mortgage built-up, foreign, or non-rent spaces", () => {
		const built = place(own(createGame(2), 1, "p1", { outposts: 1 }), "p1", 1);
		expect(() => mortgageProperty(built, 1)).toThrow(/cannot mortgage/);
		expect(() => mortgageProperty(createGame(2), 1)).toThrow(/cannot mortgage/);
		expect(() => mortgageProperty(own(createGame(2), 0, "p1"), 0)).toThrow(/cannot mortgage/);
	});
});

describe("mortgage redemption", () => {
	it("redeems for value + 10% interest and restores rent eligibility", () => {
		const { state: mortgaged } = mortgageProperty(own(createGame(2), 1, "p1"), 1);
		const res = redeemMortgage(mortgaged, 1);
		expect(res.events[0]).toMatchObject({
			type: "redeemed",
			playerId: "p1",
			spaceIndex: 1,
			cost: 33,
		});
		expect(P(res.state, "p1").credits).toBe(STARTING_CREDITS + 30 - 33);
		expect(res.state.ownership[1]?.mortgaged).toBe(false);
		expect(computeRent(res.state, 1)).toBeGreaterThan(0);
	});

	it("redeems galaxy mortgages too", () => {
		const galaxy = BOARD.find((s) => s.kind === "galaxy");
		if (!galaxy) throw new Error("no galaxy on the board");
		const { state: mortgaged } = mortgageProperty(
			own(createGame(2), galaxy.index, "p1"),
			galaxy.index,
		);
		const res = redeemMortgage(mortgaged, galaxy.index);
		expect(res.events[0]).toMatchObject({ type: "redeemed", spaceIndex: galaxy.index });
		expect(res.state.ownership[galaxy.index]?.mortgaged).toBe(false);
	});

	it("throws when there is nothing to redeem, the mortgage is foreign, or credits are too low", () => {
		expect(() => redeemMortgage(own(createGame(2), 1, "p1"), 1)).toThrow(/nothing to redeem/);
		const { state: mortgaged } = mortgageProperty(own(createGame(2), 1, "p1"), 1);
		expect(() => redeemMortgage(mortgaged, 0)).toThrow(/nothing to redeem/);
		// p2's turn: space 1 carries p1's mortgage — p2 cannot redeem it.
		expect(() => redeemMortgage({ ...mortgaged, currentPlayerIndex: 1 }, 1)).toThrow(
			/not your mortgage/,
		);
		// p1 is short on funds: the 33 cr redemption is out of reach.
		const broke = {
			...mortgaged,
			players: mortgaged.players.map((p) => (p.id === "p1" ? { ...p, credits: 10 } : p)),
		};
		expect(() => redeemMortgage(broke, 1)).toThrow(/insufficient credits/);
	});
});

describe("landing decisions", () => {
	it("derives buy/upgrade/no-prompt from the final space", () => {
		expect(getLandingDecision(place(createGame(2), "p1", 1))).toEqual({
			kind: "buy",
			spaceIndex: 1,
		});
		expect(getLandingDecision(place(own(createGame(2), 3, "p2"), "p1", 3))).toBeNull();
		expect(getLandingDecision(place(createGame(2), "p1", 0))).toBeNull();
		expect(getLandingDecision(place(own(createGame(2), 1, "p1"), "p1", 1))).toEqual({
			kind: "upgrade",
			spaceIndex: 1,
		});
	});

	it("skips the prompt when own land is maxed out or a galaxy", () => {
		const maxed = place(own(own(createGame(2), 1, "p1", { outposts: 3 }), 2, "p2"), "p1", 1);
		expect(getLandingDecision(maxed)).toBeNull();
		const starbaseReady = place(
			own(own(createGame(2), 1, "p1", { outposts: 3 }), 2, "p1"),
			"p1",
			1,
		);
		expect(getLandingDecision(starbaseReady)).toEqual({ kind: "upgrade", spaceIndex: 1 });
		expect(getLandingDecision(place(own(createGame(2), 3, "p1"), "p1", 3))).toBeNull();
	});
});

describe("rent in the landing pipeline", () => {
	it("transfers rent when landing on an opponent's property", () => {
		const { state: next, events } = rollDiceAndMove(own(createGame(2), 2, "p2"), [1, 1]);
		expect(P(next, "p1").credits).toBe(STARTING_CREDITS - 10);
		expect(P(next, "p2").credits).toBe(STARTING_CREDITS + 10);
		expect(events).toContainEqual({
			type: "rent-charged",
			payerId: "p1",
			ownerId: "p2",
			amount: 10,
		});
	});

	it("charges rent on the final space after an Earth wrap", () => {
		const state = place(own(createGame(2), 1, "p2"), "p1", 25, { credits: 1000 });
		const { state: next } = rollDiceAndMove(state, [2, 2]); // 25 + 4 → 1, past Earth
		expect(P(next, "p1").pos).toBe(1);
		expect(P(next, "p1").credits).toBe(1000 + 200 - 6);
	});

	it("records pendingDebt instead of a negative balance when unaffordable", () => {
		const state = place(own(createGame(2), 2, "p2", { outposts: 1 }), "p1", 0, { credits: 5 });
		const { state: next, events } = rollDiceAndMove(state, [1, 1]); // Venus + 1 outpost = 30
		expect(next.pendingDebt).toEqual({ playerId: "p1", creditorId: "p2", amount: 30 });
		expect(P(next, "p1").credits).toBe(5);
		expect(P(next, "p2").credits).toBe(STARTING_CREDITS);
		expect(types(events)).toContain("debt-created");
	});

	it("charges no rent on own, mortgaged, or unowned landings", () => {
		const mine = rollDiceAndMove(own(createGame(2), 2, "p1"), [1, 1]);
		expect(mine.state.pendingDebt).toBeNull();
		expect(types(mine.events)).not.toContain("rent-charged");
		const mortgaged = rollDiceAndMove(own(createGame(2), 2, "p2", { mortgaged: true }), [1, 1]);
		expect(mortgaged.state.pendingDebt).toBeNull();
		expect(types(mortgaged.events)).not.toContain("rent-charged");
	});
});

describe("debt settlement", () => {
	it("auto-settles pending debt once liquidation raises enough credits", () => {
		let state = own(createGame(2), 22, "p1"); // Pluto 440 → mortgage 220
		state = debt(place(state, "p1", 0, { credits: 5 }), "p1", "p2", 30);
		const { state: next, events } = mortgageProperty(state, 22);
		expect(next.pendingDebt).toBeNull();
		expect(P(next, "p1").credits).toBe(5 + 220 - 30);
		expect(P(next, "p2").credits).toBe(STARTING_CREDITS + 30);
		expect(types(events)).toEqual(["mortgaged", "debt-settled"]);
	});

	it("keeps debt pending while liquidation cannot cover it", () => {
		let state = own(createGame(2), 22, "p1", { outposts: 1 });
		state = debt(place(state, "p1", 0, { credits: 5 }), "p1", "p2", 100);
		const { state: next } = sellUpgrade(state, 22);
		expect(P(next, "p1").credits).toBe(55);
		expect(next.pendingDebt).toEqual({ playerId: "p1", creditorId: "p2", amount: 100 });
	});
});

describe("purity", () => {
	it("never mutates input state across economy transitions", () => {
		const state = createGame(2);
		const snap = structuredClone(state);
		buySpace(state, 1);
		expect(state).toEqual(snap);
		const owned = own(state, 2, "p1");
		const ownedSnap = structuredClone(owned);
		mortgageProperty(owned, 2);
		expect(owned).toEqual(ownedSnap);
		const bankruptState = debt(place(createGame(2), "p1", 0, { credits: 5 }), "p1", "p2", 30);
		const bankruptSnap = structuredClone(bankruptState);
		declareBankruptcy(bankruptState);
		expect(bankruptState).toEqual(bankruptSnap);
	});
});
