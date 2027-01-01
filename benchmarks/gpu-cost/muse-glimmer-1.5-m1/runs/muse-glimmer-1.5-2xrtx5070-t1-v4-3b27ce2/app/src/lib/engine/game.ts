import type { DiceRoll, DiceRoller, GameState, MoveEvent, Player } from "./types";
import { BOARD_SIZE } from "./types";

/**
 * Pure, immutable movement engine. All transitions return a new GameState
 * and never mutate their input.
 *
 * Two-way-door defaults (ENGINEERING.md): starting credits and the Earth
 * grant / Black Hole escape fee are documented constants, not magic numbers.
 */
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_FEE = 50;

const HULLS = [
	{ hull: "Vanguard", livery: "#4be1ff" },
	{ hull: "Cassini", livery: "#4fe3a5" },
	{ hull: "Helios", livery: "#ffb84d" },
	{ hull: "Aegis", livery: "#8f7bff" },
] as const;

/** Builds a DiceRoller from an injected uniform rng (the view supplies Math.random). */
export function createDiceRoller(rng: () => number): DiceRoller {
	const face = (): number => 1 + Math.floor(rng() * 6);
	return () => [face(), face()];
}

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${playerCount}`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => {
		const spec = HULLS[id];
		if (!spec) throw new RangeError(`Unsupported player index ${id}`);
		return {
			id,
			name: `${spec.hull}-${id + 1}`,
			hull: spec.hull,
			livery: spec.livery,
			credits: STARTING_CREDITS,
			position: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
	});
	return {
		players,
		currentPlayerIndex: 0,
		lastRoll: null,
		lastMove: null,
		turnCount: 0,
		rolledThisTurn: false,
	};
}

function validateRoll(roll: DiceRoll): void {
	for (const face of roll) {
		if (!Number.isInteger(face) || face < 1 || face > 6) {
			throw new RangeError(`Invalid dice face ${face}; faces must be integers 1-6`);
		}
	}
}

function replacePlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/** Steps `dice` spaces from `from`, applying Earth grant and a single wormhole warp. */
function stepMove(
	from: number,
	dice: DiceRoll,
): { final: number; path: number[]; warpedFrom: number | null; earthBonus: boolean } {
	const total = dice[0] + dice[1];
	const raw = from + total;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) {
		path.push((from + step) % BOARD_SIZE);
	}
	let final = raw % BOARD_SIZE;
	let earthBonus = raw >= BOARD_SIZE;
	let warpedFrom: number | null = null;
	if (final === 7 || final === 21) {
		warpedFrom = final;
		final = (final + 14) % BOARD_SIZE;
		path.push(final);
		if (warpedFrom === 21) earthBonus = true;
	}
	return { final, path, warpedFrom, earthBonus };
}

export function rollDiceAndMove(state: GameState, roller: DiceRoller): GameState {
	if (state.rolledThisTurn) {
		throw new Error("Active player has already rolled; call endTurn first");
	}
	const dice = roller();
	validateRoll(dice);
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No active player");

	if (player.inBlackHole) {
		const isDoubles = dice[0] === dice[1];
		const thirdAttempt = player.blackHoleTurns >= 2;
		if (!isDoubles && !thirdAttempt) {
			const trapped: Player = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
			const move: MoveEvent = {
				dice,
				from: player.position,
				path: [],
				warpedFrom: null,
				earthBonus: false,
				trapped: true,
				escaped: false,
			};
			return {
				...replacePlayer(state, trapped),
				lastRoll: dice,
				lastMove: move,
				rolledThisTurn: true,
			};
		}
		const autoPay = !isDoubles && thirdAttempt && player.credits >= BLACK_HOLE_ESCAPE_FEE;
		if (!isDoubles && !autoPay) {
			// Third failed roll but unaffordable: stay trapped, retry next turn.
			const move: MoveEvent = {
				dice,
				from: player.position,
				path: [],
				warpedFrom: null,
				earthBonus: false,
				trapped: true,
				escaped: false,
			};
			return { ...state, lastRoll: dice, lastMove: move, rolledThisTurn: true };
		}
		const freed: Player = {
			...player,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: autoPay ? player.credits - BLACK_HOLE_ESCAPE_FEE : player.credits,
		};
		return settleMove(state, freed, dice, true);
	}

	return settleMove(state, player, dice, false);
}

/** Moves a (possibly just-freed) player along the ring and settles landing effects. */
function settleMove(state: GameState, player: Player, dice: DiceRoll, escaped: boolean): GameState {
	const { final, path, warpedFrom, earthBonus } = stepMove(player.position, dice);
	const trapped = final === 14;
	const moved: Player = {
		...player,
		position: final,
		credits: player.credits + (earthBonus ? EARTH_GRANT : 0),
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
	};
	const move: MoveEvent = {
		dice,
		from: player.position,
		path,
		warpedFrom,
		earthBonus,
		trapped,
		escaped,
	};
	return {
		...replacePlayer(state, moved),
		lastRoll: dice,
		lastMove: move,
		rolledThisTurn: true,
	};
}

/**
 * Manual Black Hole escape: deducts 50 CR and clears the trap without moving.
 * Untrapped players, unaffordable fees, and already-rolled turns return the
 * state unchanged (no throw) so callers can use it as a guarded action.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || state.rolledThisTurn) return state;
	if (player.credits < BLACK_HOLE_ESCAPE_FEE) return state;
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_FEE,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return replacePlayer(state, freed);
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		turnCount: state.turnCount + 1,
		rolledThisTurn: false,
	};
}
