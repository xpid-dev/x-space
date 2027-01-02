import { describe, expect, it } from "vitest";
import { dropAuctionBidder } from "./auction";
import { passPurchase, skipLanding } from "./economy";
import {
	createGame,
	EARTH_GRANT,
	endTurn,
	FUEL_ESCAPE_COST,
	isDiceRoll,
	payFuelEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import { declareBankruptcy, mortgageAsset, payDebt } from "./liquidation";
import type { DiceRoll, GameState, MovementResult, Player, PlayerCount, SpaceIndex } from "./types";

function playerAt(state: GameState, index = 0): Player {
	const player = state.players[index];
	if (!player) throw new Error(`Missing test player ${index}`);
	return player;
}

function stateAt(position: SpaceIndex, credits = STARTING_CREDITS): GameState {
	const state = createGame(2);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, credits } : player,
		),
	};
}

function trappedState(turns = 0, credits = STARTING_CREDITS): GameState {
	const state = stateAt(14, credits);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, inBlackHole: true, blackHoleTurns: turns } : player,
		),
	};
}

function finishLanding(state: GameState): GameState {
	let next = state;
	if (next.phase === "purchase") next = passPurchase(next).state;
	while (next.phase === "auction") next = dropAuctionBidder(next).state;
	if (next.phase === "upgrade" || next.phase === "manage") next = skipLanding(next).state;
	return next;
}

function expectReplay(result: MovementResult, initialPosition: SpaceIndex): void {
	let position = initialPosition;
	for (const segment of result.segments) {
		expect(segment.from).toBe(position);
		position = segment.to;
	}
	expect(position).toBe(playerAt(result.state, result.playerId).position);
}

describe("game setup and turn rotation", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with mission reserves", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("roll");
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.active).toBe(true);
			expect(player.inBlackHole).toBe(false);
		}
	});

	it.each([2, 3, 4] as const)("rotates through all %i players and wraps to the first", (count) => {
		let state = createGame(count);
		const seen: number[] = [];
		for (let turn = 0; turn < count; turn += 1) {
			seen.push(state.currentPlayerIndex);
			state = endTurn(finishLanding(rollDiceAndMove(state, [1, 2]).state));
		}
		expect(seen).toEqual(Array.from({ length: count }, (_, index) => index));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("roll");
	});

	it("skips inactive players without changing their state", () => {
		const initial = createGame(3);
		const state: GameState = {
			...initial,
			players: initial.players.map((player) =>
				player.id === 1 ? { ...player, active: false } : player,
			),
		};
		const next = endTurn(finishLanding(rollDiceAndMove(state, [1, 2]).state));
		expect(next.currentPlayerIndex).toBe(2);
		expect(playerAt(next, 1).active).toBe(false);
	});

	it("rejects unsupported player counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow("2, 3, or 4");
		expect(() => createGame(5 as PlayerCount)).toThrow("2, 3, or 4");
	});
});

describe("normal movement and Earth grants", () => {
	it("wraps from 26 through Earth to space 2 and pays exactly once", () => {
		const initial = stateAt(26);
		const result = rollDiceAndMove(initial, [2, 2]);
		expect(playerAt(result.state).position).toBe(2);
		expect(playerAt(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.segments.map((segment) => segment.to)).toEqual([27, 0, 1, 2]);
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		expectReplay(result, 26);
	});

	it("pays on an exact Earth landing without paying at the starting tile", () => {
		const landing = rollDiceAndMove(stateAt(26), [1, 1]);
		expect(playerAt(landing.state).position).toBe(0);
		expect(playerAt(landing.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(landing.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);

		const starting = rollDiceAndMove(stateAt(0), [1, 2]);
		expect(playerAt(starting.state).position).toBe(3);
		expect(playerAt(starting.state).credits).toBe(STARTING_CREDITS);
		expect(starting.events.some((event) => event.type === "earth-grant")).toBe(false);
	});

	it("does not pay when a short roll does not cross Earth", () => {
		const result = rollDiceAndMove(stateAt(1), [1, 1]);
		expect(playerAt(result.state).position).toBe(3);
		expect(playerAt(result.state).credits).toBe(STARTING_CREDITS);
	});

	it("uses an injected randomness source when dice are omitted", () => {
		const samples = [0, 0.5];
		let index = 0;
		const result = rollDiceAndMove(stateAt(0), undefined, () => samples[index++] ?? 0);
		expect(result.dice).toEqual([1, 4]);
		expect(playerAt(result.state).position).toBe(5);
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta once without an Earth grant", () => {
		const result = rollDiceAndMove(stateAt(5), [1, 1]);
		expect(playerAt(result.state).position).toBe(21);
		expect(playerAt(result.state).credits).toBe(STARTING_CREDITS);
		expect(result.segments.map((segment) => segment.kind)).toEqual(["step", "step", "warp"]);
		expect(result.segments.at(-1)).toMatchObject({ from: 7, to: 21 });
		expect(result.segments.filter((segment) => segment.kind === "warp")).toHaveLength(1);
		expect(result.events.map((event) => event.type)).toEqual(["wormhole-enter", "wormhole-warp"]);
		expectReplay(result, 5);
	});

	it("warps Beta to Alpha, crosses Earth once, and does not chain back", () => {
		const result = rollDiceAndMove(stateAt(19), [1, 1]);
		expect(playerAt(result.state).position).toBe(7);
		expect(playerAt(result.state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.segments.at(-1)).toMatchObject({ kind: "warp", from: 21, to: 7 });
		expect(result.events.filter((event) => event.type === "earth-grant")).toHaveLength(1);
		expect(result.segments.filter((segment) => segment.kind === "warp")).toHaveLength(1);
		expectReplay(result, 19);
	});
});

describe("Black Hole state machine", () => {
	it("captures a ship that lands on space 14", () => {
		const result = rollDiceAndMove(stateAt(12), [1, 1]);
		expect(playerAt(result.state)).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(result.state.phase).toBe("end-turn");
		expect(result.events.at(-1)?.type).toBe("black-hole-capture");
		expectReplay(result, 12);
	});

	it("keeps the ship trapped after the first and second non-double failures", () => {
		const first = rollDiceAndMove(trappedState(0), [1, 2]);
		expect(playerAt(first.state)).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
			credits: STARTING_CREDITS,
		});
		expect(first.state.phase).toBe("end-turn");
		expect(first.segments).toHaveLength(0);

		const second = rollDiceAndMove(trappedState(1), [2, 3]);
		expect(playerAt(second.state).blackHoleTurns).toBe(2);
		expect(playerAt(second.state).inBlackHole).toBe(true);
		expect(second.segments).toHaveLength(0);
	});

	it("frees a trapped ship on doubles and moves it normally", () => {
		const result = rollDiceAndMove(trappedState(0), [2, 2]);
		expect(playerAt(result.state)).toMatchObject({
			position: 18,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(result.segments.map((segment) => segment.to)).toEqual([15, 16, 17, 18]);
		expect(result.events[0]).toMatchObject({ type: "black-hole-escape", method: "doubles" });
		expect(result.segments.flatMap((segment) => segment.events)).toEqual(result.events);
		expectReplay(result, 14);
	});

	it("pays for a manual fuel escape at 14 without moving", () => {
		const initial = trappedState(0);
		const next = payFuelEscape(initial);
		expect(playerAt(next)).toMatchObject({
			position: 14,
			credits: STARTING_CREDITS - FUEL_ESCAPE_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(next.phase).toBe("end-turn");
		expect(playerAt(initial).credits).toBe(STARTING_CREDITS);
	});

	it("auto-pays on the third failed trapped roll and completes the rotation", () => {
		let state = rollDiceAndMove(trappedState(2), [1, 2]).state;
		expect(playerAt(state)).toMatchObject({
			position: 14,
			credits: STARTING_CREDITS - FUEL_ESCAPE_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.phase).toBe("end-turn");
		state = endTurn(state);
		state = endTurn(finishLanding(rollDiceAndMove(state, [1, 2]).state));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("roll");
		expect(playerAt(state).inBlackHole).toBe(false);
	});

	it("routes an unaffordable third-turn fuel fee through liquidation and releases on payment", () => {
		const base = trappedState(2, FUEL_ESCAPE_COST - 1);
		const initial: GameState = {
			...base,
			holdings: {
				...base.holdings,
				3: { status: "owned", ownerId: 0, kind: "galaxy", mortgaged: false },
			},
		};
		const result = rollDiceAndMove(initial, [1, 2]);
		expect(result.state.phase).toBe("liquidation");
		expect(result.state.resolution).toMatchObject({
			kind: "liquidation",
			debtorId: 0,
			creditorId: null,
			space: 14,
			amount: FUEL_ESCAPE_COST,
			reason: "fee",
		});
		expect(result.events.map((event) => event.type)).toEqual(["black-hole-trapped"]);
		expect(result.economyEvents.map((event) => event.type)).toEqual(["debt-due"]);
		expect(playerAt(result.state)).toMatchObject({
			credits: FUEL_ESCAPE_COST - 1,
			inBlackHole: true,
			blackHoleTurns: 3,
		});
		expect(() => endTurn(result.state)).toThrow("Cannot end turn during liquidation");

		const liquidated = mortgageAsset(result.state, 3);
		const paid = payDebt(liquidated.state);
		expect(playerAt(paid.state)).toMatchObject({
			credits: 99,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.state.phase).toBe("end-turn");

		const bankrupt = declareBankruptcy(result.state);
		expect(bankrupt.state.phase).toBe("victory");
		expect(playerAt(bankrupt.state).bankrupt).toBe(true);
		expect(bankrupt.state.holdings[3].status).toBe("unowned");
	});

	it("rejects invalid manual escape states and insufficient funds", () => {
		expect(() => payFuelEscape(stateAt(0))).toThrow("only available");
		expect(() => payFuelEscape({ ...trappedState(), phase: "end-turn", resolution: null })).toThrow(
			"Cannot roll",
		);
		expect(() => payFuelEscape(trappedState(0, 49))).toThrow("Insufficient credits");
	});
});

describe("transition safety", () => {
	it("never mutates input state and returns fresh state objects", () => {
		const initial = stateAt(26);
		const before = structuredClone(initial);
		const result = rollDiceAndMove(initial, [2, 2]);
		expect(initial).toEqual(before);
		expect(result.state).not.toBe(initial);
		expect(result.state.players).not.toBe(initial.players);
	});

	it("validates dice tuples and randomness sources", () => {
		expect(isDiceRoll([1, 6])).toBe(true);
		expect(isDiceRoll([1])).toBe(false);
		expect(isDiceRoll([0, 6])).toBe(false);
		expect(isDiceRoll([1, 7])).toBe(false);
		expect(isDiceRoll([1, 1.5])).toBe(false);
		const invalidDice: unknown = [0, 6];
		expect(() => rollDiceAndMove(stateAt(0), invalidDice as DiceRoll)).toThrow("Dice must");
		expect(() => rollDiceAndMove(stateAt(0), undefined, () => 1)).toThrow("[0, 1)");
	});

	it("rejects rolls and turn completion in invalid phases", () => {
		const rolled = rollDiceAndMove(stateAt(0), [1, 2]).state;
		expect(() => rollDiceAndMove(rolled, [1, 2])).toThrow("Cannot roll");
		expect(() => endTurn(stateAt(0))).toThrow("Cannot end turn");
		const purchase = rollDiceAndMove(stateAt(0), [1, 1]).state;
		expect(purchase.phase).toBe("purchase");
		expect(() => endTurn(purchase)).toThrow("Cannot end turn during purchase");
	});
});
