import { BLACK_HOLE_INDEX, BOARD_SIZE, EARTH_INDEX, isWormholeIndex } from "./board";
import type { DiceRoll, GameEvent, GameState, Player, RollEvent } from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const MAX_TRAPPED_TURNS = 3;

export const HULLS: readonly { hull: string; color: string }[] = [
	{ hull: "Vanguard", color: "#4be1ff" },
	{ hull: "Cassini", color: "#4fe3a5" },
	{ hull: "Helios", color: "#ffb84d" },
	{ hull: "Aegis", color: "#8f7bff" },
];

export type PlayerCount = 2 | 3 | 4;

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_, i) => ({
		id: i,
		name: `Commander ${i + 1}`,
		hull: HULLS[i]?.hull ?? `Hull ${i + 1}`,
		color: HULLS[i]?.color ?? "#4be1ff",
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, hasRolled: false, lastDice: null, events: [] };
}

function validateDice(dice: readonly unknown[]): asserts dice is DiceRoll {
	if (
		dice.length !== 2 ||
		!dice.every((d) => Number.isInteger(d) && (d as number) >= 1 && (d as number) <= 6)
	) {
		throw new RangeError(`dice must be two integers in 1..6 (got [${dice.join(", ")}])`);
	}
}

function rollFromRng(rng: () => number): DiceRoll {
	const next = (): number => {
		const v = rng();
		if (!Number.isFinite(v) || v < 0 || v >= 1) {
			throw new RangeError(`rng() must return a finite number in [0, 1) (got ${v})`);
		}
		return Math.floor(v * 6) + 1;
	};
	return [next(), next()];
}

interface MoveResult {
	landedOn: number;
	earthGrants: number;
	warpedFrom: number | null;
	finalPosition: number;
}

/** Step one tile at a time so Earth grants are counted per crossing. */
function stepMove(from: number, steps: number): MoveResult {
	let pos = from;
	let earthGrants = 0;
	for (let s = 0; s < steps; s++) {
		pos = (pos + 1) % BOARD_SIZE;
		if (pos === EARTH_INDEX) earthGrants++;
	}
	let warpedFrom: number | null = null;
	let finalPosition = pos;
	if (isWormholeIndex(pos)) {
		warpedFrom = pos;
		// Warp is a single jump of 14; only the 21 -> 7 route passes Earth.
		finalPosition = (pos + 14) % BOARD_SIZE;
		if (warpedFrom === 21) earthGrants++;
	}
	return { landedOn: pos, earthGrants, warpedFrom, finalPosition };
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

export interface RollOptions {
	readonly dice?: readonly [number, number];
	readonly rng?: () => number;
}

/**
 * Roll and move the active player. `dice` takes precedence over `rng`;
 * when neither is given, Math.random is used. Doubles never grant an extra
 * roll (except escaping the Black Hole, where they free the player).
 */
export function rollDiceAndMove(state: GameState, options: RollOptions = {}): GameState {
	if (state.hasRolled) throw new Error("Current player has already rolled this turn");
	const active = state.players[state.currentPlayerIndex];
	if (!active) throw new Error("No active player");
	let dice: DiceRoll;
	if (options.dice) {
		validateDice(options.dice);
		dice = options.dice;
	} else if (options.rng) {
		dice = rollFromRng(options.rng);
	} else {
		throw new Error("rollDiceAndMove requires explicit dice or an injectable rng");
	}
	const total = dice[0] + dice[1];
	const doubles = dice[0] === dice[1];

	let credits = active.credits;
	let position = active.position;
	let inBlackHole = active.inBlackHole;
	let blackHoleTurns = active.blackHoleTurns;
	let escapedByDoubles = false;
	let autoPaidEscape = false;
	let landedOn = active.position;
	let finalPosition = active.position;
	let warpedFrom: number | null = null;
	let earthGrants = 0;
	let trapped: boolean;

	if (inBlackHole) {
		if (doubles) {
			escapedByDoubles = true;
			inBlackHole = false;
			blackHoleTurns = 0;
			const mv = stepMove(position, total);
			({ landedOn, earthGrants, warpedFrom, finalPosition } = mv);
			credits += earthGrants * EARTH_GRANT;
			position = finalPosition;
			trapped = landedOn === BLACK_HOLE_INDEX;
			if (trapped) inBlackHole = true;
		} else if (blackHoleTurns + 1 >= MAX_TRAPPED_TURNS && credits >= BLACK_HOLE_FUEL_COST) {
			// Third failed roll: auto-pay fuel and move by the rolled dice.
			autoPaidEscape = true;
			credits -= BLACK_HOLE_FUEL_COST;
			inBlackHole = false;
			blackHoleTurns = 0;
			const mv = stepMove(position, total);
			({ landedOn, earthGrants, warpedFrom, finalPosition } = mv);
			credits += earthGrants * EARTH_GRANT;
			position = finalPosition;
			trapped = landedOn === BLACK_HOLE_INDEX;
			if (trapped) inBlackHole = true;
		} else {
			blackHoleTurns += 1;
			trapped = true;
		}
	} else {
		const mv = stepMove(position, total);
		({ landedOn, earthGrants, warpedFrom, finalPosition } = mv);
		credits += earthGrants * EARTH_GRANT;
		position = finalPosition;
		trapped = landedOn === BLACK_HOLE_INDEX;
		if (trapped) inBlackHole = true;
	}

	const event: RollEvent = {
		type: "roll",
		playerId: active.id,
		dice,
		from: active.position,
		landedOn,
		finalPosition,
		earthGrants,
		warpedFrom,
		trapped,
		escapedByDoubles,
		autoPaidEscape,
		blackHoleTurns,
	};
	return {
		...withPlayer(state, {
			...active,
			position,
			credits,
			inBlackHole,
			blackHoleTurns,
		}),
		hasRolled: true,
		lastDice: dice,
		events: [...state.events, event],
	};
}

/**
 * Voluntarily burn 50 CR fuel to escape the Black Hole. Only valid while
 * trapped after a failed roll (hasRolled === true); the player must then
 * End Turn — paying never grants a roll. Throws without changing state
 * when untrapped, unrolled, or unaffordable.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const active = state.players[state.currentPlayerIndex];
	if (!active?.inBlackHole) throw new Error("Active player is not in the Black Hole");
	if (!state.hasRolled) throw new Error("Roll first before paying Black Hole fuel");
	if (active.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error(`Insufficient credits for Black Hole escape (need ${BLACK_HOLE_FUEL_COST} CR)`);
	}
	const event: GameEvent = { type: "pay-escape", playerId: active.id, cost: BLACK_HOLE_FUEL_COST };
	return {
		...withPlayer(state, {
			...active,
			credits: active.credits - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		events: [...state.events, event],
	};
}

export function endTurn(state: GameState): GameState {
	if (!state.hasRolled) throw new Error("Cannot end turn before rolling");
	const nextPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextPlayerIndex,
		hasRolled: false,
		events: [...state.events, { type: "turn-ended", nextPlayerIndex }],
	};
}
