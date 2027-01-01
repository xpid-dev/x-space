import {
	BLACK_HOLE_FUEL_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameState,
	type HullId,
	type LastMove,
	type Player,
	STARTING_CREDITS,
	WORMHOLE_WARP,
} from "./types";

export const SEAT_DEFAULTS: ReadonlyArray<{ name: string; hull: HullId; color: string }> = [
	{ name: "Commander 1", hull: "Vanguard", color: "#4be1ff" },
	{ name: "Commander 2", hull: "Cassini", color: "#ffb84d" },
	{ name: "Commander 3", hull: "Helios", color: "#4fe3a5" },
	{ name: "Commander 4", hull: "Aegis", color: "#8f7bff" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (playerCount % 1 !== 0 || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`createGame requires 2–4 players, got ${String(playerCount)}`);
	}
	return {
		players: SEAT_DEFAULTS.slice(0, playerCount).map((seat, id) => ({
			id,
			name: seat.name,
			hull: seat.hull,
			color: seat.color,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		turnCount: 0,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}

interface MoveResult {
	position: number;
	path: number[];
	earthGrants: number;
	warpedFrom: number | null;
	trapped: boolean;
}

/** Single-pass resolution: step-by-step Earth grants, one warp (no chain), trap on landing 14. */
function computeMove(from: number, total: number): MoveResult {
	const path: number[] = [];
	let earthGrants = 0;
	let pos = from;
	for (let step = 0; step < total; step += 1) {
		pos = (pos + 1) % BOARD_SIZE;
		path.push(pos);
		if (pos === 0) earthGrants += 1;
	}
	let warpedFrom: number | null = null;
	if (pos === 7 || pos === 21) {
		warpedFrom = pos;
		pos = (pos + WORMHOLE_WARP) % BOARD_SIZE;
		path.push(pos);
		// 21 → 7 passes Earth once; 7 → 21 does not.
		if (warpedFrom === 21) earthGrants += 1;
	}
	return { position: pos, path, earthGrants, warpedFrom, trapped: pos === 14 };
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}

function settledMove(
	state: GameState,
	player: Player,
	dice: readonly [number, number],
	move: MoveResult,
	flags: { escaped?: boolean; autoPaid?: boolean },
): GameState {
	const next: Player = {
		...player,
		position: move.position,
		credits: player.credits + move.earthGrants * EARTH_GRANT,
		inBlackHole: move.trapped,
		blackHoleTurns: move.trapped ? 0 : player.blackHoleTurns,
	};
	const lastMove: LastMove = {
		dice,
		total: dice[0] + dice[1],
		path: move.path,
		passedEarth: move.earthGrants > 0,
		earthGrants: move.earthGrants,
		warpedFrom: move.warpedFrom,
		trapped: move.trapped,
		escaped: flags.escaped ?? false,
		stayedInBlackHole: false,
		paidEscape: false,
		autoPaid: flags.autoPaid ?? false,
	};
	return { ...withPlayer(state, next), hasRolled: true, lastRoll: dice, lastMove };
}

/**
 * Rolls 2d6 via `rng` (exactly two calls, `1 + floor(rng() * 6)` each) and
 * moves the active player. No-op (same reference) if already rolled.
 * Trapped: doubles escape + move; 3rd non-double auto-pays 50 (floored at 0)
 * and escapes + moves; otherwise stays with `blackHoleTurns` incremented.
 */
export function rollDiceAndMove(state: GameState, rng: () => number): GameState {
	if (state.hasRolled) return state;
	const dice: readonly [number, number] = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
	const player = state.players[state.currentPlayerIndex] as Player;

	if (!player.inBlackHole) {
		return settledMove(state, player, dice, computeMove(player.position, dice[0] + dice[1]), {});
	}

	if (dice[0] === dice[1]) {
		const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		return settledMove(state, freed, dice, computeMove(freed.position, dice[0] + dice[1]), {
			escaped: true,
		});
	}

	const turns = player.blackHoleTurns + 1;
	if (turns >= 3) {
		// Deliberate asymmetry: the 3rd-turn auto-pay floors at 0 so the
		// player is never stuck; a manual pay below requires a full 50.
		const freed: Player = {
			...player,
			credits: Math.max(0, player.credits - BLACK_HOLE_FUEL_COST),
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		return settledMove(state, freed, dice, computeMove(freed.position, dice[0] + dice[1]), {
			escaped: true,
			autoPaid: true,
		});
	}

	const stayed: Player = { ...player, blackHoleTurns: turns };
	const lastMove: LastMove = {
		dice,
		total: dice[0] + dice[1],
		path: [],
		passedEarth: false,
		earthGrants: 0,
		warpedFrom: null,
		trapped: true,
		escaped: false,
		stayedInBlackHole: true,
		paidEscape: false,
		autoPaid: false,
	};
	return { ...withPlayer(state, stayed), hasRolled: true, lastRoll: dice, lastMove };
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		turnCount: state.turnCount + 1,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}

/**
 * Manual pre-roll escape from the Black Hole: deducts 50 CR and frees the
 * player with no movement. No-op (same reference) when untrapped, already
 * rolled, or credits < 50. Resets `blackHoleTurns` and records `paidEscape`.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole || state.hasRolled || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const lastMove: LastMove = {
		dice: [0, 0],
		total: 0,
		path: [freed.position],
		passedEarth: false,
		earthGrants: 0,
		warpedFrom: null,
		trapped: false,
		escaped: true,
		stayedInBlackHole: false,
		paidEscape: true,
		autoPaid: false,
	};
	return { ...withPlayer(state, freed), hasRolled: false, lastRoll: null, lastMove };
}
