import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { acceptTakeover, declineTakeover } from "./economy";
import { createGame, defaultPlayerSetup, endTurn, rollDiceAndMove } from "./game";
import type { GameSetup, GameState, Holding, PurchasableIndex, SpeedModifiers } from "./types";

const allOff: SpeedModifiers = { quickStart: false, turnLimit: false, hostileTakeover: false };

function setup(modifiers: SpeedModifiers, count: 2 | 3 | 4 = 2): GameSetup {
	return { players: Array.from({ length: count }, (_, id) => defaultPlayerSetup(id)), modifiers };
}

function give(
	state: GameState,
	index: PurchasableIndex,
	ownerId: number,
	tier: 0 | 1 | 2 | 3 | 4 = 0,
	mortgaged = false,
): GameState {
	const space = getSpace(index);
	const holding: Holding =
		space.kind === "property"
			? { status: "owned", ownerId, kind: "property", tier, mortgaged }
			: { status: "owned", ownerId, kind: "galaxy", mortgaged };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

describe("Mission Briefing setup and Quick Start", () => {
	it("uses custom callsigns, hulls, and liveries", () => {
		const custom: GameSetup = {
			players: [
				{ name: "  NOVA  ", hull: "aegis", livery: "#123abc" },
				{ name: "ORION", hull: "helios", livery: "#ff0000" },
			],
			modifiers: allOff,
		};
		const state = createGame(2, custom, () => 0);
		expect(state.players[0]).toMatchObject({ name: "NOVA", hull: "aegis", livery: "#123abc" });
		expect(state.players[1]).toMatchObject({ name: "ORION", hull: "helios" });
		expect(state.modifiers).toEqual(allOff);
		expect(state.round).toBe(1);
	});

	it("deals two distinct unowned planets or moons per seat at no charge", () => {
		const state = createGame(4, setup({ ...allOff, quickStart: true }, 4), () => 0.999999);
		const owned = Object.entries(state.holdings).filter(
			([, holding]) => holding.status === "owned",
		);
		expect(owned).toHaveLength(8);
		expect(new Set(owned.map(([index]) => index)).size).toBe(8);
		for (const player of state.players) {
			const sectors = owned.filter(
				([, holding]) => holding.status === "owned" && holding.ownerId === player.id,
			);
			expect(sectors).toHaveLength(2);
			expect(
				sectors.every(
					([, holding]) =>
						holding.status === "owned" && holding.kind === "property" && holding.tier === 0,
				),
			).toBe(true);
			expect(player.credits).toBe(1_500);
		}
		expect(
			owned.every(([index]) => getSpace(Number(index) as PurchasableIndex).kind === "property"),
		).toBe(true);
	});

	it("rejects inconsistent setup seats and invalid identities", () => {
		expect(() => createGame(2, setup(allOff, 3))).toThrow("seat count");
		expect(() =>
			createGame(2, {
				players: [{ name: "", hull: "vanguard", livery: "#4be1ff" }, defaultPlayerSetup(1)],
				modifiers: allOff,
			}),
		).toThrow("name");
		expect(() =>
			createGame(2, {
				players: [{ name: "A", hull: "vanguard", livery: "blue" }, defaultPlayerSetup(1)],
				modifiers: allOff,
			}),
		).toThrow("livery");
	});
});

describe("Turn Limit", () => {
	it("increments the round only when turn order wraps", () => {
		let state = createGame(2, setup({ ...allOff, turnLimit: true }), () => 0);
		state = { ...state, phase: "end-turn", resolution: null };
		state = endTurn(state);
		expect(state).toMatchObject({ currentPlayerIndex: 1, round: 1, phase: "roll" });
		state = { ...state, phase: "end-turn", resolution: null };
		state = endTurn(state);
		expect(state).toMatchObject({ currentPlayerIndex: 0, round: 2, phase: "roll" });
	});

	it("ends round 20 by canonical net worth with lowest-seat tie break", () => {
		let state = createGame(2, setup({ ...allOff, turnLimit: true }), () => 0);
		state = {
			...state,
			round: 20,
			currentPlayerIndex: 1,
			phase: "end-turn",
			resolution: null,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: 2_000 } : player,
			),
		};
		const result = endTurn(state);
		expect(result.phase).toBe("victory");
		expect(result.resolution).toEqual({ kind: "victory", winnerId: 0, reason: "turn-limit" });
		const tied = {
			...state,
			players: state.players.map((player) => ({ ...player, credits: 1_500 })),
		};
		expect(endTurn(tied).resolution).toEqual({
			kind: "victory",
			winnerId: 0,
			reason: "turn-limit",
		});
	});

	it("does not cap a standard game after round 20", () => {
		let state = createGame(2, setup(allOff), () => 0);
		state = { ...state, round: 20, currentPlayerIndex: 1, phase: "end-turn", resolution: null };
		expect(endTurn(state)).toMatchObject({ phase: "roll", currentPlayerIndex: 0, round: 21 });
	});
});

describe("Hostile Takeover", () => {
	it("offers only an opponent's tier-zero planet and transfers 2× base price preserving mortgage", () => {
		let state = createGame(2, setup({ ...allOff, hostileTakeover: true }), () => 0);
		state = give(state, 2, 1, 0, true);
		const landing = rollDiceAndMove(state, [1, 1]).state;
		expect(landing.phase).toBe("takeover");
		expect(landing.resolution).toMatchObject({ playerId: 0, sellerId: 1, space: 2, price: 120 });
		const accepted = acceptTakeover(landing);
		expect(accepted.state.players[0]?.credits).toBe(1_380);
		expect(accepted.state.players[1]?.credits).toBe(1_620);
		expect(accepted.state.holdings[2]).toMatchObject({ ownerId: 0, tier: 0, mortgaged: true });
	});

	it("declining resolves normal rent, including zero rent on a mortgage", () => {
		let state = createGame(2, setup({ ...allOff, hostileTakeover: true }), () => 0);
		state = give(state, 2, 1, 0, true);
		const landing = rollDiceAndMove(state, [1, 1]).state;
		const declined = declineTakeover(landing);
		expect(declined.state.phase).toBe("end-turn");
		expect(declined.state.players[0]?.credits).toBe(1_500);
		expect(declined.events.map((event) => event.type)).toEqual(["takeover-declined", "rent-paid"]);
	});

	it("rejects unaffordable takeover and ignores upgraded sectors", () => {
		let state = createGame(2, setup({ ...allOff, hostileTakeover: true }), () => 0);
		state = give(state, 2, 1);
		state = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: 100 } : player,
			),
		};
		const landing = rollDiceAndMove(state, [1, 1]).state;
		expect(() => acceptTakeover(landing)).toThrow("Insufficient credits");
		state = give(state, 2, 1, 1);
		const upgraded = rollDiceAndMove(state, [1, 1]).state;
		expect(upgraded.phase).toBe("end-turn");
		expect(upgraded.players[0]?.credits).toBe(80);
	});

	it("leaves ordinary rent in place when the modifier is off", () => {
		let state = createGame(2, setup(allOff), () => 0);
		state = give(state, 2, 1);
		const landing = rollDiceAndMove(state, [1, 1]);
		expect(landing.state.phase).toBe("end-turn");
		expect(landing.state.players[0]?.credits).toBe(1_496);
		expect(landing.state.players[1]?.credits).toBe(1_504);
	});
});
