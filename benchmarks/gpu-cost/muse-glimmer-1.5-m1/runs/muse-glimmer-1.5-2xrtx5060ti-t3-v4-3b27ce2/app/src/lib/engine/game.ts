import { HULLS } from "../fleet.js";
import { BOARD_SIZE } from "./board.js";
import type { GameState, MoveEvent, Player } from "./types.js";

export const STARTING_CREDITS = 1500;
export const EARTH_PAYOUT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
/** Failed trapped rolls before auto-pay is attempted. */
export const BLACK_HOLE_AUTO_PAY_TURNS = 3;

const EARTH = 0;
const WORMHOLE_ALPHA = 7;
const BLACK_HOLE = 14;
const WORMHOLE_BETA = 21;

export type PlayerCount = 2 | 3 | 4;

export interface RollOptions {
	dice?: readonly [number, number];
	rng?: () => number;
	/** Explicit fuel payment to escape the Black Hole before moving. */
	payBlackHoleEscape?: boolean;
}

function clonePlayer(p: Player): Player {
	return { ...p };
}

function withPlayer(state: GameState, index: number, player: Player): GameState {
	const players = state.players.map((p, i) => (i === index ? player : clonePlayer(p)));
	return { ...state, players };
}

export function createGame(playerCount: PlayerCount): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i++) {
		const hull = HULLS[i];
		if (!hull) throw new RangeError(`No hull available for seat ${i}`);
		players.push({
			id: i,
			name: `Player ${i + 1}`,
			hull: hull.id,
			color: hull.color,
			position: EARTH,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return { players, currentPlayerIndex: 0, round: 1, lastRoll: null, lastMove: null };
}

function validateDice(dice: readonly [number, number]): void {
	for (const die of dice) {
		if (!Number.isInteger(die) || die < 1 || die > 6) {
			throw new RangeError(`die value out of range 1-6: ${die}`);
		}
	}
}

function rollOne(rng: () => number): number {
	const value = 1 + Math.floor(rng() * 6);
	// Clamp against a misbehaving rng returning exactly 1 or out of range.
	return Math.min(6, Math.max(1, value));
}

function warpDestination(index: number): number | null {
	if (index === WORMHOLE_ALPHA) return WORMHOLE_BETA;
	if (index === WORMHOLE_BETA) return WORMHOLE_ALPHA;
	return null;
}

/** True when moving forward `steps` from `from` passes or lands on Earth. */
function crossesEarth(from: number, steps: number): boolean {
	return from + steps >= BOARD_SIZE;
}

export function rollDiceAndMove(state: GameState, opts: RollOptions = {}): GameState {
	const playerIndex = state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player) throw new RangeError("currentPlayerIndex out of range");

	let dice: readonly [number, number];
	if (opts.dice) {
		validateDice(opts.dice);
		dice = opts.dice;
	} else {
		if (!opts.rng) throw new Error("rollDiceAndMove requires injected dice or rng");
		dice = [rollOne(opts.rng), rollOne(opts.rng)];
	}
	const total = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];
	const from = player.position;

	const next = clonePlayer(player);
	let escaped = false;
	let moved = true;

	if (next.inBlackHole) {
		if (isDoubles) {
			escaped = true;
			next.inBlackHole = false;
			next.blackHoleTurns = 0;
		} else if (opts.payBlackHoleEscape) {
			if (next.credits < BLACK_HOLE_FUEL_COST) {
				throw new Error("Insufficient credits to pay Black Hole escape fuel");
			}
			next.credits -= BLACK_HOLE_FUEL_COST;
			escaped = true;
			next.inBlackHole = false;
			next.blackHoleTurns = 0;
		} else {
			next.blackHoleTurns = Math.min(BLACK_HOLE_AUTO_PAY_TURNS, next.blackHoleTurns + 1);
			if (
				next.blackHoleTurns >= BLACK_HOLE_AUTO_PAY_TURNS &&
				next.credits >= BLACK_HOLE_FUEL_COST
			) {
				next.credits -= BLACK_HOLE_FUEL_COST;
				escaped = true;
				next.inBlackHole = false;
				next.blackHoleTurns = 0;
			} else {
				moved = false;
			}
		}
	}

	let steppedTo = from;
	let warpFrom: number | null = null;
	let warpTo: number | null = null;
	let passedEarth = false;
	let earthPayout = 0;

	if (moved) {
		passedEarth = crossesEarth(from, total);
		steppedTo = (from + total) % BOARD_SIZE;
		if (passedEarth) {
			next.credits += EARTH_PAYOUT;
			earthPayout = EARTH_PAYOUT;
		}
		// Single warp only — never chains back through the destination wormhole.
		const destination = warpDestination(steppedTo);
		if (destination !== null) {
			warpFrom = steppedTo;
			warpTo = destination;
			if (destination === WORMHOLE_ALPHA && !passedEarth) {
				// Warping 21 -> 7 crosses Earth.
				next.credits += EARTH_PAYOUT;
				earthPayout += EARTH_PAYOUT;
				passedEarth = true;
			}
			steppedTo = destination;
		}
		next.position = steppedTo;
		if (next.position === BLACK_HOLE) {
			next.inBlackHole = true;
			next.blackHoleTurns = 0;
		}
	}

	const lastMove: MoveEvent = {
		playerId: player.id,
		from,
		steppedTo,
		warpFrom,
		warpTo,
		passedEarth,
		earthPayout,
		trapped: next.inBlackHole,
		escaped,
		moved,
		dice,
		total,
	};
	const updated = withPlayer(state, playerIndex, next);
	return {
		...updated,
		lastRoll: { playerId: player.id, dice, total },
		lastMove,
	};
}

/** Pay escape fuel from the Black Hole without rolling. Ship stays in place. */
export function payBlackHoleEscape(state: GameState): GameState {
	const playerIndex = state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player) throw new RangeError("currentPlayerIndex out of range");
	if (!player.inBlackHole) throw new Error("Player is not in the Black Hole");
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error("Insufficient credits to pay Black Hole escape fuel");
	}
	const next = clonePlayer(player);
	next.credits -= BLACK_HOLE_FUEL_COST;
	next.inBlackHole = false;
	next.blackHoleTurns = 0;
	return withPlayer(state, playerIndex, next);
}

export function endTurn(state: GameState): GameState {
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	const round = nextIndex === 0 ? state.round + 1 : state.round;
	return {
		...state,
		players: state.players.map(clonePlayer),
		currentPlayerIndex: nextIndex,
		round,
	};
}
