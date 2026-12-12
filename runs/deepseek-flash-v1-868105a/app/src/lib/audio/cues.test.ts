import { describe, expect, it } from "vitest";
import {
	buildUpgrade,
	buyProperty,
	createGame,
	payBlackHoleFuel,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { getTransitionCues } from "./cues";

function diceRandom(values: readonly [number, number]): () => number {
	const sequence = [(values[0] - 0.5) / 6, (values[1] - 0.5) / 6];
	let index = 0;
	return () => sequence[index++] ?? 0;
}

function moveActive(state: GameState, position: number): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, position } : { ...player },
		),
	};
}

describe("audio cue mapping", () => {
	it("plays dice and ship steps for a normal roll", () => {
		const previous = createGame(2);
		const next = rollDiceAndMove(previous, diceRandom([1, 2]));
		const cues = getTransitionCues(previous, next);

		expect(cues.some((cue) => cue.cue === "dice" && cue.at === 0)).toBe(true);
		expect(cues.some((cue) => cue.cue === "step" && cue.steps === 3)).toBe(true);
	});

	it("uses the warp whoosh instead of step blips for wormholes", () => {
		const previous = createGame(2);
		const next = rollDiceAndMove(previous, diceRandom([3, 4]));
		const cues = getTransitionCues(previous, next);

		expect(cues.some((cue) => cue.cue === "warp")).toBe(true);
		expect(cues.some((cue) => cue.cue === "step")).toBe(false);
	});

	it("rumbles when a ship is pulled into the Black Hole", () => {
		const base = moveActive(createGame(2), 9);
		const next = rollDiceAndMove(base, diceRandom([2, 3]));
		const cues = getTransitionCues(base, next);

		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(cues.some((cue) => cue.cue === "black-hole")).toBe(true);
		expect(cues.some((cue) => cue.cue === "step")).toBe(false);
	});

	it("plays the black hole rumble when fuel is burned to escape", () => {
		const base = moveActive(createGame(2), 14);
		const trapped = {
			...base,
			players: base.players.map((player, index) =>
				index === 0 ? { ...player, position: 14, inBlackHole: true } : { ...player },
			),
		};
		const next = payBlackHoleFuel(trapped);
		expect(getTransitionCues(trapped, next).some((cue) => cue.cue === "black-hole")).toBe(true);
	});

	it("chimes for a purchase and confirms an outpost build", () => {
		const base = moveActive(createGame(2), 5);
		const purchaseState = { ...base, phase: "awaiting-purchase" as const };
		const bought = buyProperty(purchaseState);
		expect(getTransitionCues(purchaseState, bought).some((cue) => cue.cue === "credits")).toBe(
			true,
		);

		const owned = {
			...base,
			ownership: { 5: { ownerId: 0, upgrades: 0, mortgaged: false } },
			phase: "awaiting-upgrade" as const,
		};
		const built = buildUpgrade(owned);
		expect(getTransitionCues(owned, built).some((cue) => cue.cue === "build")).toBe(true);
	});

	it("plays a soft chime when rent is paid", () => {
		const previous = moveActive(createGame(3), 1);
		const rentState: GameState = {
			...previous,
			ownership: { 2: { ownerId: 1, upgrades: 0, mortgaged: false } },
			currentPlayerIndex: 0,
			log: [...previous.log],
			nextLogId: previous.nextLogId + 1,
		};
		const paid: GameState = {
			...rentState,
			players: rentState.players.map((player, index) =>
				index === 0
					? { ...player, credits: 1480 }
					: index === 1
						? { ...player, credits: 1520 }
						: { ...player },
			),
			log: [
				...rentState.log,
				{
					id: rentState.nextLogId,
					turn: rentState.turn,
					playerId: 0,
					kind: "rent",
					message: "Vega landed on Venus and paid 20 CR rent to Orion.",
				},
			],
		};

		expect(getTransitionCues(rentState, paid).some((cue) => cue.cue === "credits")).toBe(true);
	});

	it("plays a charge cue for card penalties and fee-only losses", () => {
		const previous = createGame(2);
		const charged: GameState = {
			...previous,
			players: previous.players.map((player, index) =>
				index === 0 ? { ...player, credits: player.credits - 75 } : { ...player },
			),
			log: [
				...previous.log,
				{
					id: previous.nextLogId,
					turn: previous.turn,
					playerId: 0,
					kind: "card",
					message: "Vega drew Asteroid Field: -75 CR.",
				},
			],
			nextLogId: previous.nextLogId + 1,
		};

		expect(getTransitionCues(previous, charged).some((cue) => cue.cue === "charge")).toBe(true);
	});

	it("stays silent for new games and turn hand-offs", () => {
		expect(getTransitionCues(createGame(2), createGame(2))).toEqual([]);

		const previous = createGame(2);
		const handedOff: GameState = {
			...previous,
			currentPlayerIndex: 1,
			turn: previous.turn + 1,
			log: [
				...previous.log,
				{
					id: previous.nextLogId,
					turn: previous.turn,
					playerId: 1,
					kind: "turn",
					message: "Turn passes to Orion.",
				},
			],
			nextLogId: previous.nextLogId + 1,
		};
		expect(getTransitionCues(previous, handedOff)).toEqual([]);
	});
});
