/**
 * Milestone 3 — Fast-Pace Modifiers unit tests.
 *
 * Covers Quick Start (2-property deal), the Turn Limit (match end after 20
 * rounds — highest net worth wins), and Hostile Takeover (2× takeover of an
 * un-upgraded enemy planet). All modifier behaviour flows through the headless
 * engine.
 */
import { describe, expect, it } from "vitest";
import { SPACE_BY_INDEX } from "./board";
import { playerNetWorth } from "./economy";
import { buyTakeover, createGame, endTurn, passTakeover, rollDiceAndMove } from "./game";
import type { GameState, Rng } from "./types";

const rngForDice = (...dice: number[]): Rng => {
	let i = 0;
	return () => {
		const d = dice[i % dice.length];
		i++;
		return (d - 1) / 6 + 0.01;
	};
};

const spaceAt = (id: number) => SPACE_BY_INDEX[id];

const propertiesOwnedBy = (state: GameState, playerId: number): number[] =>
	Object.entries(state.properties)
		.filter(([, rec]) => rec.ownerId === playerId)
		.map(([id]) => Number(id));

describe("Quick Start modifier", () => {
	it("deals each player exactly 2 unowned properties at game start", () => {
		const state = createGame(3, { quickStart: true });
		for (const player of state.players) {
			const owned = propertiesOwnedBy(state, player.id);
			expect(owned).toHaveLength(2);
		}
	});

	it("deals unique properties across the fleet (no duplicates)", () => {
		const state = createGame(4, { quickStart: true });
		const owned = state.players.flatMap((p) => propertiesOwnedBy(state, p.id));
		expect(new Set(owned).size).toBe(owned.length);
	});

	it("only deals Planets/Moons — never Galaxies or card/special spaces", () => {
		const state = createGame(4, { quickStart: true });
		for (const player of state.players) {
			for (const id of propertiesOwnedBy(state, player.id)) {
				expect(spaceAt(id).kind).toBe("property");
			}
		}
	});

	it("does not deal anything when the modifier is off", () => {
		const state = createGame(2, { quickStart: false });
		for (const player of state.players) {
			expect(propertiesOwnedBy(state, player.id)).toHaveLength(0);
		}
	});

	it("logs the Quick Start deal in the mission log", () => {
		const state = createGame(2, { quickStart: true });
		const deals = state.log.filter((e) => e.kind === "buy");
		expect(deals.length).toBeGreaterThanOrEqual(2);
	});
});

describe("Turn Limit modifier", () => {
	it("ends the match after 20 rounds with highest net worth as the winner", () => {
		let state = createGame(2, { turnLimit: true });
		expect(state.roundNumber).toBe(1);
		// 2 players — wrap every 2 endTurns. Round 21 begins after 40 endTurns.
		for (let i = 0; i < 40; i++) {
			state = endTurn(state);
		}
		expect(state.victory).not.toBeNull();
		expect(state.victory?.reason).toBe("turn-limit");
		// Both players are identical here (fresh match) — the earliest position wins ties.
		expect(state.victory?.winnerId).toBe(0);
	});

	it("does not end the match when the modifier is off", () => {
		let state = createGame(2, { turnLimit: false });
		for (let i = 0; i < 40; i++) {
			state = endTurn(state);
		}
		expect(state.victory).toBeNull();
	});

	it("winner is the player with the highest net worth", () => {
		let state = createGame(2, { turnLimit: true });
		// Tilt the balance — player 1 is rich.
		state.players[1].credits = 5000;
		// Tilt nothing else — balance persists through the endTurn simulation.
		for (let i = 0; i < 40; i++) {
			state = endTurn(state);
		}
		expect(state.victory?.winnerId).toBe(1);
		expect(playerNetWorth(state, 1)).toBe(5000);
	});
});

describe("Hostile Takeover modifier", () => {
	it("offers an un-upgraded enemy planet for 2× base price", () => {
		const state = createGame(2, { hostileTakeover: true });
		// Player 1 owns space 2 (Venus — a 80 Cr planet).
		state.properties[2].ownerId = 1;
		const result = rollDiceAndMove(state, rngForDice(1, 1)); // → position 2
		expect(result.state.players[0].position).toBe(2);
		expect(result.state.pendingTakeover).not.toBeNull();
		expect(result.state.pendingTakeover?.spaceId).toBe(2);
		expect(result.state.pendingTakeover?.ownerId).toBe(1);
		expect(result.state.pendingTakeover?.price).toBe(160); // 2× 80
	});

	it("buys the takeover — credits transfer, ownership flips, upgrades reset", () => {
		const state = createGame(2, { hostileTakeover: true });
		state.properties[2].ownerId = 1;
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		const bought = buyTakeover(result.state);
		expect(bought.state.properties[2].ownerId).toBe(0);
		expect(bought.state.properties[2].outposts).toBe(0);
		expect(bought.state.properties[2].starbase).toBe(false);
		expect(bought.state.players[0].credits).toBe(1500 - 160);
		expect(bought.state.players[1].credits).toBe(1500 + 160);
		expect(bought.state.pendingTakeover).toBeNull();
	});

	it("declining falls back to normal rent to the rival", () => {
		const state = createGame(2, { hostileTakeover: true });
		const space = spaceAt(2);
		expect(space.kind).toBe("property");
		state.properties[2].ownerId = 1;
		// Bake a flat, known rent: un-upgraded → base rent.
		const rent = (space as { rent: [number, number, number, number] }).rent[0];
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		const declined = passTakeover(result.state);
		expect(declined.state.pendingTakeover).toBeNull();
		expect(declined.state.players[0].credits).toBe(1500 - rent);
		expect(declined.state.players[1].credits).toBe(1500 + rent);
	});

	it("is not offered on an upgraded planet", () => {
		const state = createGame(2, { hostileTakeover: true });
		state.properties[2].ownerId = 1;
		state.properties[2].outposts = 1; // upgraded
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		expect(result.state.pendingTakeover).toBeNull();
	});

	it("is not offered when the modifier is off", () => {
		const state = createGame(2);
		state.properties[2].ownerId = 1;
		const result = rollDiceAndMove(state, rngForDice(1, 1));
		expect(result.state.pendingTakeover).toBeNull();
	});
});
