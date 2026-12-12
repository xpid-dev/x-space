import { describe, expect, it } from "vitest";
import { SPACE_BY_INDEX } from "./board";
import {
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	endTurn,
	fullColorPair,
	getActivePlayer,
	getWinner,
	mortgageProperty,
	passOnProperty,
	rentForGalaxy,
	rentForProperty,
	rollDiceAndMove,
	STARBASE_COST,
	STARTING_CREDITS,
	sellAllUpgrades,
	skipUpgrade,
	upgradeCost,
	upgradeRefund,
} from "./game";
import { type GameState, isGalaxy, isProperty, type Rng } from "./types";

/** Deterministic die-pair RNG: consumes two rng() calls per roll. */
function dice(d1: number, d2: number): Rng {
	const values = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01];
	let call = 0;
	return () => values[call++ % values.length];
}

/** Place the active player at a space in the current game state. */
function place(state: GameState, position: number, credits = STARTING_CREDITS): GameState {
	const idx = state.currentPlayerIndex;
	const players = state.players.map((p, i) => (i === idx ? { ...p, position, credits } : { ...p }));
	return { ...state, players };
}

/** Set an ownership record for a space. */
function withOwnership(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	upgrades = 0,
	mortgaged = false,
): GameState {
	return {
		...state,
		properties: {
			...state.properties,
			[spaceIndex]: { ownerId, upgrades, mortgaged },
		},
	};
}

describe("game setup", () => {
	it("starts with empty ownership and no pending interaction", () => {
		const state = createGame(2);
		expect(state.properties).toEqual({});
		expect(state.pendingInteraction).toBeNull();
	});
});

describe("owning a property on landing", () => {
	it("prompts for an unowned property and allows the purchase", () => {
		const state = place(createGame(2), 0);
		const next = rollDiceAndMove(state, dice(1, 1)); // land on 2 = Venus
		expect(next.pendingInteraction).toEqual({ kind: "buy", spaceIndex: 2 });

		const bought = buyProperty(next);
		expect(bought.pendingInteraction).toBeNull();
		expect(bought.players[0].credits).toBe(STARTING_CREDITS - 120);
		expect(bought.properties[2]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(bought.log.some((e) => e.text.includes("purchased Venus"))).toBe(true);
	});

	it("allows passing on an unowned property", () => {
		const state = place(createGame(2), 0);
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.pendingInteraction?.kind).toBe("buy");

		const passed = passOnProperty(next);
		expect(passed.pendingInteraction).toBeNull();
		expect(passed.properties).toEqual({});
		expect(passed.log.some((e) => e.text.includes("passed on Venus"))).toBe(true);
	});

	it("refuses to buy an unaffordable property", () => {
		const state = place(createGame(2), 0, 50);
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.pendingInteraction?.kind).toBe("buy");
		const result = buyProperty(next);
		expect(result).toBe(next); // unchanged
		expect(getActivePlayer(result).credits).toBe(50);
	});

	it("blocks rolls while a prompt is pending", () => {
		const state = place(createGame(2), 0);
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.pendingInteraction?.kind).toBe("buy");
		// A second roll is blocked, not applied.
		expect(rollDiceAndMove(next, dice(1, 1))).toBe(next);
	});

	it("buys a galaxy", () => {
		const state = place(createGame(2), 1);
		const next = rollDiceAndMove(state, dice(1, 1)); // 1 → 3 (Andromeda)
		expect(next.pendingInteraction).toEqual({ kind: "buy", spaceIndex: 3 });

		const bought = buyProperty(next);
		expect(bought.properties[3]).toMatchObject({ ownerId: 1, upgrades: 0 });
		expect(bought.players[0].credits).toBe(STARTING_CREDITS - 200);
	});
});

describe("rent calculation", () => {
	it("transfers the base rent when landing on another player's property", () => {
		const owned = withOwnership(createGame(2), 5, 2); // Mars owned by P2
		const state = place(owned, 1);
		const next = rollDiceAndMove(state, dice(3, 1)); // 1 → 5 (Mars)
		expect(next.pendingInteraction).toBeNull();
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 7);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 7);
	});

	it("applies the 2× System Bonus with a full color pair", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars
		state = withOwnership(state, 6, 2); // Phobos
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(3, 1)); // 1 → 5
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 14);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 14);
	});

	it("scales rent by the upgrade tier", () => {
		let state = withOwnership(createGame(2), 5, 2, 2); // Mars, 2 Outposts
		state = withOwnership(state, 6, 2, 0); // full pair
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(3, 1)); // 1 → 5
		// Tier 2 rent = 21, × 2 pair bonus = 42
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 42);
	});

	it("does not double rent when the pair is broken by a mortgaged partner", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars
		state = withOwnership(state, 6, 2, 0, true); // Phobos mortgaged
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(3, 1));
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 7);
	});

	it("collects 0 rent on a mortgaged property", () => {
		const owned = withOwnership(createGame(2), 5, 2, 0, true);
		const state = place(owned, 1);
		const next = rollDiceAndMove(state, dice(3, 1));
		expect(next.pendingInteraction).toBeNull();
		expect(next.players[0].credits).toBe(STARTING_CREDITS);
		expect(next.players[1].credits).toBe(STARTING_CREDITS);
	});

	it("scales Galaxy rent by the total number of owned Galaxies", () => {
		let state = withOwnership(createGame(2), 3, 2); // Andromeda
		state = withOwnership(state, 10, 2); // Whirlpool — 2 galaxies owned
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(1, 1)); // 1 → 3
		// Base Andromeda rent 40 × 2 = 80
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 80);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 80);
	});

	it("scales Galaxy rent by 4× with three owned galaxies", () => {
		let state = withOwnership(createGame(2), 3, 2); // Andromeda
		state = withOwnership(state, 10, 2); // Whirlpool
		state = withOwnership(state, 17, 2); // Sombrero
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(1, 1)); // 1 → 3
		// Base Andromeda rent 40 × 4 = 160
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 160);
	});

	it("scales Galaxy rent by 8× with all four owned galaxies", () => {
		let state = withOwnership(createGame(2), 3, 2); // Andromeda
		state = withOwnership(state, 10, 2); // Whirlpool
		state = withOwnership(state, 17, 2); // Sombrero
		state = withOwnership(state, 24, 2); // Triangulum — 4 galaxies
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(1, 1)); // 1 → 3
		// Base Andromeda rent 40 × 8 = 320
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 320);
		expect(next.players[1].credits).toBe(STARTING_CREDITS + 320);
	});

	it("excludes a mortgaged Galaxy from the scaling count", () => {
		let state = withOwnership(createGame(2), 3, 2); // Andromeda (active)
		state = withOwnership(state, 10, 2, 0, true); // Whirlpool (mortgaged)
		state = place(state, 1);
		const next = rollDiceAndMove(state, dice(1, 1)); // 1 → 3
		// One active Galaxy → 40 × 1 = 40
		expect(next.players[0].credits).toBe(STARTING_CREDITS - 40);
	});
});

describe("on-landing upgrades", () => {
	it("suggests an Outpost build on landing on your own property", () => {
		const owned = withOwnership(createGame(2), 2, 1); // Venus by player 1
		const state = place(owned, 0);
		const next = rollDiceAndMove(state, dice(1, 1)); // land on 2
		expect(next.pendingInteraction).toEqual({ kind: "upgrade", spaceIndex: 2 });

		const built = buildUpgrade(next);
		expect(built.pendingInteraction).toBeNull();
		expect(built.properties[2].upgrades).toBe(1);
		expect(built.players[0].credits).toBe(STARTING_CREDITS - upgradeCost(1));
	});

	it("builds a Starbase when the full color pair is owned", () => {
		let state = withOwnership(createGame(2), 1, 1, 3); // Mercury, 3 Outposts
		state = withOwnership(state, 2, 1, 3); // Venus, 3 Outposts — full pair
		state = place(state, 0);
		const next = rollDiceAndMove(state, dice(1, 1)); // land on 2 = Venus
		expect(next.pendingInteraction).toEqual({ kind: "upgrade", spaceIndex: 2 });

		const built = buildUpgrade(next);
		expect(built.properties[2].upgrades).toBe(4); // Starbase
		expect(built.players[0].credits).toBe(STARTING_CREDITS - STARBASE_COST);
	});

	it("requires the full color pair for the Starbase (tier 4)", () => {
		const state = withOwnership(createGame(2), 2, 1, 3); // Venus, 3 Outposts, no pair
		const placed = place(state, 0);
		const next = rollDiceAndMove(placed, dice(1, 1)); // land on 2
		// No pair → no build offered, tier unchanged.
		expect(next.pendingInteraction).toBeNull();
		expect(next.properties[2].upgrades).toBe(3);
	});

	it("skips the upgrade prompt when the player declines", () => {
		const owned = withOwnership(createGame(2), 2, 1);
		const state = place(owned, 0);
		const next = rollDiceAndMove(state, dice(1, 1));
		const skipped = skipUpgrade(next);
		expect(skipped.pendingInteraction).toBeNull();
		expect(skipped.properties[2].upgrades).toBe(0);
		expect(skipped.log.some((e) => e.text.includes("skipped building on Venus"))).toBe(true);
	});

	it("refuses to build when the upgrade is unaffordable", () => {
		const state = withOwnership(createGame(2), 2, 1, 0);
		const placed = place(state, 0, 30); // only 30 CR, Outpost 1 costs 60
		const next = rollDiceAndMove(placed, dice(1, 1));
		expect(next.pendingInteraction?.kind).toBe("upgrade");
		const result = buildUpgrade(next);
		expect(result).toBe(next); // unchanged
		expect(result.pendingInteraction).toEqual({ kind: "upgrade", spaceIndex: 2 });
	});

	it("does not offer an upgrade when the tier is maxed", () => {
		let state = withOwnership(createGame(2), 2, 1, 4); // Venus: Starbase (max)
		state = place(state, 0);
		const next = rollDiceAndMove(state, dice(1, 1));
		expect(next.pendingInteraction).toBeNull();
	});

	it("does not offer an upgrade on a mortgaged property", () => {
		const state = withOwnership(createGame(2), 2, 1, 0, true); // Venus mortgaged
		const next = rollDiceAndMove(place(state, 0), dice(1, 1));
		expect(next.pendingInteraction).toBeNull();
	});

	it("does not offer an upgrade on your own galaxy", () => {
		const state = withOwnership(createGame(2), 3, 1); // Andromeda by P1
		const placed = place(state, 1);
		const next = rollDiceAndMove(placed, dice(1, 1)); // 1 → 3 = Andromeda
		expect(next.pendingInteraction).toBeNull();
	});
});

describe("liquidation", () => {
	it("liquidates upgrades to pay the rent", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars owned by P2
		state = withOwnership(state, 2, 1, 2); // Venus owned by P1 with 2 Outposts
		state = place(state, 1, 5); // 5 credits
		const next = rollDiceAndMove(state, dice(3, 1)); // 1 → 5 (Mars, rent 7)
		expect(next.pendingInteraction?.kind).toBe("liquidate");
		expect(next.players[0].credits).toBe(5);

		const sold = sellAllUpgrades(next);
		// Refund: 30 (outpost 1) + 50 (outpost 2) = 80 → 85; 85 ≥ 7 → pay rent
		expect(sold.pendingInteraction).toBeNull();
		expect(sold.properties[2].upgrades).toBe(0);
		expect(sold.players[0].credits).toBe(85 - 7);
		expect(sold.players[1].credits).toBe(STARTING_CREDITS + 7);
	});

	it("mortgages a property to pay the rent", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars owned by P2
		state = withOwnership(state, 2, 1, 0); // Venus owned by P1, no upgrades
		state = place(state, 1, 5); // 5 credits
		const next = rollDiceAndMove(state, dice(3, 1)); // 1 → 5
		expect(next.pendingInteraction?.kind).toBe("liquidate");

		const mortgaged = mortgageProperty(next, 2); // 50% of 120 = 60
		expect(mortgaged.pendingInteraction).toBeNull();
		expect(mortgaged.properties[2].mortgaged).toBe(true);
		expect(mortgaged.players[0].credits).toBe(65 - 7);
		expect(mortgaged.players[1].credits).toBe(STARTING_CREDITS + 7);
	});

	it("keeps the liquidation prompt open while still short", () => {
		// The Moon owned by P2 (rent 30, no pair); P1 owns nothing and is broke
		const bigState = withOwnership(createGame(2), 27, 2, 0);
		const big = rollDiceAndMove(place(bigState, 25, 5), dice(1, 1)); // 25 → 27
		expect(big.pendingInteraction?.kind).toBe("liquidate");
		const short = sellAllUpgrades(big);
		expect(short).toBe(big); // nothing to sell — prompt stays open
		expect(short.pendingInteraction?.kind).toBe("liquidate");
	});

	it("sold out upgrades report a no-op when there is nothing to sell", () => {
		const owned = withOwnership(createGame(2), 5, 2);
		const state = place(owned, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		expect(next.pendingInteraction?.kind).toBe("liquidate");
		expect(sellAllUpgrades(next)).toBe(next);
	});

	it("bankrupts the active player and transfers credits to the creditor", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars owned by P2
		state = withOwnership(state, 2, 1, 2); // Venus owned by P1 with 2 Outposts
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		expect(next.pendingInteraction?.kind).toBe("liquidate");

		const bankrupt = declareBankruptcy(next);
		expect(bankrupt.pendingInteraction).toBeNull();
		expect(bankrupt.players[0].eliminated).toBe(true);
		expect(bankrupt.players[0].credits).toBe(0);
		expect(bankrupt.players[1].credits).toBe(STARTING_CREDITS + 5);
		expect(bankrupt.properties[2]).toBeUndefined(); // Venus released
		expect(bankrupt.properties[5]).toBeDefined(); // Mars still held by P2
	});

	it("releases all upgrades when a player goes bankrupt", () => {
		let state = withOwnership(createGame(2), 5, 2);
		state = withOwnership(state, 2, 1, 3); // Venus by P1 with 3 Outposts
		state = withOwnership(state, 1, 1, 1); // Mercury by P1 with 1 Outpost
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		const bankrupt = declareBankruptcy(next);
		expect(bankrupt.properties[2]).toBeUndefined();
		expect(bankrupt.properties[1]).toBeUndefined();
		expect(bankrupt.properties[5]).toBeDefined();
	});
});

describe("victory", () => {
	it("detects the last surviving player and logs the victory", () => {
		let state = withOwnership(createGame(2), 5, 2); // Mars owned by P2
		state = withOwnership(state, 2, 1, 0);
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		const bankrupt = declareBankruptcy(next);
		expect(getWinner(bankrupt)?.id).toBe(2);
		expect(bankrupt.log.some((e) => e.text.includes("last ship standing"))).toBe(true);
	});

	it("blocks further play once there is a winner", () => {
		let state = withOwnership(createGame(2), 5, 2);
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		const bankrupt = declareBankruptcy(next);
		expect(rollDiceAndMove(bankrupt, dice(1, 1))).toBe(bankrupt);
	});

	it("does not declare a winner while multiple players remain", () => {
		let state = withOwnership(createGame(3), 5, 3);
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		const bankrupt = declareBankruptcy(next);
		expect(getWinner(bankrupt)).toBeNull();
	});

	it("advances the turn to the next active player after bankruptcy", () => {
		let state = withOwnership(createGame(3), 5, 3);
		state = place(state, 1, 5);
		const next = rollDiceAndMove(state, dice(3, 1));
		const bankrupt = declareBankruptcy(next);
		expect(bankrupt.players[0].eliminated).toBe(true);
		// The turn moves past the bankrupt player to the next active one
		expect(bankrupt.currentPlayerIndex).toBe(1);
		expect(bankrupt.players[1].eliminated).toBe(false);
	});
});

describe("engine helpers", () => {
	it("exposes upgrade cost/refund tables", () => {
		expect(upgradeCost(1)).toBe(60);
		expect(upgradeCost(4)).toBe(STARBASE_COST);
		expect(upgradeRefund(3)).toBe(80);
		expect(upgradeRefund(4)).toBe(Math.floor(STARBASE_COST * 0.5));
	});

	it("rents match the rentTiers with a full pair doubled", () => {
		let state = withOwnership(createGame(2), 1, 1, 1); // Mercury, 1 Outpost
		state = withOwnership(state, 2, 1, 0); // full pair
		const mercury = SPACE_BY_INDEX[1];
		if (!isProperty(mercury)) throw new Error("Expected Mercury to be a property");
		expect(fullColorPair(state, mercury, 1)).toBe(true);
		expect(rentForProperty(state, mercury, 1)).toBe(20); // base 10 × 2
	});

	it("reports galaxy rent with and without a mortgaged partner", () => {
		let state = withOwnership(createGame(2), 3, 2); // Andromeda by P2 (active)
		const andromeda = SPACE_BY_INDEX[3];
		if (!isGalaxy(andromeda)) throw new Error("Expected Andromeda to be a galaxy");
		expect(rentForGalaxy(state, andromeda, 2)).toBe(40);
		state = withOwnership(state, 10, 2, 0, true); // Whirlpool mortgaged
		expect(rentForGalaxy(state, andromeda, 2)).toBe(40); // mortgaged excluded
	});
});

describe("turn rotation under prompts", () => {
	it("keeps the turn blocked while a prompt is pending", () => {
		const state = place(createGame(2), 0);
		const next = rollDiceAndMove(state, dice(1, 1)); // lands on Venus → buy prompt
		expect(next.pendingInteraction?.kind).toBe("buy");
		expect(endTurn(next)).toBe(next);
	});
});
