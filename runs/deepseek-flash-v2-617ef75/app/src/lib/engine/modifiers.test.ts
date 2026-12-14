import { describe, expect, it } from "vitest";
import { BOARD, STARTING_CREDITS } from "./board";
import { buyTakeover, passTakeover, playerNetWorth } from "./economy";
import { createGame, endTurn, rollDiceAndMove, TURN_LIMIT_ROUNDS } from "./game";
import type { GameState, Holding, Player } from "./types";

function seededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x100000000;
	};
}

function setHolding(state: GameState, spaceIndex: number, holding: Holding): GameState {
	return {
		...state,
		holdings: state.holdings.map((current, index) => (index === spaceIndex ? holding : current)),
	};
}

function own(state: GameState, spaceIndex: number, ownerId: number, upgrades = 0): GameState {
	return setHolding(state, spaceIndex, { ownerId, upgrades, mortgaged: false });
}

function withPlayer(state: GameState, playerIndex: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === playerIndex ? { ...player, ...patch } : player,
		),
	};
}

describe("pre-game setup identity and defaults", () => {
	it("leaves all optional modifiers OFF by default", () => {
		const state = createGame(2, { rng: seededRng(1) });
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state.holdings.every((holding) => holding.ownerId === null)).toBe(true);
		expect(state.winnerId).toBeNull();
		expect(state.victoryReason).toBeNull();
	});

	it("supports custom names, colors, and ship icons", () => {
		const state = createGame(3, {
			players: [
				{ name: "Nova", colorIndex: 2, shipIcon: "telescope" },
				{ name: "  Vega  ", colorIndex: 0, shipIcon: "orbit" },
				{ name: "", colorIndex: 99, shipIcon: "rocket" },
			],
			rng: seededRng(2),
		});
		expect(state.players[0]).toMatchObject({
			name: "Nova",
			colorIndex: 2,
			shipIcon: "telescope",
		});
		expect(state.players[1]).toMatchObject({
			name: "Vega",
			colorIndex: 0,
			shipIcon: "orbit",
		});
		expect(state.players[2]).toMatchObject({
			name: "Player 3",
			colorIndex: 2,
			shipIcon: "rocket",
		});
		expect(state.players.every((player) => player.keptCards.length === 0)).toBe(true);
	});
});

describe("Quick Start modifier", () => {
	it.each([2, 3, 4] as const)(
		"deals 2 unique unowned planet/moon properties to each of %i pilots",
		(count) => {
			const state = createGame(count, {
				modifiers: { quickStart: true },
				rng: seededRng(17),
			});
			const owned = state.holdings
				.map((holding, index) => ({ holding, index }))
				.filter(({ holding }) => holding.ownerId !== null);
			expect(owned).toHaveLength(count * 2);
			expect(new Set(owned.map(({ index }) => index)).size).toBe(count * 2);
			for (const { holding, index } of owned) {
				const space = BOARD[index];
				expect(space?.kind).toBe("property");
				expect(holding.upgrades).toBe(0);
				expect(holding.mortgaged).toBe(false);
			}
			for (let playerId = 0; playerId < count; playerId++) {
				expect(owned.filter(({ holding }) => holding.ownerId === playerId)).toHaveLength(2);
				expect(state.players[playerId]?.credits).toBe(STARTING_CREDITS);
			}
		},
	);

	it("does not deal properties when Quick Start is off", () => {
		const state = createGame(4, { modifiers: { quickStart: false }, rng: seededRng(17) });
		expect(state.holdings.every((holding) => holding.ownerId === null)).toBe(true);
	});
});

describe("Turn Limit modifier", () => {
	it("ends the match after 20 rounds and crowns the highest net worth", () => {
		let state = createGame(2, {
			modifiers: { turnLimit: true },
			rng: seededRng(4),
		});
		// Player 0: 100 CR + Mars (100) = 200. Player 1: 50 CR + Jupiter (180) + 1 Outpost (90) = 320.
		state = withPlayer(state, 0, { credits: 100 });
		state = withPlayer(state, 1, { credits: 50 });
		state = own(state, 5, 0);
		state = own(state, 12, 1, 1);
		expect(playerNetWorth(state, 0)).toBe(200);
		expect(playerNetWorth(state, 1)).toBe(320);

		for (let i = 0; i < (TURN_LIMIT_ROUNDS - 1) * 2; i++) {
			state = endTurn(state);
		}
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.winnerId).toBeNull();

		state = endTurn(state);
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.winnerId).toBeNull();

		state = endTurn(state);
		expect(state.winnerId).toBe(1);
		expect(state.victoryReason).toBe("turn-limit");
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.turnPhase).toBe("end");
		expect(state.round).toBe(TURN_LIMIT_ROUNDS);
		expect(endTurn(state)).toBe(state);
	});

	it("breaks net-worth ties by credits on hand, then seat order", () => {
		let creditsTie = createGame(2, { modifiers: { turnLimit: true }, rng: seededRng(4) });
		creditsTie = withPlayer(creditsTie, 0, { credits: 100 });
		creditsTie = withPlayer(creditsTie, 1, { credits: 200 });
		// Give player 0 a holding worth 100 so net worth ties at 200, but player 1 has more credits.
		creditsTie = own(creditsTie, 5, 0);
		let state = creditsTie;
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 2; i++) state = endTurn(state);
		expect(state.winnerId).toBe(1);

		let seatTie = withPlayer(
			createGame(2, { modifiers: { turnLimit: true }, rng: seededRng(4) }),
			0,
			{
				credits: 200,
			},
		);
		seatTie = withPlayer(seatTie, 1, { credits: 200 });
		state = seatTie;
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 2; i++) state = endTurn(state);
		expect(state.winnerId).toBe(0);
	});

	it("does not end the match when Turn Limit is off", () => {
		let state = createGame(2, { rng: seededRng(4) });
		for (let i = 0; i < TURN_LIMIT_ROUNDS * 2 + 4; i++) state = endTurn(state);
		expect(state.round).toBeGreaterThan(TURN_LIMIT_ROUNDS);
		expect(state.winnerId).toBeNull();
		expect(state.turnPhase).toBe("roll");
	});
});

describe("Hostile Takeover modifier", () => {
	it("prompts to buy an opponent's un-upgraded planet for 2× base price", () => {
		let state = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		state = own(state, 5, 1);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(landed.players[1]?.credits).toBe(STARTING_CREDITS);
		expect(landed.pending).toMatchObject({
			kind: "takeover",
			playerId: 0,
			spaceIndex: 5,
			ownerId: 1,
			price: 200,
		});

		const seized = buyTakeover(landed);
		expect(seized.pending).toBeNull();
		expect(seized.players[0]?.credits).toBe(STARTING_CREDITS - 200);
		expect(seized.players[1]?.credits).toBe(STARTING_CREDITS + 200);
		expect(seized.holdings[5]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(seized.lastMove?.rent).toBeNull();
	});

	it("charges normal rent when the takeover is declined", () => {
		let state = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		state = own(state, 5, 1);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		const declined = passTakeover(landed);
		expect(declined.pending).toBeNull();
		expect(declined.players[0]?.credits).toBe(STARTING_CREDITS - 10);
		expect(declined.players[1]?.credits).toBe(STARTING_CREDITS + 10);
		expect(declined.holdings[5]?.ownerId).toBe(1);
		expect(declined.lastMove?.rent).toMatchObject({
			spaceIndex: 5,
			ownerId: 1,
			amount: 10,
			paid: true,
		});
	});

	it("settles rent as debt when the buyer declines and cannot pay", () => {
		let state = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		state = own(state, 5, 1);
		state = withPlayer(state, 0, { credits: 4 });
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		const declined = passTakeover(landed);
		expect(declined.pending).toMatchObject({
			kind: "debt",
			playerId: 0,
			creditorId: 1,
			amount: 10,
			reason: "rent",
		});
		expect(declined.players[0]?.credits).toBe(4);
	});

	it("does not offer a takeover on upgraded planets or galaxies", () => {
		let upgraded = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		upgraded = own(upgraded, 5, 1, 1);
		const upgradedLanding = rollDiceAndMove(upgraded, { dice: [2, 3] });
		expect(upgradedLanding.pending).toBeNull();
		expect(upgradedLanding.lastMove?.rent).toMatchObject({ amount: 40, paid: true });

		let galaxy = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		galaxy = own(galaxy, 3, 1);
		const galaxyLanding = rollDiceAndMove(galaxy, { dice: [1, 2] });
		expect(galaxyLanding.pending).toBeNull();
		expect(galaxyLanding.lastMove?.rent).toMatchObject({ amount: 25, paid: true });
	});

	it("does nothing when the modifier is off", () => {
		let state = createGame(2, { rng: seededRng(6) });
		state = own(state, 5, 1);
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.pending).toBeNull();
		expect(landed.players[0]?.credits).toBe(STARTING_CREDITS - 10);
	});

	it("refuses a takeover the buyer cannot afford", () => {
		let state = createGame(2, {
			modifiers: { hostileTakeover: true },
			rng: seededRng(6),
		});
		state = own(state, 5, 1);
		state = withPlayer(state, 0, { credits: 199 });
		const landed = rollDiceAndMove(state, { dice: [2, 3] });
		expect(landed.pending?.kind).toBe("takeover");
		expect(buyTakeover(landed)).toBe(landed);
	});
});

describe("playerNetWorth", () => {
	it("adds credits, base property values, and upgrade spend", () => {
		let state = createGame(2, { rng: seededRng(9) });
		state = withPlayer(state, 0, { credits: 500 });
		state = own(state, 5, 0, 2); // Mars 100 + 2*50 = 200
		state = own(state, 3, 0); // Andromeda 160
		expect(playerNetWorth(state, 0)).toBe(500 + 200 + 160);
		expect(playerNetWorth(state, 1)).toBe(STARTING_CREDITS);
	});
});
