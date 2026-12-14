import { describe, expect, it } from "vitest";
import { SPACES } from "./board";
import { GALAXY_PRICE, MAX_OUTPOSTS, outpostCost, starbaseCost } from "./economy";
import {
	buildUpgrade,
	buySpace,
	createGame,
	declareBankruptcy,
	endTurn,
	mortgageSpace,
	passSpace,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import type { GameState, PropertySpace, Rng } from "./types";

/** Build an RNG that returns dice values 1..6 in order (via their internal float). */
const rngForDice = (...dice: number[]): Rng => {
	let i = 0;
	return () => {
		const d = dice[i % dice.length];
		i++;
		return (d - 1) / 6 + 0.01;
	};
};

/** Clone the state and place a player at a given space. */
const at = (state: GameState, playerId: number, position: number): GameState => {
	const copy = structuredClone(state);
	copy.players[playerId].position = position;
	return copy;
};

/** Clone the state and set a player's credits. */
const withCredits = (state: GameState, playerId: number, credits: number): GameState => {
	const copy = structuredClone(state);
	copy.players[playerId].credits = credits;
	return copy;
};

/** Clone the state and mark `ownerId` as owning `spaceIds` (with optional outposts/starbase). */
const withOwnership = (
	state: GameState,
	ownerId: number,
	spaceIds: number[],
	outposts = 0,
	starbase = false,
): GameState => {
	const copy = structuredClone(state);
	for (const id of spaceIds) {
		copy.properties[id] = { ownerId, outposts, starbase };
	}
	return copy;
};

describe("createGame: economy state", () => {
	it("initializes purchasable spaces with unowned records", () => {
		const state = createGame(2);
		const purchasable = SPACES.filter((s) => s.kind === "property" || s.kind === "galaxy");
		expect(purchasable.length).toBe(20); // 16 properties + 4 galaxies
		for (const space of purchasable) {
			expect(state.properties[space.id]).toEqual({ ownerId: null, outposts: 0, starbase: false });
		}
		expect(state.players.every((p) => p.bankrupt === false)).toBe(true);
		expect(state.pendingPurchase).toBeNull();
		expect(state.pendingUpgrade).toBeNull();
		expect(state.pendingLiquidation).toBeNull();
		expect(state.victory).toBeNull();
		expect(state.rolledThisTurn).toBe(false);
	});
});

describe("buy / pass", () => {
	it("prompts the player to buy an unowned property and buys it", () => {
		const result = rollDiceAndMove(createGame(2), rngForDice(1, 1)); // total 2 → land on 2 (Venus)
		expect(result.state.players[0].position).toBe(2);
		expect(result.state.pendingPurchase).toEqual({ spaceId: 2, price: 80 });

		const bought = buySpace(result.state);
		expect(bought.state.players[0].credits).toBe(1500 - 80);
		expect(bought.state.properties[2].ownerId).toBe(0);
		expect(bought.state.pendingPurchase).toBeNull();
		expect(bought.events.find((e) => e.type === "purchase")).toBeTruthy();
	});

	it("disables buying when the player cannot afford the space", () => {
		const result = rollDiceAndMove(withCredits(createGame(2), 0, 50), rngForDice(1, 1));
		expect(result.state.pendingPurchase).toEqual({ spaceId: 2, price: 80 });
		const bought = buySpace(result.state);
		expect(bought.events).toHaveLength(0);
		expect(bought.state.players[0].credits).toBe(50);
		expect(bought.state.properties[2].ownerId).toBeNull();
		expect(bought.state.pendingPurchase).toBeTruthy(); // dialog stays open
	});

	it("passing leaves the space unowned and clears the prompt", () => {
		const result = rollDiceAndMove(createGame(2), rngForDice(1, 1));
		const passed = passSpace(result.state);
		expect(passed.state.pendingPurchase).toBeNull();
		expect(passed.state.properties[2].ownerId).toBeNull();
		expect(passed.state.players[0].credits).toBe(1500);
	});

	it("prompts to buy an unowned Galaxy and buys it at the flat galaxy price", () => {
		// Land on Andromeda (3): start at 2, total 1 is impossible — start at 0, total 3 (1+2).
		const result = rollDiceAndMove(createGame(2), rngForDice(1, 2));
		expect(result.state.players[0].position).toBe(3);
		expect(result.state.pendingPurchase).toEqual({ spaceId: 3, price: GALAXY_PRICE });
		const bought = buySpace(result.state);
		expect(bought.state.properties[3].ownerId).toBe(0);
		expect(bought.state.players[0].credits).toBe(1500 - GALAXY_PRICE);
	});
});

describe("rent scaling", () => {
	it("pays base rent when landing on another player's property", () => {
		// Player 2 owns Mercury (1). Player 1 starts at 27 (Moon) and wraps around Earth,
		// so the Earth mission grant (+200) is also applied on this roll.
		const start = withOwnership(at(createGame(2), 0, 27), 1, [1]);
		const result = rollDiceAndMove(start, rngForDice(1, 1));
		expect(result.state.players[0].position).toBe(1);
		expect(result.state.players[0].credits).toBe(1500 + 200 - 20);
		expect(result.state.players[1].credits).toBe(1500 + 20);
		const event = result.events.find((e) => e.type === "rent");
		expect(event).toBeTruthy();
	});

	it("doubles rent when the owner holds both properties in a color pair (System Bonus)", () => {
		// Player 2 owns Mercury + Venus (pair "Inner Rock"). Player 1 lands on Mercury (1).
		const start = withOwnership(at(createGame(2), 0, 27), 1, [1, 2]);
		const result = rollDiceAndMove(start, rngForDice(1, 1));
		expect(result.state.players[0].credits).toBe(1500 + 200 - 40); // 2x of 20
		expect(result.state.players[1].credits).toBe(1500 + 40);
	});

	it("scales rent with outpost count", () => {
		// Player 2 owns Mercury with 1 outpost → tier 1 = 40.
		const result = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 27), 1, [1], 1),
			rngForDice(1, 1),
		);
		expect(result.state.players[0].credits).toBe(1500 + 200 - 40);
		// Player 2 owns Mercury with 2 outposts → tier 2 = 66.
		const heavy = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 27), 1, [1], 2),
			rngForDice(1, 1),
		);
		expect(heavy.state.players[0].credits).toBe(1500 + 200 - 66);
	});

	it("scales rent with a Starbase (tier 3)", () => {
		const result = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 27), 1, [1], 0, true),
			rngForDice(1, 1),
		);
		expect(result.state.players[0].credits).toBe(1500 + 200 - 102);
	});

	it("doubles Starbase rent on a full color pair", () => {
		const start = withOwnership(at(createGame(2), 0, 27), 1, [1], 0, true);
		const result = rollDiceAndMove(withOwnership(start, 1, [2], 0, false), rngForDice(1, 1));
		expect(result.state.players[0].credits).toBe(1500 + 200 - 204); // 2x of 102
	});

	it("scales Galaxy rent by total galaxies owned (1→25, 2→50, 3→100, 4→200)", () => {
		// Land on Whirlpool (10): start at 2 → ... from 8.
		const s1 = rollDiceAndMove(withOwnership(at(createGame(2), 0, 8), 1, [10]), rngForDice(1, 1));
		expect(s1.state.players[0].position).toBe(10);
		expect(s1.state.players[0].credits).toBe(1500 - 25);

		const s2 = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 8), 1, [3, 10]),
			rngForDice(1, 1),
		);
		expect(s2.state.players[0].credits).toBe(1500 - 50);

		const s3 = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 8 + 10), 1, [3, 10, 17]),
			rngForDice(1, 1),
		);
		// from 18 → 20 lands on 20, not 17 — fix: from 15 → 17.
		const s3b = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 15), 1, [3, 10, 17]),
			rngForDice(1, 1),
		);
		expect(s3b.state.players[0].position).toBe(17);
		expect(s3b.state.players[0].credits).toBe(1500 - 100);

		const s4 = rollDiceAndMove(
			withOwnership(at(createGame(2), 0, 22), 1, [3, 10, 17, 24]),
			rngForDice(1, 1),
		);
		expect(s4.state.players[0].position).toBe(24);
		expect(s4.state.players[0].credits).toBe(1500 - 200);
		void s3;
	});
});

describe("on-landing upgrades", () => {
	it("offers an upgrade prompt when landing on an owned property", () => {
		const state = withOwnership(at(createGame(2), 0, 0), 0, [2]);
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		expect(result.state.players[0].position).toBe(2);
		expect(result.state.pendingUpgrade).toEqual({ spaceId: 2 });
		expect(result.state.pendingPurchase).toBeNull();
	});

	it("builds outposts for 40% of the price, up to 3", () => {
		const state = withOwnership(at(createGame(2), 0, 0), 0, [2]);
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		const after1 = buildUpgrade(result.state, "outpost");
		expect(after1.state.properties[2].outposts).toBe(1);
		expect(after1.state.players[0].credits).toBe(1500 - outpostCost(SPACES[2] as PropertySpace));

		const after2 = buildUpgrade(after1.state, "outpost");
		expect(after2.state.properties[2].outposts).toBe(2);

		const after3 = buildUpgrade(after2.state, "outpost");
		expect(after3.state.properties[2].outposts).toBe(MAX_OUTPOSTS);

		const after4 = buildUpgrade(after3.state, "outpost");
		expect(after4.events).toHaveLength(0); // 4th outpost not allowed
		expect(after4.state.properties[2].outposts).toBe(MAX_OUTPOSTS);
	});

	it("unlocks Starbase only after 3 Outposts and a full pair", () => {
		// Own only Venus (2) — pair NOT owned.
		const s1 = withOwnership(at(createGame(2), 0, 0), 0, [2], 3);
		const result = rollDiceAndMove(s1, rngForDice(1, 1));
		expect(result.state.pendingUpgrade).toBeTruthy();
		const built = buildUpgrade(result.state, "starbase");
		expect(built.events).toHaveLength(0); // pair not owned → no starbase
		expect(built.state.properties[2].starbase).toBe(false);

		// Now own the full pair and have 3 outposts on Venus → Starbase works.
		const s2 = withOwnership(at(createGame(2), 0, 0), 0, [2, 1], 3);
		const result2 = rollDiceAndMove(s2, rngForDice(1, 1));
		expect(result2.state.pendingUpgrade).toBeTruthy();
		const built2 = buildUpgrade(result2.state, "starbase");
		expect(built2.state.properties[2].starbase).toBe(true);
		expect(built2.state.properties[2].outposts).toBe(0);
		expect(built2.state.players[0].credits).toBe(1500 - starbaseCost(SPACES[2] as PropertySpace));
	});

	it("does not build upgrades past pair requirement or on-galaxy (no upgrades on galaxies)", () => {
		const s = withOwnership(at(createGame(2), 0, 0), 0, [3]); // own Andromeda
		const result = rollDiceAndMove(s, rngForDice(1, 2)); // total 3 → land on 3
		expect(result.state.players[0].position).toBe(3);
		expect(result.state.pendingUpgrade).toBeNull();
	});
});

describe("liquidation & bankruptcy", () => {
	// Player 0 starts at 3 (Andromeda) and lands on 5 (Mars, owned by player 1).
	const landOnMars = (credits: number) => {
		const s = withOwnership(at(createGame(2), 0, 3), 1, [5]);
		return withCredits(s, 0, credits);
	};

	it("opens liquidation when the rent is unaffordable", () => {
		const result = rollDiceAndMove(landOnMars(10), rngForDice(1, 1));
		expect(result.state.pendingLiquidation).toEqual({ spaceId: 5, creditorId: 1, rentOwed: 33 });
	});

	it("sells an outpost and auto-pays rent when affordable", () => {
		// Player 0 owns Vesta (9) with 1 outpost.
		const s = withCredits(withOwnership(landOnMars(10), 0, [9], 1), 0, 10);
		const result = rollDiceAndMove(s, rngForDice(1, 1));
		expect(result.state.pendingLiquidation).toBeTruthy();
		const sold = sellUpgrade(result.state, 9, "outpost");
		expect(sold.state.properties[9].outposts).toBe(0);
		expect(sold.state.pendingLiquidation).toBeNull(); // rent auto-paid
		expect(sold.state.players[0].credits).toBe(10 + 32 - 33);
		expect(sold.state.players[1].credits).toBe(1500 + 33);
	});

	it("mortgages a property and auto-pays rent when affordable", () => {
		// Player 0 owns Ceres (8), no outposts.
		const s = withCredits(withOwnership(landOnMars(10), 0, [8]), 0, 10);
		const result = rollDiceAndMove(s, rngForDice(1, 1));
		expect(result.state.pendingLiquidation).toBeTruthy();
		const mortgaged = mortgageSpace(result.state, 8);
		expect(mortgaged.state.properties[8].ownerId).toBeNull();
		expect(mortgaged.state.players[0].credits).toBe(10 + 70 - 33);
		expect(mortgaged.state.pendingLiquidation).toBeNull();
	});

	it("declares bankruptcy: credits flow to the creditor, properties release, and the turn skips", () => {
		const s = withCredits(withOwnership(landOnMars(10), 0, [8]), 0, 10);
		const result = rollDiceAndMove(s, rngForDice(1, 1));
		expect(result.state.pendingLiquidation).toBeTruthy();
		const bankrupt = declareBankruptcy(result.state);
		expect(bankrupt.state.players[0].bankrupt).toBe(true);
		expect(bankrupt.state.players[0].credits).toBe(0);
		expect(bankrupt.state.players[1].credits).toBe(1500 + 10);
		expect(bankrupt.state.properties[8].ownerId).toBeNull(); // Ceres released
		expect(bankrupt.state.victory).toEqual({ winnerId: 1, reason: "last-standing" }); // only player 2 left
	});

	it("skips the bankrupt player and advances the turn in a 3-player match", () => {
		let s = withOwnership(at(createGame(3), 0, 3), 1, [5]);
		s = withOwnership(s, 0, [8]);
		s = withCredits(s, 0, 10);
		const result = rollDiceAndMove(s, rngForDice(1, 1));
		const bankrupt = declareBankruptcy(result.state);
		expect(bankrupt.state.players[0].bankrupt).toBe(true);
		expect(bankrupt.state.victory).toBeNull(); // players 2 and 3 remain
		expect(bankrupt.state.currentPlayerIndex).toBe(1); // 2's turn next
		expect(bankrupt.state.players[0].credits).toBe(0);
		expect(bankrupt.state.properties[8].ownerId).toBeNull();
	});

	it("blocks endTurn and rolls once victory exists", () => {
		const state = { ...createGame(2), victory: { winnerId: 0 } } as GameState;
		const ended = endTurn(state);
		expect(ended).toBe(state);
		const rolled = rollDiceAndMove(state, rngForDice(1, 1));
		expect(rolled.events).toHaveLength(0);
		expect(rolled.path).toHaveLength(0);
	});
});

describe("endTurn: rotation", () => {
	it("skips bankrupt players", () => {
		const state = createGame(4);
		state.players[0].bankrupt = true;
		state.currentPlayerIndex = 0;
		const ended = endTurn(state);
		expect(ended.currentPlayerIndex).toBe(1);
	});

	it("blocks endTurn while a forced dialog is open, then resets rolledThisTurn", () => {
		const result = rollDiceAndMove(createGame(2), rngForDice(1, 1));
		expect(result.state.rolledThisTurn).toBe(true);
		const blocked = endTurn(result.state);
		expect(blocked).toBe(result.state); // no-op — purchase dialog still open
		const passed = passSpace(result.state);
		expect(endTurn(passed.state).rolledThisTurn).toBe(false);
	});
});
