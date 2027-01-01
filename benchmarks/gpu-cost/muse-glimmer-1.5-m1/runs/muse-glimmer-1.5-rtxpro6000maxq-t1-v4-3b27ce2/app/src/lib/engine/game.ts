import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	type DiceRoll,
	EARTH_BONUS,
	ESCAPE_FUEL_COST,
	type GameState,
	type Player,
	type RollOptions,
	type RollResult,
	STARTING_CREDITS,
	type Warp,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types.js";

export const HULLS: readonly string[] = ["vanguard", "cassini", "helios", "aegis"];
export const PLAYER_COLORS: readonly string[] = ["#4be1ff", "#4fe3a5", "#ffb84d", "#8f7bff"];

function validateDice(dice: DiceRoll): void {
	const values: readonly unknown[] = dice;
	if (
		!Array.isArray(dice) ||
		values.length !== 2 ||
		!values.every((d) => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 6)
	) {
		throw new RangeError(`Dice must be two integers between 1 and 6, got [${String(dice)}]`);
	}
}

function dieFromRng(rng: () => number): number {
	const value = rng();
	if (!(value >= 0 && value < 1)) {
		throw new RangeError(`rng() must return a value in [0, 1), got ${value}`);
	}
	return Math.floor(value * 6) + 1;
}

export function rollDice(rng: () => number): DiceRoll {
	return [dieFromRng(rng), dieFromRng(rng)];
}

/** Crypto-backed fallback used only when the caller injects neither dice nor rng. */
function defaultRng(): number {
	const bytes = new Uint32Array(1);
	globalThis.crypto.getRandomValues(bytes);
	const value = bytes[0];
	if (value === undefined) throw new RangeError("crypto.getRandomValues returned no bytes");
	return value / 2 ** 32;
}

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${String(playerCount)}`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_: unknown, id: number) => ({
		id,
		name: `Player ${id + 1}`,
		hull: HULLS[id] ?? "vanguard",
		color: PLAYER_COLORS[id] ?? "#4be1ff",
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, round: 1 };
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : { ...p })),
	};
}

/**
 * Roll 2d6 and move the active player. Pure and immutable: returns a new
 * state and never mutates the input. See types.ts for the result contract.
 */
export function rollDiceAndMove(state: GameState, opts: RollOptions = {}): RollResult {
	const dice: DiceRoll = opts.dice ? opts.dice : rollDice(opts.rng ?? defaultRng);
	validateDice(dice);
	const [d1, d2] = dice;
	const isDoubles = d1 === d2;
	const current = state.players[state.currentPlayerIndex];
	if (!current) throw new RangeError("GameState has no current player");
	const player: Player = { ...current };

	// --- Trapped in the Black Hole -------------------------------------------
	if (player.inBlackHole) {
		const canPay = player.credits >= ESCAPE_FUEL_COST;
		const thirdFailedRoll = player.blackHoleTurns + 1 >= 3;
		if (isDoubles) {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
		} else if ((opts.payEscape || thirdFailedRoll) && canPay) {
			player.credits -= ESCAPE_FUEL_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
		} else {
			// Stay trapped; retry the auto-pay on every later failed roll.
			player.blackHoleTurns += 1;
			return {
				state: withPlayer(state, player),
				dice,
				path: [],
				earthBonus: 0,
				warped: null,
				trapped: true,
				escaped: false,
			};
		}
		return movePlayer(state, player, dice, true);
	}
	return movePlayer(state, player, dice, false);
}

function movePlayer(
	state: GameState,
	player: Player,
	dice: DiceRoll,
	escaped: boolean,
): RollResult {
	const sum = dice[0] + dice[1];
	const start = player.position;
	const raw = start + sum;
	const diceCrossedEarth = raw >= BOARD_SIZE;
	const landed = raw % BOARD_SIZE;
	const path: number[] = [];
	for (let step = 1; step <= sum; step++) path.push((start + step) % BOARD_SIZE);

	let warped: Warp | null = null;
	let finalPosition = landed;
	if (landed === WORMHOLE_ALPHA_INDEX || landed === WORMHOLE_BETA_INDEX) {
		const to = landed === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		warped = { from: landed, to };
		finalPosition = to; // Single warp only: arrival never re-triggers.
	}

	const warpCrossedEarth = warped !== null && warped.from + 14 >= BOARD_SIZE;
	const earthBonus: RollResult["earthBonus"] =
		diceCrossedEarth || warpCrossedEarth ? EARTH_BONUS : 0;
	player.credits += earthBonus;
	player.position = finalPosition;

	const trapped = finalPosition === BLACK_HOLE_INDEX;
	if (trapped) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
	}

	return {
		state: withPlayer(state, player),
		dice,
		path,
		earthBonus,
		warped,
		trapped,
		escaped,
	};
}

export function endTurn(state: GameState): GameState {
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: nextIndex,
		round: nextIndex === 0 ? state.round + 1 : state.round,
	};
}
