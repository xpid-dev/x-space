import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_MAX_FAILED_ROLLS,
	EARTH_PAYOUT,
	STARTING_CREDITS,
} from "./board.js";
import type { GameState, Hull, Player, Roll, RollResult } from "./types.js";

export interface FleetSeat {
	name: string;
	hull: Hull;
	livery: string;
}

/** Seat order used by Setup previews and ship rendering (index === player id). */
export const FLEET_SEATS: readonly FleetSeat[] = [
	{ name: "VANGUARD-1", hull: "Vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "Cassini", livery: "#4fe3a5" },
	{ name: "HELIOS-3", hull: "Helios", livery: "#ffb84d" },
	{ name: "AEGIS-4", hull: "Aegis", livery: "#8f7bff" },
];

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be an integer between 2 and 4, got ${playerCount}`);
	}
	const players: Player[] = FLEET_SEATS.slice(0, playerCount).map((seat, id) => ({
		id,
		name: seat.name,
		hull: seat.hull,
		livery: seat.livery,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, lastRoll: null };
}

function rollFromRng(rng: () => number): Roll {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

function validateRoll(roll: Roll): void {
	const [a, b] = roll;
	if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 6 || b < 1 || b > 6) {
		throw new RangeError(`dice faces must be integers 1-6, got [${a}, ${b}]`);
	}
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/** Move an untrapped (or just-freed) player by the dice, applying Earth/warp/trap. */
function movePlayer(
	player: Player,
	roll: Roll,
): {
	player: Player;
	path: number[];
	passedEarth: boolean;
	warpedFrom?: 7 | 21;
	trapped: boolean;
	payout: number;
} {
	const sum = roll[0] + roll[1];
	const start = player.position;
	const path: number[] = [];
	for (let step = 1; step <= sum; step++) path.push((start + step) % 28);
	const destination = (start + sum) % 28;
	const diceCrossedEarth = start + sum >= 28;
	let finalPosition = destination;
	let warpedFrom: 7 | 21 | undefined;
	if (destination === 7) {
		warpedFrom = 7;
		finalPosition = 21;
	} else if (destination === 21) {
		warpedFrom = 21;
		finalPosition = 7;
	}
	const passedEarth = diceCrossedEarth || warpedFrom === 21;
	const payout = passedEarth ? EARTH_PAYOUT : 0;
	const trapped = finalPosition === 14;
	return {
		player: {
			...player,
			position: finalPosition,
			credits: player.credits + payout,
			inBlackHole: trapped,
			blackHoleTurns: 0,
		},
		path,
		passedEarth,
		...(warpedFrom !== undefined ? { warpedFrom } : {}),
		trapped,
		payout,
	};
}

export function rollDiceAndMove(
	state: GameState,
	roller?: () => Roll,
	rng?: () => number,
): RollResult {
	const active = state.players[state.currentPlayerIndex];
	if (!active) throw new RangeError("state has no active player");
	let roll: Roll;
	if (roller) roll = roller();
	else if (rng) roll = rollFromRng(rng);
	else throw new Error("rollDiceAndMove requires a roller or an rng");
	validateRoll(roll);
	const isDoubles = roll[0] === roll[1];

	if (active.inBlackHole && !isDoubles && active.blackHoleTurns + 1 < BLACK_HOLE_MAX_FAILED_ROLLS) {
		const player: Player = { ...active, blackHoleTurns: active.blackHoleTurns + 1 };
		return {
			state: withPlayer({ ...state, lastRoll: roll }, player),
			roll,
			path: [],
			passedEarth: false,
			trapped: true,
			escaped: false,
			autoPaid: 0,
			payout: 0,
		};
	}

	if (active.inBlackHole) {
		// Doubles escape free; on the 3rd failed attempt auto-pay (clamped) and move.
		const autoPaid = isDoubles ? 0 : Math.min(BLACK_HOLE_ESCAPE_COST, active.credits);
		const freed: Player = {
			...active,
			credits: active.credits - autoPaid,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		const moved = movePlayer(freed, roll);
		return {
			state: withPlayer({ ...state, lastRoll: roll }, moved.player),
			roll,
			path: moved.path,
			passedEarth: moved.passedEarth,
			...(moved.warpedFrom !== undefined ? { warpedFrom: moved.warpedFrom } : {}),
			trapped: moved.trapped,
			escaped: true,
			autoPaid,
			payout: moved.payout,
		};
	}

	const moved = movePlayer(active, roll);
	return {
		state: withPlayer({ ...state, lastRoll: roll }, moved.player),
		roll,
		path: moved.path,
		passedEarth: moved.passedEarth,
		...(moved.warpedFrom !== undefined ? { warpedFrom: moved.warpedFrom } : {}),
		trapped: moved.trapped,
		escaped: false,
		autoPaid: 0,
		payout: moved.payout,
	};
}

/**
 * Pay the 50 CR fuel fee to leave the Black Hole. Current player only;
 * the ship stays in place and rolls normally next. Returns null (unchanged)
 * when the current player is not trapped or cannot afford the fee.
 */
export function payBlackHoleEscape(state: GameState): GameState | null {
	const active = state.players[state.currentPlayerIndex];
	if (!active?.inBlackHole || active.credits < BLACK_HOLE_ESCAPE_COST) return null;
	return withPlayer(state, {
		...active,
		credits: active.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

export function endTurn(state: GameState): GameState {
	if (state.players.length === 0) return state;
	return { ...state, currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length };
}
