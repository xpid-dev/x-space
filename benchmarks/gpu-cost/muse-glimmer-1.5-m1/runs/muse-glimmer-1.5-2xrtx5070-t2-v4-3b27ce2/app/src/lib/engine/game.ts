import {
	BLACK_HOLE_AUTO_PAY_ATTEMPTS,
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_INDEX,
	EARTH_GRANT,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./board.js";
import type { GameState, HullClass, MoveEvent, Player } from "./types.js";

export interface RosterEntry {
	name: string;
	hull: HullClass;
	livery: string;
}

export const ROSTER: readonly RosterEntry[] = [
	{ name: "VANGUARD-1", hull: "Vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "Cassini", livery: "#4fe3a5" },
	{ name: "HELIOS-3", hull: "Helios", livery: "#ffb84d" },
	{ name: "AEGIS-4", hull: "Aegis", livery: "#8f7bff" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	const count: number = playerCount;
	if (count % 1 !== 0 || count < 2 || count > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${playerCount}`);
	}
	const players: Player[] = ROSTER.slice(0, playerCount).map((entry, i) => ({
		id: `p${i + 1}`,
		name: entry.name,
		hull: entry.hull,
		livery: entry.livery,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}

function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("current player index out of range");
	return player;
}

/** `rng` must return a float in [0, 1); each face is `1 + floor(rng() * 6)`. */
function rollFace(rng: () => number): number {
	const value = rng();
	if (!(value >= 0 && value < 1)) {
		throw new RangeError(`rng must return a number in [0, 1), got ${value}`);
	}
	return 1 + Math.floor(value * 6);
}

function replacePlayer(state: GameState, index: number, player: Player): GameState {
	const players = state.players.slice();
	players[index] = player;
	return { ...state, players };
}

export function rollDiceAndMove(state: GameState, rng: () => number): GameState {
	if (state.hasRolled) return state;
	const first = rollFace(rng);
	const second = rollFace(rng);
	const dice: [number, number] = [first, second];
	const total = first + second;
	const player = currentPlayer(state);
	const isDoubles = first === second;
	const base: GameState = { ...state, hasRolled: true, lastRoll: { dice, total } };

	if (player.inBlackHole && !isDoubles) {
		const attempts = Math.min(player.blackHoleTurns + 1, BLACK_HOLE_AUTO_PAY_ATTEMPTS);
		// On the 3rd (and every later saturated) failed attempt, auto-pay if affordable.
		if (attempts >= BLACK_HOLE_AUTO_PAY_ATTEMPTS && player.credits >= BLACK_HOLE_ESCAPE_COST) {
			const freed: Player = {
				...player,
				credits: player.credits - BLACK_HOLE_ESCAPE_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
			};
			const lastMove: MoveEvent = {
				playerId: player.id,
				from: player.position,
				path: [],
				earthGrants: 0,
			};
			return { ...replacePlayer(base, state.currentPlayerIndex, freed), lastMove };
		}
		const stalled: Player = { ...player, blackHoleTurns: attempts };
		const lastMove: MoveEvent = {
			playerId: player.id,
			from: player.position,
			path: [],
			earthGrants: 0,
		};
		return { ...replacePlayer(base, state.currentPlayerIndex, stalled), lastMove };
	}

	// Normal movement (or doubles escape from the Black Hole).
	const path: number[] = [];
	let position = player.position;
	let earthGrants = 0;
	for (let step = 0; step < total; step++) {
		position = (position + 1) % 28;
		path.push(position);
		if (position === 0) earthGrants++;
	}

	let warpedFrom: number | undefined;
	if (position === WORMHOLE_ALPHA_INDEX || position === WORMHOLE_BETA_INDEX) {
		warpedFrom = position;
		// Warp leg passes Earth exactly once (7->21 does not; 21->7 does).
		if (warpedFrom === WORMHOLE_BETA_INDEX) earthGrants++;
		position = (position + WORMHOLE_DISTANCE) % 28;
	}

	const moved: Player = {
		...player,
		position,
		credits: player.credits + earthGrants * EARTH_GRANT,
		inBlackHole: position === BLACK_HOLE_INDEX,
		blackHoleTurns: position === BLACK_HOLE_INDEX ? 0 : 0,
	};
	const lastMove: MoveEvent = {
		playerId: player.id,
		from: player.position,
		path,
		...(warpedFrom !== undefined ? { warpedFrom } : {}),
		earthGrants,
	};
	return { ...replacePlayer(base, state.currentPlayerIndex, moved), lastMove };
}

/**
 * Manual pre-roll escape. No-op (same reference) when not trapped, already
 * rolled, or credits < cost. On success: deduct cost, clear trap, no movement;
 * `hasRolled` stays false so the player rolls normally afterwards.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = currentPlayer(state);
	if (!player.inBlackHole || state.hasRolled || player.credits < BLACK_HOLE_ESCAPE_COST) {
		return state;
	}
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return replacePlayer(state, state.currentPlayerIndex, freed);
}

export function endTurn(state: GameState): GameState {
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: next,
		round: next === 0 ? state.round + 1 : state.round,
		hasRolled: false,
	};
}
