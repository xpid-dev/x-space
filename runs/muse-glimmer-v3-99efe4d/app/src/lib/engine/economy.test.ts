import { describe, expect, it } from "vitest";
import { spaceAt } from "./board";
import {
	buildUpgrade,
	buyProperty,
	calculateRent,
	computeLanding,
	declareBankruptcy,
	galaxyCount,
	mortgageProperty,
	ownsFullPair,
	payRent,
	redeemMortgage,
	rentMultiplier,
	sellBackValue,
	sellUpgrade,
	upgradeCost,
	winnerId,
} from "./economy";
import { createGame, rollDiceAndMove } from "./game";
import type { DiceRoller, GameState, Player, PropertyState } from "./types";

const roll: (a: number, b: number) => DiceRoller = (a, b) => () => [a, b];

function withPlayers(state: GameState, patches: Partial<Player>[]): GameState {
	const players = state.players.map((p, i) => ({ ...p, ...(patches[i] ?? {}) }));
	return { ...state, players };
}

function withProperties(state: GameState, properties: Record<number, PropertyState>): GameState {
	return { ...state, properties };
}

function own(state: GameState, index: number, ownerId: number, tier = 0, mortgaged = false) {
	return withProperties(state, {
		...state.properties,
		[index]: { ownerId, tier: tier as PropertyState["tier"], mortgaged },
	});
}

describe("createGame starting credits", () => {
	it("accepts a scalar and a per-player array", () => {
		expect(createGame(2, 900).players.map((p) => p.credits)).toEqual([900, 900]);
		expect(createGame(3, [100, 200, 300]).players.map((p) => p.credits)).toEqual([100, 200, 300]);
		expect(createGame(2).properties).toEqual({});
	});

	it("rejects malformed starting credits", () => {
		for (const bad of [-1, 1.5, Number.NaN] as const) {
			expect(() => createGame(2, bad)).toThrow(RangeError);
		}
		expect(() => createGame(2, [100])).toThrow(RangeError);
		expect(() => createGame(2, [100, 200, 300])).toThrow(RangeError);
		expect(() => createGame(3, [100, -5, 300])).toThrow(RangeError);
	});
});

describe("rent escalation", () => {
	it("is ×1 through round 5, then +1 every 3 rounds, capped at ×8", () => {
		const base = createGame(2);
		const at = (round: number) => ({ ...base, round });
		expect(rentMultiplier(at(1))).toBe(1);
		expect(rentMultiplier(at(5))).toBe(1);
		expect(rentMultiplier(at(6))).toBe(1);
		expect(rentMultiplier(at(8))).toBe(2);
		expect(rentMultiplier(at(9))).toBe(2);
		expect(rentMultiplier(at(11))).toBe(3);
		expect(rentMultiplier(at(26))).toBe(8);
		expect(rentMultiplier(at(99))).toBe(8);
	});

	it("scales calculateRent, never mortgaged rent", () => {
		const owned = {
			...createGame(2),
			round: 9,
			properties: { 1: { ownerId: 0, tier: 0 as const, mortgaged: false } },
		};
		expect(calculateRent(owned, 1)).toBe(2 * 2); // Mercury base 2 ×2 (round 9)
		const mortgaged = {
			...owned,
			properties: { 1: { ownerId: 0, tier: 0 as const, mortgaged: true } },
		};
		expect(calculateRent(mortgaged, 1)).toBe(0);
	});
});

describe("rent", () => {
	it("charges base rent for an undeveloped property", () => {
		const state = own(createGame(2), 5, 0);
		expect(calculateRent(state, 5)).toBe(6); // Mars tier 0
	});

	it("doubles base rent when the owner holds the full unmortgaged pair", () => {
		let state = own(createGame(2), 5, 0);
		state = own(state, 6, 0);
		expect(calculateRent(state, 5)).toBe(12);
		expect(calculateRent(state, 6)).toBe(16);
		const half = own(state, 6, 0, 0, true);
		expect(calculateRent(half, 5)).toBe(6);
	});

	it("scales rent by development tier", () => {
		expect(calculateRent(own(createGame(2), 5, 0, 2), 5)).toBe(90);
		expect(calculateRent(own(createGame(2), 5, 0, 4), 5)).toBe(450);
	});

	it("returns 0 for unowned, mortgaged, and non-priced spaces", () => {
		expect(calculateRent(createGame(2), 5)).toBe(0);
		expect(calculateRent(own(createGame(2), 5, 0, 0, true), 5)).toBe(0);
		expect(calculateRent(createGame(2), 0)).toBe(0);
		expect(calculateRent(createGame(2), 4)).toBe(0);
	});

	it("scales Galaxy rent across 1–4 unmortgaged Galaxies, with a distinct 4-Galaxy tier", () => {
		let state = own(createGame(2), 3, 0);
		expect(calculateRent(state, 3)).toBe(25);
		state = own(state, 10, 0);
		expect(calculateRent(state, 3)).toBe(100);
		expect(galaxyCount(state, 0)).toBe(2);
		state = own(state, 17, 0);
		expect(calculateRent(state, 3)).toBe(200); // 3 Galaxies: Andromeda 3-Galaxy tier
		state = own(state, 24, 0);
		expect(galaxyCount(state, 0)).toBe(4);
		expect(calculateRent(state, 24)).toBe(640); // Triangulum 4-Galaxy tier, above the 3 tier
		expect(calculateRent(state, 3)).toBe(400); // Andromeda 4-Galaxy tier
		const mortgaged = own(state, 24, 0, 0, true);
		expect(calculateRent(mortgaged, 3)).toBe(200); // Andromeda 3-Galaxy tier, 3 unmortgaged left
		expect(calculateRent(mortgaged, 24)).toBe(0);
	});

	it("ownsFullPair requires both members unmortgaged", () => {
		let state = own(createGame(2), 5, 0);
		expect(ownsFullPair(state, 0, spaceAt(5))).toBe(false);
		state = own(state, 6, 0);
		expect(ownsFullPair(state, 0, spaceAt(5))).toBe(true);
		expect(ownsFullPair(state, 1, spaceAt(5))).toBe(false);
	});
});

describe("upgrade costs", () => {
	it("prices Outposts at half and the Starbase at full price", () => {
		const mars = spaceAt(5);
		expect(upgradeCost(mars, 0)).toBe(50);
		expect(upgradeCost(mars, 2)).toBe(50);
		expect(upgradeCost(mars, 3)).toBe(100);
		expect(upgradeCost(mars, 4)).toBeNull();
		expect(upgradeCost(spaceAt(3), 0)).toBeNull(); // Galaxies never develop
		expect(sellBackValue(mars, 1)).toBe(25);
		expect(sellBackValue(mars, 4)).toBe(50);
		expect(sellBackValue(mars, 0)).toBe(0);
	});
});

describe("buyProperty / payRent", () => {
	it("buys an unowned property and deducts the price", () => {
		const { state, ok } = buyProperty(createGame(2), 0, 5);
		expect(ok).toBe(true);
		expect(state.properties[5]).toEqual({ ownerId: 0, tier: 0, mortgaged: false });
		expect(state.players[0]?.credits).toBe(1400);
	});

	it("rejects buying owned, unaffordable, non-priced, or out-of-turn", () => {
		const owned = own(createGame(2), 5, 1);
		expect(buyProperty(owned, 0, 5).ok).toBe(false);
		expect(buyProperty(createGame(2, 50), 0, 5).ok).toBe(false);
		expect(buyProperty(createGame(2), 0, 0).ok).toBe(false);
		expect(buyProperty(createGame(2), 1, 5).ok).toBe(false);
	});

	it("transfers rent atomically and never partial-pays", () => {
		const state = {
			...withPlayers(own(createGame(2), 5, 0), [{ credits: 100 }, { credits: 100 }]),
			currentPlayerIndex: 1,
		};
		const broke = withPlayers(state, [{}, { credits: 5 }]);
		const failed = payRent(broke, 1, 5);
		expect(failed.ok).toBe(false);
		expect(failed.state).toBe(broke);
		const paid = payRent(state, 1, 5);
		expect(paid.ok).toBe(true);
		expect(paid.state.players[1]?.credits).toBe(94);
		expect(paid.state.players[0]?.credits).toBe(106);
	});

	it("payRent uses pair doubling and Galaxy scaling", () => {
		let state = own(createGame(2), 5, 0);
		state = { ...own(state, 6, 0), currentPlayerIndex: 1 };
		const paid = payRent(state, 1, 5);
		expect(paid.state.players[0]?.credits).toBe(1512);
		expect(paid.state.players[1]?.credits).toBe(1488);
	});
});

describe("buildUpgrade / sellUpgrade", () => {
	it("builds Outposts up to tier 3 without a pair", () => {
		let state = own(createGame(2), 5, 0);
		for (let i = 0; i < 3; i++) {
			const r = buildUpgrade(state, 0, 5);
			expect(r.ok).toBe(true);
			state = r.state;
		}
		expect(state.properties[5]?.tier).toBe(3);
		expect(state.players[0]?.credits).toBe(1350);
	});

	it("locks the Starbase without the pair and unlocks it with it", () => {
		const single = own(createGame(2), 5, 0, 3);
		expect(buildUpgrade(single, 0, 5).ok).toBe(false);
		const paired = own(single, 6, 0);
		const built = buildUpgrade(paired, 0, 5);
		expect(built.ok).toBe(true);
		expect(built.state.properties[5]?.tier).toBe(4);
		expect(built.state.players[0]?.credits).toBe(1400);
		expect(buildUpgrade(built.state, 0, 5).ok).toBe(false);
	});

	it("rejects building on Galaxies, mortgaged, or unowned property", () => {
		expect(buildUpgrade(own(createGame(2), 3, 0), 0, 3).ok).toBe(false);
		expect(buildUpgrade(own(createGame(2), 5, 0, 0, true), 0, 5).ok).toBe(false);
		expect(buildUpgrade(createGame(2), 0, 5).ok).toBe(false);
	});

	it("sells a development for 50% of its build cost", () => {
		const built = own(createGame(2), 5, 0, 2);
		const sold = sellUpgrade(built, 0, 5);
		expect(sold.ok).toBe(true);
		expect(sold.state.properties[5]?.tier).toBe(1);
		expect(sold.state.players[0]?.credits).toBe(1525);
		expect(sellUpgrade(own(createGame(2), 5, 0), 0, 5).ok).toBe(false);
	});
});

describe("mortgage / redeem", () => {
	it("pays half price on mortgage and charges the same on redeem", () => {
		const mortgaged = mortgageProperty(own(createGame(2), 5, 0), 0, 5);
		expect(mortgaged.ok).toBe(true);
		expect(mortgaged.state.properties[5]?.mortgaged).toBe(true);
		expect(mortgaged.state.players[0]?.credits).toBe(1550);
		const redeemed = redeemMortgage(mortgaged.state, 0, 5);
		expect(redeemed.ok).toBe(true);
		expect(redeemed.state.properties[5]?.mortgaged).toBe(false);
		expect(redeemed.state.players[0]?.credits).toBe(1500);
	});

	it("requires tier 0 to mortgage and affordability to redeem", () => {
		expect(mortgageProperty(own(createGame(2), 5, 0, 1), 0, 5).ok).toBe(false);
		const poor = withPlayers(own(createGame(2), 5, 0, 0, true), [{ credits: 10 }]);
		expect(redeemMortgage(poor, 0, 5).ok).toBe(false);
		expect(mortgageProperty(own(createGame(2), 5, 0, 0, true), 0, 5).ok).toBe(false);
	});
});

describe("computeLanding", () => {
	it("offers buy on any unowned priced space, even when unaffordable (auction trigger)", () => {
		const moved = rollDiceAndMove(createGame(2), roll(3, 2));
		expect(moved.result.landing).toEqual({ kind: "buy", spaceIndex: 5, price: 100 });
		const poor = rollDiceAndMove(createGame(2, 50), roll(3, 2));
		expect(poor.result.landing).toEqual({ kind: "buy", spaceIndex: 5, price: 100 });
	});

	it("offers upgrade, upgrade-locked, and rent after every move path", () => {
		const developed = own(createGame(2), 5, 0, 3);
		expect(computeLanding(withPlayers(developed, [{ position: 5 }]), 0)).toEqual({
			kind: "upgrade-locked",
			spaceIndex: 5,
			cost: 100,
		});
		const built = own(developed, 6, 0);
		expect(computeLanding(withPlayers(built, [{ position: 5 }]), 0)).toEqual({
			kind: "upgrade",
			spaceIndex: 5,
			nextTier: 4,
			cost: 100,
		});
		expect(computeLanding(withPlayers(own(createGame(2), 5, 0), [{ position: 5 }]), 0)).toEqual({
			kind: "upgrade",
			spaceIndex: 5,
			nextTier: 1,
			cost: 50,
		});
		const foreign = withPlayers(own(createGame(2), 5, 0), [{}, { position: 5 }]);
		expect(computeLanding(foreign, 1)).toEqual({
			kind: "rent",
			spaceIndex: 5,
			ownerId: 0,
			amount: 6,
		});
		// computeLanding is indexed by playerId (owner at Earth here, not a landing):
		expect(computeLanding(foreign, 0)).toEqual({ kind: "none" });
	});

	it("landing is none on corners/cards, for trapped players, and on mortgaged property", () => {
		const trapped = withPlayers(createGame(2), [{ position: 14, inBlackHole: true }]);
		expect(computeLanding(trapped, 0)).toEqual({ kind: "none" });
		expect(
			computeLanding(withPlayers(own(createGame(2), 5, 0, 0, true), [{ position: 5 }]), 1),
		).toEqual({
			kind: "none",
		});
		const card = rollDiceAndMove(createGame(2), roll(2, 2));
		expect(card.result.landing).toEqual({ kind: "card", spaceIndex: 4, deck: "anomaly" });
	});
});

describe("bankruptcy and victory", () => {
	it("transfers credits and properties as-is to a player creditor", () => {
		let state = own(withPlayers(createGame(2), [{ credits: 1500 }, { credits: 30 }]), 5, 1, 2);
		state = own(state, 3, 1);
		state = { ...state, currentPlayerIndex: 1 };
		const result = declareBankruptcy(state, 1, 0);
		expect(result.ok).toBe(true);
		expect(result.state.players[1]).toMatchObject({ bankrupt: true, credits: 0 });
		expect(result.state.players[0]?.credits).toBe(1530);
		expect(result.state.properties[5]).toEqual({ ownerId: 0, tier: 2, mortgaged: false });
		expect(result.state.properties[3]?.ownerId).toBe(0);
		expect(winnerId(result.state)).toBe(0);
	});

	it("releases properties to unowned when the creditor is the bank", () => {
		let state = own(withPlayers(createGame(2), [{ credits: 1500 }, { credits: 10 }]), 5, 1);
		state = { ...state, currentPlayerIndex: 1 };
		const result = declareBankruptcy(state, 1, null);
		expect(result.ok).toBe(true);
		expect(result.state.properties[5]).toBeUndefined();
		expect(winnerId(result.state)).toBe(0);
	});

	it("declareBankruptcy advances the turn to the next non-bankrupt player", () => {
		// 3 players: P1 goes bankrupt owing P0. The turn must move to P2
		// immediately — not stay on the debtor, not end on the creditor.
		let state = own(withPlayers(createGame(3), [{ credits: 1500 }, { credits: 30 }]), 3, 0);
		state = { ...state, currentPlayerIndex: 1, dice: [1, 2] };
		const result = declareBankruptcy(state, 1, 0);
		expect(result.ok).toBe(true);
		expect(result.state.currentPlayerIndex).toBe(2);
		expect(result.state.dice).toBeNull();
		expect(winnerId(result.state)).toBeNull();
	});

	it("declareBankruptcy skips already-bankrupt players and the next roll belongs to the survivor", () => {
		// P0 bankrupt already; P1 bankrupt owing P2 -> turn must land on P2,
		// and rolling must move P2 (REV-6: debtor kept rolling before).
		const state = {
			...withPlayers(createGame(3), [
				{ bankrupt: true, credits: 0 },
				{ credits: 10 },
				{ credits: 1500 },
			]),
			currentPlayerIndex: 1,
		};
		const { state: after, ok } = declareBankruptcy(state, 1, 2);
		expect(ok).toBe(true);
		expect(after.currentPlayerIndex).toBe(2);
		expect(after.players[1]).toMatchObject({ bankrupt: true, position: 0 });
		const { state: moved, result } = rollDiceAndMove(after, roll(3, 2));
		expect(result.playerId).toBe(2);
		expect(moved.players[1]?.position).toBe(0);
		expect(moved.players[2]?.position).toBe(5);
	});

	it("2-player bankruptcy lands on the sole survivor (winner)", () => {
		const state = { ...createGame(2), currentPlayerIndex: 1 };
		const result = declareBankruptcy(state, 1, 0);
		expect(result.state.currentPlayerIndex).toBe(0);
		expect(winnerId(result.state)).toBe(0);
	});

	it("guards against self-creditor, out-of-turn, and repeat bankruptcy", () => {
		const state = { ...createGame(2), currentPlayerIndex: 1 };
		expect(declareBankruptcy(state, 1, 1).ok).toBe(false);
		expect(declareBankruptcy(state, 0, 1).ok).toBe(false);
		const once = declareBankruptcy(state, 1, 0).state;
		expect(declareBankruptcy(once, 1, 0).ok).toBe(false);
		expect(winnerId(createGame(2))).toBeNull();
	});
});
