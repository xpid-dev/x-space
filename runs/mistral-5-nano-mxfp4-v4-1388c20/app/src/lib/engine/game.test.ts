import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE } from "./board";
import { resolveCard } from "./card-actions";
import {
	calculateRent,
	createGame,
	dropAuction,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	passPurchase,
	payFuelAndEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
	useEscapeThrusters,
} from "./game";
import { BLACK_HOLE_MAX_TURNS, DICE_COUNT, PLAYER_COUNTS } from "./rules";
import type { Dice, GameState, PlayerCount } from "./types";
import { assertGameState } from "./validation";

function at(
	position: number,
	options: { credits?: number; blackHoleTurns?: number; playerCount?: PlayerCount } = {},
): GameState {
	const state = createGame(options.playerCount ?? 2);
	const trapped = position === 14;
	const player = {
		...state.players[0],
		position,
		credits: options.credits ?? STARTING_CREDITS,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? (options.blackHoleTurns ?? 0) : 0,
	};
	return { ...state, players: [player, ...state.players.slice(1)] };
}

function settlePurchase(state: GameState): GameState {
	let next = state.phase.status === "purchase" ? passPurchase(state) : state;
	while (next.phase.status === "auction") next = dropAuction(next);
	return next;
}

function paymentState(dice: Dice, turns = 1, credits = STARTING_CREDITS): GameState {
	return {
		...at(14, { blackHoleTurns: turns, credits }),
		phase: { status: "black-hole-payment", dice },
	};
}

function withEscapeThrusters(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === 0 ? { ...player, heldCards: ["escape-thrusters"] } : player,
		),
		decks: {
			...state.decks,
			"subspace-transmission": {
				...state.decks["subspace-transmission"],
				draw: state.decks["subspace-transmission"].draw.filter(
					(card) => card !== "escape-thrusters",
				),
			},
		},
	};
}

describe("board data", () => {
	it("contains the canonical 28-space ring and explicit corners", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(
			Array.from({ length: 28 }, (_, index) => index),
		);
		expect(BOARD[0]).toMatchObject({ name: "Earth", kind: "corner", corner: "earth" });
		expect(BOARD[7]).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", group: "home-orbit" });
		for (const space of BOARD) {
			expect(space.basePrice).toBeGreaterThanOrEqual(0);
			expect(Array.isArray(space.rentTiers)).toBe(true);
		}
	});

	it("uses full special-space names and eight property color pairs", () => {
		expect(BOARD[4].name).toBe("Cosmic Anomaly");
		expect(BOARD[11].name).toBe("Subspace Transmission");
		const groups = new Set(
			BOARD.filter((space) => space.kind === "property").map((space) => space.group),
		);
		expect(groups.size).toBe(8);
	});
});

describe("createGame and turn rotation", () => {
	it.each(PLAYER_COUNTS)("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toEqual({ status: "awaiting-roll" });
		for (const player of state.players) {
			expect(player).toMatchObject({
				position: 0,
				credits: STARTING_CREDITS,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
		}
	});

	it.each(PLAYER_COUNTS)("rotates through %i active players and wraps", (count) => {
		let state = createGame(count);
		for (let turn = 0; turn < count; turn += 1) {
			expect(state.currentPlayerIndex).toBe(turn);
			state = endTurn(settlePurchase(rollDiceAndMove(state, [1, 1])));
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toEqual({ status: "awaiting-roll" });
	});

	it("rejects an invalid player count", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
	});
});

describe("movement and special landings", () => {
	it("wraps from 26 to 2 and awards one Earth grant", () => {
		const state = rollDiceAndMove(at(26), [2, 2]);
		expect(state.players[0]).toMatchObject({
			position: 2,
			credits: STARTING_CREDITS + EARTH_GRANT,
		});
	});

	it("lands on Earth and awards the grant without moving again", () => {
		const state = rollDiceAndMove(at(26), [1, 1]);
		expect(state.players[0]).toMatchObject({
			position: 0,
			credits: STARTING_CREDITS + EARTH_GRANT,
		});
	});

	it("warps Alpha once to Beta without a recursive warp", () => {
		const state = rollDiceAndMove(at(5), [1, 1]);
		expect(state.players[0]).toMatchObject({ position: 21, credits: STARTING_CREDITS });
	});

	it("warps Beta once to Alpha and awards Earth's grant", () => {
		const state = rollDiceAndMove(at(19), [1, 1]);
		expect(state.players[0]).toMatchObject({
			position: 7,
			credits: STARTING_CREDITS + EARTH_GRANT,
		});
	});

	it("awards a normal Earth crossing before an Alpha warp only once", () => {
		const state = rollDiceAndMove(at(25), [5, 5]);
		expect(state.players[0]).toMatchObject({
			position: 21,
			credits: STARTING_CREDITS + EARTH_GRANT,
		});
	});

	it("traps a player who lands on the Black Hole", () => {
		const state = rollDiceAndMove(at(12), [1, 1]);
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(state.phase.status).toBe("awaiting-end");
	});
});

describe("Black Hole state machine", () => {
	it("escapes on doubles and resets the trap counters", () => {
		const state = rollDiceAndMove(at(14, { blackHoleTurns: 2 }), [2, 2], () => 0, "solar-wind");
		expect(state.players[0]).toMatchObject({
			position: 18,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(resolveCard(state).phase).toMatchObject({ status: "awaiting-end", outcome: "moved" });
	});

	it("enters payment after a non-double and escapes after paying fuel", () => {
		const rolled = rollDiceAndMove(at(14), [1, 2]);
		expect(rolled.players[0]).toMatchObject({ position: 14, blackHoleTurns: 1 });
		expect(rolled.phase).toEqual({ status: "black-hole-payment", dice: [1, 2] });

		const paid = payFuelAndEscape(rolled);
		expect(paid.players[0]).toMatchObject({
			position: 17,
			credits: STARTING_CREDITS - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.phase.status).toBe("purchase");
		expect(settlePurchase(paid).phase.status).toBe("awaiting-end");
	});

	it("allows a player to decline payment before the third failed roll", () => {
		const rolled = rollDiceAndMove(at(14), [1, 2]);
		const next = endTurn(rolled);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
	});

	it("auto-pays on the third failed trapped roll", () => {
		const state = rollDiceAndMove(at(14, { blackHoleTurns: 2 }), [1, 2]);
		expect(state.players[0]).toMatchObject({
			position: 17,
			credits: STARTING_CREDITS - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.phase).toMatchObject({ status: "purchase", spaceIndex: 17 });
		expect(settlePurchase(state).phase).toMatchObject({ status: "awaiting-end", outcome: "moved" });
	});

	it.each([STARTING_CREDITS, 25])(
		"offers held Escape Thrusters on the final failed trapped roll with %i credits",
		(credits) => {
			const trapped = withEscapeThrusters(at(14, { blackHoleTurns: 2, credits }));
			const rolled = rollDiceAndMove(trapped, [1, 2]);
			expect(rolled.players[0]).toMatchObject({
				position: 14,
				credits,
				inBlackHole: true,
				blackHoleTurns: BLACK_HOLE_MAX_TURNS,
				heldCards: ["escape-thrusters"],
			});
			expect(rolled.phase).toEqual({ status: "black-hole-payment", dice: [1, 2] });
			expect(() => endTurn(rolled)).toThrow("requires fuel or Escape Thrusters");

			const escaped = useEscapeThrusters(rolled);
			expect(escaped.players[0]).toMatchObject({
				position: 17,
				credits,
				inBlackHole: false,
				blackHoleTurns: 0,
				heldCards: [],
			});
		},
	);

	it("turns over without debt when the third auto-pay is unaffordable", () => {
		const state = rollDiceAndMove(at(14, { blackHoleTurns: 2, credits: 25 }), [1, 2]);
		expect(state.players[0]).toMatchObject({
			position: 14,
			credits: 25,
			inBlackHole: true,
			blackHoleTurns: 3,
		});
		expect(state.phase).toMatchObject({ status: "awaiting-end", outcome: "auto-pay-failed" });
		expect(endTurn(state).currentPlayerIndex).toBe(1);
	});

	it("rejects auto-pay failure while Escape Thrusters is held", () => {
		const trapped = withEscapeThrusters(
			at(14, { blackHoleTurns: BLACK_HOLE_MAX_TURNS, credits: 25 }),
		);
		const malformed: GameState = {
			...trapped,
			phase: { status: "awaiting-end", dice: [1, 2], outcome: "auto-pay-failed" },
		};
		expect(() => assertGameState(malformed)).toThrow(/Escape Thrusters/);
		expect(() => endTurn(malformed)).toThrow(/Escape Thrusters/);
	});

	it("uses the shared landing resolver for a paid escape into Beta", () => {
		const state = payFuelAndEscape(paymentState([3, 4]));
		expect(state.players[0]).toMatchObject({
			position: 7,
			credits: STARTING_CREDITS - FUEL_COST + EARTH_GRANT,
			inBlackHole: false,
		});
	});

	it("does not allow insufficient funds", () => {
		expect(() => payFuelAndEscape(paymentState([1, 2], 1, 25))).toThrow("Insufficient credits");
	});

	it("rejects malformed payment phases without charging or declining", () => {
		const doubles = paymentState([2, 2]);
		expect(() => payFuelAndEscape(doubles)).toThrow("Doubles");
		expect(() => endTurn(doubles)).toThrow("Doubles");
		expect(() => endTurn(paymentState([1, 2], 0))).toThrow(RangeError);
		expect(() => endTurn(paymentState([0, 1]))).toThrow(RangeError);
		expect(() => payFuelAndEscape(paymentState([1, 2], BLACK_HOLE_MAX_TURNS))).toThrow(RangeError);
	});
});

describe("engine boundaries and immutability", () => {
	const invalidDice: readonly { dice: Dice }[] = [
		{ dice: [0, 1] },
		{ dice: [1, 7] },
		{ dice: [1.5, 2] },
		{ dice: new Array<number>(DICE_COUNT) },
	];
	it.each(invalidDice)("rejects invalid dice $dice", ({ dice }) => {
		expect(() => rollDiceAndMove(createGame(2), dice)).toThrow(RangeError);
	});

	it("rejects illegal phase transitions", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow("Roll the dice");
		expect(() => payFuelAndEscape(state)).toThrow("payment phase");
		const rolled = rollDiceAndMove(state, [1, 1]);
		expect(() => rollDiceAndMove(rolled, [1, 1])).toThrow("Cannot roll");
	});

	it("returns new state without mutating the input", () => {
		const state = at(5);
		const snapshot = structuredClone(state);
		const next = rollDiceAndMove(state, [1, 1]);
		expect(state).toEqual(snapshot);
		expect(next).not.toBe(state);
		expect(next.players).not.toBe(state.players);
	});

	it("rejects unknown runtime phases in validation and turn completion", () => {
		const malformed = createGame(2);
		Object.assign(malformed, { phase: { status: "unknown" } });
		expect(() => endTurn(malformed)).toThrow("Unknown turn phase");
		expect(() => rollDiceAndMove(malformed, [1, 1])).toThrow("Unknown turn phase");
	});

	it("rejects corrupted positions and player indices", () => {
		const badPosition = {
			...createGame(2),
			players: [{ ...createGame(2).players[0], position: 28 }, createGame(2).players[1]],
		};
		expect(() => rollDiceAndMove(badPosition, [1, 1])).toThrow(RangeError);
		const badIndex = { ...createGame(2), currentPlayerIndex: 4 };
		expect(() => endTurn(badIndex)).toThrow(RangeError);
	});

	it("requires every buyable asset before pair rent can be calculated", () => {
		const state = createGame(2);
		const venus = state.assets.find((asset) => asset.spaceIndex === 2);
		if (!venus) throw new Error("Venus fixture is missing");
		Object.assign(venus, { ownerId: 1 });
		Object.assign(state, {
			assets: state.assets.filter((asset) => asset.spaceIndex !== 1),
		});
		expect(() => assertGameState(state)).toThrow("exactly 20 buyable spaces");
		expect(() => calculateRent(state, 2)).toThrow("buyable asset");
	});

	it.each([99, -1, 1.5])("rejects invalid asset tier %s", (tier) => {
		const state = createGame(2);
		const mercury = state.assets.find((asset) => asset.spaceIndex === 1);
		if (!mercury) throw new Error("Mercury fixture is missing");
		Object.assign(mercury, { ownerId: 1, tier });
		expect(() => assertGameState(state)).toThrow("canonical asset tier");
		expect(() => calculateRent(state, 1)).toThrow("Asset tier");
	});
});
