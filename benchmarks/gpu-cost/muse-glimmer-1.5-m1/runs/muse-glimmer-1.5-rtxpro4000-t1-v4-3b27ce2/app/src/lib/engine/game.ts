import type { GameEvent, GameState, Player, RollResult } from "./types";

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_FEE = 50;
export const WORMHOLE_JUMP = 14;
export const AUTO_PAY_TURN = 3;

const FLEET: ReadonlyArray<{ name: string; hull: Player["hull"]; color: string }> = [
	{ name: "VANGUARD-1", hull: "vanguard", color: "#4be1ff" },
	{ name: "CASSINI-2", hull: "cassini", color: "#4fe3a5" },
	{ name: "HELIOS-3", hull: "helios", color: "#ffb84d" },
	{ name: "AEGIS-4", hull: "aegis", color: "#8f7bff" },
];

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	const players: Player[] = FLEET.slice(0, playerCount).map((fleet, i) => ({
		id: i,
		name: fleet.name,
		hull: fleet.hull,
		color: fleet.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, turnCount: 0 };
}

function rollDie(rng: () => number): number {
	const value = rng();
	if (!(value >= 0 && value < 1))
		throw new RangeError(`rng() must return a value in [0, 1), got ${value}`);
	return Math.floor(value * 6) + 1;
}

function cloneWithPlayer(state: GameState, player: Player, patch: Partial<Player>): GameState {
	const players = state.players.map((p) => (p.id === player.id ? { ...p, ...patch } : p));
	return { ...state, players };
}

/**
 * Pure, immutable roll + move. Never mutates `state`. Does not advance the
 * turn — call `endTurn` afterwards. RNG is injected (unit floats in [0,1));
 * tests pass stubs, the UI passes a queue-backed rng.
 *
 * rng is required (no Math.random default in the engine); the UI injects a
 * queue-backed rng. Black Hole escape precedence: doubles (free) > payFuel
 * option (50 CR, only if affordable) > auto-pay on the 3rd trapped turn.
 * A failed escape increments blackHoleTurns and the ship does not move.
 */
export function rollDiceAndMove(
	state: GameState,
	rng: () => number,
	opts: { payFuel?: boolean } = {},
): RollResult {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Game has no current player");
	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const roll: [number, number] = [d1, d2];
	const doubles = d1 === d2;
	const events: GameEvent[] = [];
	let next = state;

	if (player.inBlackHole) {
		const affordable = player.credits >= BLACK_HOLE_FUEL_FEE;
		if (doubles) {
			events.push({ type: "black-hole-escape", playerId: player.id, method: "doubles" });
		} else if (opts.payFuel && affordable) {
			events.push({ type: "black-hole-escape", playerId: player.id, method: "fuel" });
			next = cloneWithPlayer(next, player, {
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: player.credits - BLACK_HOLE_FUEL_FEE,
			});
		} else if (player.blackHoleTurns + 1 >= AUTO_PAY_TURN && affordable) {
			events.push({ type: "black-hole-escape", playerId: player.id, method: "auto-fuel" });
			next = cloneWithPlayer(next, player, {
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: player.credits - BLACK_HOLE_FUEL_FEE,
			});
		} else {
			const turns = player.blackHoleTurns + 1;
			events.push({ type: "black-hole-stayed", playerId: player.id, turns });
			next = { ...cloneWithPlayer(next, player, { blackHoleTurns: turns }), lastRoll: roll };
			return { state: next, roll, path: [], events };
		}
	}

	const start = player.position;
	const total = d1 + d2;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) path.push((start + step) % BOARD_SIZE);
	const raw = start + total;
	const landing = raw % BOARD_SIZE;
	let position = landing;
	let credits = next.players[player.id]?.credits ?? player.credits;

	// Earth grant: once when the dice path crosses a multiple of 28.
	if (Math.floor(raw / BOARD_SIZE) > Math.floor(start / BOARD_SIZE)) {
		credits += EARTH_GRANT;
		events.push({
			type: "earth-grant",
			playerId: player.id,
			amount: EARTH_GRANT,
			reason: landing === 0 ? "land" : "pass",
		});
	}

	// Only landing on a wormhole warps; the destination never re-triggers.
	if (landing === 7 || landing === 21) {
		const to = (landing + WORMHOLE_JUMP) % BOARD_SIZE;
		events.push({ type: "wormhole-warp", playerId: player.id, from: landing, to });
		position = to;
		if (landing === 21) {
			// Warping 21 -> 7 crosses Earth.
			credits += EARTH_GRANT;
			events.push({
				type: "earth-grant",
				playerId: player.id,
				amount: EARTH_GRANT,
				reason: "warp",
			});
		}
	}

	const trapped = position === 14;
	if (trapped) events.push({ type: "black-hole-captured", playerId: player.id });

	next = cloneWithPlayer(next, player, {
		position,
		credits,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : 0,
	});
	next = { ...next, lastRoll: roll };
	return { state: next, roll, path, events };
}

export function endTurn(state: GameState): GameState {
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextIndex,
		turnCount: state.turnCount + (nextIndex === 0 ? 1 : 0),
	};
}
