import { spaceAt } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameState,
	type Player,
	type PlayerCount,
	type RollEvent,
	type RollOutcome,
	STARTING_CREDITS,
	WORMHOLE_JUMP,
} from "./types";

export function createGame(playerCount: PlayerCount): GameState {
	// Widen before the runtime check so invalid callers are caught, not just types.
	const count: number = playerCount;
	if (!Number.isInteger(count) || count < 2 || count > 4) {
		throw new RangeError(`Player count must be 2, 3, or 4 (got ${String(playerCount)})`);
	}
	const players: Player[] = Array.from({ length: count }, (_, id) => ({
		id,
		name: `Pilot ${id + 1}`,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, round: 1 };
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: state.currentPlayerIndex,
		round: state.round,
		...(state.lastRoll ? { lastRoll: [...state.lastRoll] as [number, number] } : {}),
	};
}

function validateDice(dice: [number, number]): void {
	const values: readonly number[] = dice;
	if (!Array.isArray(dice) || values.length !== 2) {
		throw new RangeError("Dice must be a pair of values");
	}
	for (const d of values) {
		if (!Number.isInteger(d) || d < 1 || d > 6) {
			throw new RangeError(`Die value must be an integer 1-6 (got ${String(d)})`);
		}
	}
}

function rollRandom(rng: () => number): [number, number] {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

/**
 * Rolls for the current player and settles the result synchronously.
 * Pure and immutable: the input state is never mutated, so the view can
 * animate `outcome.path` toward the already-settled returned state.
 * Rolling does not advance the turn; only `endTurn` does.
 */
export function rollDiceAndMove(state: GameState): { state: GameState; outcome: RollOutcome };
export function rollDiceAndMove(
	state: GameState,
	dice: [number, number],
): { state: GameState; outcome: RollOutcome };
export function rollDiceAndMove(
	state: GameState,
	dice: undefined,
	rng: () => number,
): { state: GameState; outcome: RollOutcome };
export function rollDiceAndMove(
	state: GameState,
	dice?: [number, number],
	rng?: () => number,
): { state: GameState; outcome: RollOutcome } {
	let rolled: [number, number];
	if (dice) {
		validateDice(dice);
		rolled = dice;
	} else if (rng) {
		rolled = rollRandom(rng);
	} else {
		throw new RangeError("rollDiceAndMove requires injected dice or an rng");
	}
	const next = cloneState(state);
	const player = next.players[next.currentPlayerIndex];
	if (!player) throw new RangeError("Game has no active player");
	const roll = rolled[0] + rolled[1];
	const isDoubles = rolled[0] === rolled[1];
	const events: RollEvent[] = [];

	next.lastRoll = [...rolled] as [number, number];

	// --- Trapped handling -------------------------------------------------
	if (player.inBlackHole) {
		if (isDoubles) {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "escaped", via: "doubles", cost: 0 });
		} else if (player.blackHoleTurns >= 2) {
			// Third trapped turn: auto-pay fuel (floored at 0) and move.
			const cost = Math.min(BLACK_HOLE_FUEL_COST, player.credits);
			player.credits -= cost;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "escaped", via: "fuel", cost });
		} else {
			player.blackHoleTurns += 1;
			events.push({ type: "held", blackHoleTurns: player.blackHoleTurns });
			return { state: next, outcome: { dice: [...rolled], path: [], events, payout: 0 } };
		}
	}

	// --- Movement ---------------------------------------------------------
	const from = player.position;
	const path: number[] = [];
	for (let step = 1; step <= roll; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}
	let payout = 0;
	if (from + roll >= BOARD_SIZE) {
		payout += EARTH_GRANT;
		events.push({ type: "earth-grant", amount: EARTH_GRANT });
	}
	let destination = (from + roll) % BOARD_SIZE;

	// --- Landing resolution: wormhole warp exactly once -------------------
	let warp: { from: number; to: number } | undefined;
	const landed = spaceAt(destination);
	if (landed.kind === "wormhole") {
		const warpFrom = destination;
		destination = (warpFrom + WORMHOLE_JUMP) % BOARD_SIZE;
		warp = { from: warpFrom, to: destination };
		if (warpFrom + WORMHOLE_JUMP >= BOARD_SIZE) {
			payout += EARTH_GRANT;
			events.push({ type: "earth-grant", amount: EARTH_GRANT });
		}
		events.push({ type: "warp", from: warpFrom, to: destination });
		player.credits += payout;
		player.position = destination;
	} else {
		if (spaceAt(destination).kind === "blackhole") {
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			events.push({ type: "trapped" });
		}
		player.credits += payout;
		player.position = destination;
	}

	return {
		state: next,
		outcome: {
			dice: [...rolled],
			path,
			...(warp ? { warp } : {}),
			events,
			payout,
		},
	};
}

/**
 * Frees the current player from the Black Hole by paying fuel, without
 * moving. Rejected (input state returned unchanged) when not trapped or
 * when credits are below the fuel cost.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	const next = cloneState(state);
	const active = next.players[next.currentPlayerIndex];
	if (!active) return state;
	active.credits -= BLACK_HOLE_FUEL_COST;
	active.inBlackHole = false;
	active.blackHoleTurns = 0;
	return next;
}

/** Advances the turn. Trapped players still consume their turn. */
export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	if (next.players.length === 0) return next;
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	if (next.currentPlayerIndex === 0) next.round += 1;
	return next;
}
