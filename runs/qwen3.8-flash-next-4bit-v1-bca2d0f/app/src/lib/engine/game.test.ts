import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	moveShip,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import {
	activePlayers,
	createGame,
	endTurn,
	payFuelEscape,
	rollDice,
	rollDiceAndMove,
	turnOrder,
} from "./game";
import { fixedRng } from "./rng";
import type { GameState, Rng } from "./types";

/**
 * Scripted dice. Every face is sampled from the middle of its own bucket, so
 * the engine's `Math.floor(value * faces)` lands back on exactly the face
 * asked for: `turn(3, 3)` is always 3 + 3 (doubles, total 6).
 */
function turn(die1: number, die2: number, faces = 6): Rng {
	const face = (value: number) => (value - 0.5) / faces;
	return fixedRng([face(die1), face(die2)]);
}

/**
 * A match with every ship parked. Passing `blackHoleTurns` traps ship 1 inside
 * the Event Horizon (space 14) for that many burnt turns.
 */
function match(positions: readonly number[], blackHoleTurns = 0): GameState {
	const count = positions.length;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new Error(`Tests only build 2-4 crew matches (got ${count}).`);
	}

	const game = createGame(count);
	return {
		...game,
		players: game.players.map((ship, index) => {
			const position = positions[index] ?? 0;
			const trapped = index === 0 && position === BLACK_HOLE_INDEX;
			return {
				...ship,
				position: position,
				inBlackHole: trapped,
				blackHoleTurns: trapped ? blackHoleTurns : 0,
			};
		}),
	};
}

const ship = (state: GameState) => state.players[0];

describe("createGame", () => {
	it("launches 2, 3 and 4 crews with the same budget", () => {
		for (const playerCount of [2, 3, 4] as const) {
			const game = createGame(playerCount);
			expect(game.players).toHaveLength(playerCount);
			expect(game.players.every((ship) => ship.position === 0)).toBe(true);
			expect(game.players.every((ship) => ship.credits === 1200)).toBe(true);
			expect(game.players.every((ship) => ship.path === null)).toBe(true);
			expect(game.currentPlayerIndex).toBe(0);
			expect(game.phase).toBe("awaiting-roll");
			expect(game.lastRoll).toBeNull();
			expect(game.round).toBe(1);
			expect(game.settings.missionGrant).toBe(200);
		}
	});

	it("gives every crew a distinct name, colour and seat", () => {
		const game = createGame(4);
		expect(game.players.map((ship) => ship.id)).toEqual(["P1", "P2", "P3", "P4"]);
		expect(new Set(game.players.map((ship) => ship.hue)).size).toBe(4);
		expect(new Set(game.players.map((ship) => ship.shipClass)).size).toBe(4);
		expect(createGame(2, { names: ["Hawk", "Viper"] }).players.map((ship) => ship.name)).toEqual([
			"Hawk",
			"Viper",
		]);
	});

	it("refuses any crew size outside 2-4", () => {
		expect(() => createGame(1 as 2)).toThrow();
		expect(() => createGame(5 as 4)).toThrow();
	});

	it("replays the same dice for the same injected seed", () => {
		expect(rollDice(createGame(2), fixedRng([0.5, 0.5]))).toEqual({ die1: 4, die2: 4, faces: 6 });
		expect(rollDice(createGame(2), turn(5, 2))).toEqual({ die1: 5, die2: 2, faces: 6 });
		expect(rollDice(createGame(2), turn(5, 2))).toEqual(rollDice(createGame(2), turn(5, 2)));
	});
});

describe("movement and wrap-around", () => {
	it("moves a ship clockwise without ever leaving the board", () => {
		const moved = rollDiceAndMove(match([26, 2]), turn(1, 3)); // 4 spaces: 26 → 2

		expect(ship(moved)?.position).toBe(2);
		expect(ship(moved)?.credits).toBe(1400);
		expect(moved.phase).toBe("turn-resolved");
		expect(moved.lastRoll).toEqual({ die1: 1, die2: 3, faces: 6 });
		expect(moved.log.at(-1)?.message).toContain("Mission Grant: +200 CR");
	});

	it("wraps from space 26 back to space 2 and still pays the Earth pass", () => {
		const settings = createGame(2).settings;
		expect(moveShip({ settings }, 26, 4)).toMatchObject({ position: 2, wrapped: true, grant: 200 });
		expect(moveShip({ settings }, 26, 2)).toMatchObject({ position: 0, wrapped: true, grant: 200 });
		expect(moveShip({ settings }, 4, 10)).toMatchObject({ position: 14, wrapped: false, grant: 0 });

		const game = match([26, 2]);
		const wrapped = rollDiceAndMove(game, turn(1, 3));
		expect(ship(wrapped)?.position).toBe(2);
		expect(ship(wrapped)?.credits).toBe(1400);
	});

	it("pays the Mission Grant only once per flight", () => {
		const settings = createGame(2).settings;
		// A full 28-space flight crosses Earth twice (once per wrap), and one
		// crossing already ends the flight on space 2, so only one grant is due.
		expect(moveShip({ settings }, 26, 8).grant).toBe(200);
		expect(moveShip({ settings }, 21, 14)).toMatchObject({
			position: 21,
			wrapped: true,
			grant: 200,
		});
		expect(moveShip({ settings }, 21, 14).hop).toHaveLength(28);
		expect(moveShip({ settings }, 21, 14).hop).toContain(0);
		expect(moveShip({ settings }, 21, 14).hop).toContain(14);
	});

	it("lands a ship exactly on Earth and marks the grant as paid", () => {
		const landed = rollDiceAndMove(match([26, 2]), turn(1, 1)); // 2 spaces: 26 → 0
		expect(ship(landed)?.position).toBe(0);
		expect(ship(landed)?.credits).toBe(1400);
		expect(ship(landed)?.earthBonusApplied).toBe(true);
	});

	it("keeps a trapped ship inside the Event Horizon when it rolls no doubles", () => {
		const trapped = rollDiceAndMove(match([14, 0]), turn(2, 3)); // 5 spaces, no doubles
		expect(ship(trapped)?.position).toBe(BLACK_HOLE_INDEX);
		expect(ship(trapped)?.inBlackHole).toBe(true);
		expect(ship(trapped)?.blackHoleTurns).toBe(1);
		expect(ship(trapped)?.credits).toBe(1200);
		expect(trapped.phase).toBe("turn-resolved");
	});

	it("releases a trapped ship that rolls doubles, free of charge", () => {
		const escaped = rollDiceAndMove(match([14, 0]), turn(3, 3)); // doubles, 6 spaces
		expect(ship(escaped)?.inBlackHole).toBe(false);
		expect(ship(escaped)?.blackHoleTurns).toBe(0);
		expect(ship(escaped)?.escapedThisTurn).toBe(true);
		expect(ship(escaped)?.position).toBe(20);
		expect(ship(escaped)?.credits).toBe(1200);
	});

	it("burns fuel automatically on the third trapped turn", () => {
		const paid = rollDiceAndMove(match([14, 0], 2), turn(2, 3));
		expect(ship(paid)?.inBlackHole).toBe(false);
		expect(ship(paid)?.blackHoleTurns).toBe(0);
		expect(ship(paid)?.credits).toBe(1150);
		expect(ship(paid)?.position).toBe(19);
		expect(paid.log.at(-2)?.message).toContain("Burned 50 CR of fuel");
	});

	it("lets a trapped ship buy its way out before rolling", () => {
		const trapped = match([14, 0]);
		const paid = payFuelEscape(trapped);

		expect(ship(paid)?.inBlackHole).toBe(false);
		expect(ship(paid)?.credits).toBe(1150);
		expect(paid.phase).toBe("awaiting-roll");

		// Freed before rolling, the ship now moves normally out of the pit.
		const moved = rollDiceAndMove(paid, turn(2, 3));
		expect(ship(moved)?.position).toBe(19);
		expect(ship(moved)?.credits).toBe(1150);
	});

	it("refuses input once the roll has been resolved", () => {
		const resolved = rollDiceAndMove(match([4, 0]), turn(2, 3));
		expect(rollDiceAndMove(resolved, turn(6, 6))).toBe(resolved);
		expect(payFuelEscape(resolved)).toBe(resolved);
		expect(endTurn(rollDiceAndMove(match([14, 0]), turn(2, 3))).phase).toBe("awaiting-roll");
	});
});

describe("wormholes", () => {
	it("warps from Wormhole Alpha to Wormhole Beta", () => {
		const warped = rollDiceAndMove(match([0, 2]), turn(3, 4)); // 7 spaces to Alpha

		expect(ship(warped)?.position).toBe(WORMHOLE_BETA_INDEX);
		expect(ship(warped)?.credits).toBe(1200); // Alpha → Beta never passes Earth
		expect(ship(warped)?.path).toMatchObject({
			warpFrom: WORMHOLE_ALPHA_INDEX,
			warpTo: WORMHOLE_BETA_INDEX,
		});
		expect(warped.log.at(-1)?.message).toContain("Warped through Wormhole Alpha");
	});

	it("warps from Wormhole Beta back to Alpha and pays the Earth flyby", () => {
		const warped = rollDiceAndMove(match([19, 2]), turn(1, 1)); // 2 spaces to Beta

		expect(ship(warped)?.position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(ship(warped)?.credits).toBe(1400);
		expect(ship(warped)?.path).toMatchObject({
			warpFrom: WORMHOLE_BETA_INDEX,
			warpTo: WORMHOLE_ALPHA_INDEX,
		});
	});

	it("pays the flyby for any warp leg that crosses space 0", () => {
		// 21 → 24 (Triangulum) warps 14 forward, crossing Earth on the way to 10.
		const warped = rollDiceAndMove(match([21, 2]), turn(1, 2));
		expect(ship(warped)?.position).toBe(10);
		expect(ship(warped)?.credits).toBe(1400);
	});

	it("leaves a ship that only lands beside a warp gate alone", () => {
		// 21 → 23 is Eris: an ordinary planet, so no warp gate fires.
		const parked = rollDiceAndMove(match([21, 2]), turn(1, 1));
		expect(ship(parked)?.position).toBe(23);
		expect(ship(parked)?.path).toMatchObject({ warpFrom: null, warpTo: null });
		expect(BOARD[23]?.name).toBe("Eris");
		expect(BOARD[24]?.name).toBe("Triangulum");
	});
});

describe("turn rotation", () => {
	it("rotates a two-player match", () => {
		let game = match([0, 0]);
		game = rollDiceAndMove(game, turn(2, 3));
		expect(game.phase).toBe("turn-resolved");
		game = endTurn(game);
		expect(game.currentPlayerIndex).toBe(1);
		game = rollDiceAndMove(game, turn(2, 3));
		expect(endTurn(game).currentPlayerIndex).toBe(0);
	});

	it("rotates a three-player match and closes the round", () => {
		let game = match([0, 0, 0]);
		for (let hand = 0; hand < 3; hand++) game = endTurn(rollDiceAndMove(game, turn(2, 3)));
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.round).toBe(2);
	});

	it("rotates a four-player match and skips eliminated crews", () => {
		let game = match([0, 0, 0, 0]);
		game = endTurn(rollDiceAndMove(game, turn(2, 3)));
		expect(game.currentPlayerIndex).toBe(1);

		// P4 is eliminated while the die is with P2, so turn order steps over it.
		// P4 is eliminated while the die is with P2, so turn order steps over it.
		const broken: GameState = {
			...game,
			players: game.players.map((ship, index) =>
				index === 3 ? { ...ship, bankrupt: true } : ship,
			),
		};
		expect(activePlayers(broken)).toHaveLength(3);
		expect(turnOrder(broken).map((ship) => ship.id)).toEqual(["P2", "P3", "P1"]);

		const skipped = endTurn(rollDiceAndMove(broken, turn(2, 3)));
		expect(skipped.currentPlayerIndex).toBe(2);
	});

	it("clears the previous flight when the turn is handed over", () => {
		let game = match([26, 2, 14, 21]);
		game = rollDiceAndMove(game, turn(1, 3));
		expect(game.players[0]?.path).not.toBeNull();
		game = endTurn(game);
		expect(game.players.every((ship) => ship.path === null)).toBe(true);
		expect(game.currentPlayerIndex).toBe(1);
	});
});

describe("the Event Horizon", () => {
	it("traps a crew the first time it flies in", () => {
		// A ship on Jupiter (12) rolls two aces and falls into the hole (14).
		const dived = rollDiceAndMove(match([12, 0, 0, 0]), turn(1, 1));
		expect(ship(dived)?.position).toBe(BLACK_HOLE_INDEX);
		expect(ship(dived)?.inBlackHole).toBe(true);
		expect(ship(dived)?.blackHoleTurns).toBe(0);
		expect(dived.log.at(-1)?.message).toContain("Black Hole");
	});

	it("keeps a trapped crew that rolls no doubles and lets doubles out", () => {
		const stuck = rollDiceAndMove(match([14, 0, 0, 0], 1), turn(2, 3));
		expect(ship(stuck)?.inBlackHole).toBe(true);
		expect(ship(stuck)?.position).toBe(BLACK_HOLE_INDEX);

		// A fresh match: the same trap, but one turn burnt deeper. (A single
		// match cannot roll twice — `endTurn` has to hand the die over first.)
		const escaped = rollDiceAndMove(match([14, 0, 0, 0], 2), turn(3, 3));
		expect(ship(escaped)?.inBlackHole).toBe(false);
		expect(ship(escaped)?.position).toBe(20);
		expect(ship(escaped)?.escapedThisTurn).toBe(true);
	});

	it("buys a trapped crew out for the fuel price, then moves it normally", () => {
		const paid = payFuelEscape(match([14, 0, 0, 0], 1));
		expect(ship(paid)?.inBlackHole).toBe(false);
		expect(ship(paid)?.credits).toBe(1150);
		expect(ship(paid)?.position).toBe(BLACK_HOLE_INDEX);

		// `payFuelEscape` keeps the turn open, so the same crew rolls next.
		const flown = rollDiceAndMove(paid, turn(3, 3));
		expect(ship(flown)?.position).toBe(20);
		expect(ship(flown)?.inBlackHole).toBe(false);
		expect(ship(flown)?.credits).toBe(1150);
	});
});
