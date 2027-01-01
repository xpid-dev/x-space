/**
 * Pure, immutable movement engine (docs/2-milestone-poc.md §3).
 * Every function returns a new GameState; the input is never mutated.
 * RNG is injectable so unit tests and the E2E `?dice=` seam stay deterministic.
 */
import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_PAIR,
} from "./board";
import type { GameState, LastRoll, Player, PlayerCount, RollEvent } from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_FEE = 50;
/** Failed non-doubles attempts before the auto-pay attempt kicks in. */
export const BLACK_HOLE_AUTO_PAY_ATTEMPT = 3;

export const HULL_NAMES = ["Vanguard", "Cassini", "Helios", "Aegis"] as const;

/** Pinned defaults by seat index — UI liveries/hulls must agree with this table. */
export const PLAYER_DEFAULTS: readonly { name: string; livery: string }[] = [
	{ name: "VANGUARD-1", livery: "#4be1ff" },
	{ name: "CASSINI-2", livery: "#ffb84d" },
	{ name: "HELIOS-3", livery: "#4fe3a5" },
	{ name: "AEGIS-4", livery: "#ff5c77" },
];

export function isPlayerCount(value: number): value is PlayerCount {
	return value === 2 || value === 3 || value === 4;
}

export function createGame(playerCount: PlayerCount): GameState {
	if (!isPlayerCount(playerCount)) {
		throw new RangeError(`createGame expects 2, 3 or 4 players, got ${playerCount}`);
	}
	const players: Player[] = PLAYER_DEFAULTS.slice(0, playerCount).map((defaults, id) => ({
		id,
		name: defaults.name,
		hullIndex: id as 0 | 1 | 2 | 3,
		livery: defaults.livery,
		credits: STARTING_CREDITS,
		position: EARTH_INDEX,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, hasRolled: false, lastRoll: null };
}

export function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("GameState has no current player");
	return player;
}

export function canPayBlackHoleEscape(state: GameState): boolean {
	const player = currentPlayer(state);
	return player.inBlackHole && !state.hasRolled && player.credits >= BLACK_HOLE_ESCAPE_FEE;
}

function rollOneDie(rng: () => number): number {
	return 1 + Math.floor(rng() * 6);
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}

/** Step indices for a dice move (start exclusive), before any warp. */
export function dicePath(from: number, roll: number): number[] {
	const path: number[] = [];
	for (let step = 1; step <= roll; step += 1) path.push((from + step) % BOARD_SIZE);
	return path;
}

/**
 * Resolve a free (non-trapped) move: Earth grants, one wormhole warp, trap.
 * Returns the moved player plus the events in resolution order.
 */
function resolveFreeMove(
	player: Player,
	dice: [number, number],
): { player: Player; path: number[]; events: RollEvent[] } {
	const roll = dice[0] + dice[1];
	const from = player.position;
	const path = dicePath(from, roll);
	const landing = path[path.length - 1] ?? from;
	const events: RollEvent[] = [{ type: "move", from, to: landing, dice }];

	let credits = player.credits;
	const wraps = Math.floor((from + roll) / BOARD_SIZE);
	if (wraps > 0) {
		credits += EARTH_GRANT * wraps;
		events.push({ type: "earth-grant", amount: EARTH_GRANT * wraps, wraps });
	}

	let position = landing;
	const warpTarget = WORMHOLE_PAIR[landing];
	if (warpTarget !== undefined) {
		// Exactly one warp; the destination never re-warps. Beta → Alpha passes
		// Earth, which is a single flat grant (not the wrap formula re-applied).
		const warpGrant = landing === WORMHOLE_BETA_INDEX ? EARTH_GRANT : 0;
		if (warpGrant > 0) credits += warpGrant;
		events.push({ type: "wormhole", from: landing, to: warpTarget, grant: warpGrant });
		position = warpTarget;
	}

	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;
	if (position === BLACK_HOLE_INDEX) {
		inBlackHole = true;
		blackHoleTurns = 0;
		events.push({ type: "black-hole-trap", position });
	}
	return {
		player: { ...player, position, credits, inBlackHole, blackHoleTurns },
		path,
		events,
	};
}

function rollTrapped(
	player: Player,
	dice: [number, number],
): { player: Player; path: number[]; events: RollEvent[] } {
	if (dice[0] === dice[1]) {
		const events: RollEvent[] = [{ type: "black-hole-escape", dice }];
		const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		const resolved = resolveFreeMove(freed, dice);
		return {
			player: resolved.player,
			path: resolved.path,
			events: [...events, ...resolved.events],
		};
	}
	const attempts = player.blackHoleTurns + 1;
	if (attempts >= BLACK_HOLE_AUTO_PAY_ATTEMPT && player.credits >= BLACK_HOLE_ESCAPE_FEE) {
		return {
			player: {
				...player,
				credits: player.credits - BLACK_HOLE_ESCAPE_FEE,
				inBlackHole: false,
				blackHoleTurns: 0,
			},
			path: [],
			events: [{ type: "black-hole-auto-pay", amount: BLACK_HOLE_ESCAPE_FEE }],
		};
	}
	// Unaffordable on/after attempt 3: stays trapped; the auto-pay is retried
	// on every later failed roll (attempts keep counting, fee deducted once).
	return {
		player: { ...player, blackHoleTurns: attempts },
		path: [],
		events: [{ type: "black-hole-stay", attempts }],
	};
}

export function rollDiceAndMove(state: GameState, rng: () => number): GameState {
	if (state.hasRolled) return state;
	const player = currentPlayer(state);
	const dice: [number, number] = [rollOneDie(rng), rollOneDie(rng)];
	const outcome = player.inBlackHole ? rollTrapped(player, dice) : resolveFreeMove(player, dice);
	const lastRoll: LastRoll = { dice, path: outcome.path, events: outcome.events };
	return { ...withPlayer(state, outcome.player), hasRolled: true, lastRoll };
}

/**
 * Pay 50 CR to leave the Black Hole before rolling. No-op (returns the input
 * unchanged) when the current player is not trapped, has already rolled, or
 * cannot afford the fee. Paying consumes the turn (no move, hasRolled = true).
 */
export function escapeBlackHoleByPayment(state: GameState): GameState {
	if (!canPayBlackHoleEscape(state)) return state;
	const player = currentPlayer(state);
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_FEE,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const lastRoll: LastRoll = {
		dice: [0, 0],
		path: [],
		events: [{ type: "black-hole-payment", amount: BLACK_HOLE_ESCAPE_FEE }],
		viaPayment: true,
	};
	return { ...withPlayer(state, freed), hasRolled: true, lastRoll };
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		hasRolled: false,
		lastRoll: null,
	};
}
