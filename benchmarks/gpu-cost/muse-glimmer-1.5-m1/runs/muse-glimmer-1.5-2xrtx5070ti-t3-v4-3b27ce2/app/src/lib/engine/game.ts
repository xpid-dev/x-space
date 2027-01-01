import {
	BLACK_HOLE_ESCAPE_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	FLEETS,
	type GameState,
	type MoveRecord,
	type Player,
	STARTING_CREDITS,
} from "./types.js";

const WORMHOLES: Record<number, number> = { 7: 21, 21: 7 };

function clonePlayers(state: GameState): Player[] {
	return state.players.map((p) => ({ ...p }));
}

function validateDice(dice: [number, number]): void {
	for (const d of dice) {
		if (!Number.isInteger(d) || d < 1 || d > 6) {
			throw new RangeError(`Dice values must be integers 1-6, got ${d}`);
		}
	}
}

function drawDie(rng: () => number): number {
	const r = rng();
	if (!(r >= 0 && r < 1)) throw new RangeError(`rng() must return [0, 1), got ${r}`);
	return Math.floor(r * 6) + 1;
}

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${playerCount}`);
	}
	const players: Player[] = FLEETS.slice(0, playerCount).map((fleet) => ({
		id: fleet.id,
		name: fleet.name,
		hull: fleet.hull,
		color: fleet.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, lastRoll: null, lastMove: null };
}

/**
 * Shared movement for a player who is moving (not trapped, or freed by doubles).
 * Handles wrap, Earth grant (once), one-way wormholes, and Black Hole trapping.
 */
function applyMovement(
	player: Player,
	dice: [number, number],
	escaped: "doubles" | null,
): { player: Player; move: MoveRecord } {
	const from = player.position;
	const total = dice[0] + dice[1];
	const path: number[] = [];
	for (let step = 1; step <= total; step++) path.push((from + step) % BOARD_SIZE);
	let passedEarth = path.includes(0);
	let landing = path[path.length - 1] as number;
	let warp: MoveRecord["warp"] = null;

	const warpTo = WORMHOLES[landing];
	if (warpTo !== undefined) {
		warp = { from: landing, to: warpTo };
		path.push(warpTo);
		// 21 -> 7 crosses Earth; 7 -> 21 does not.
		if (landing === 21) passedEarth = true;
		landing = warpTo;
	}

	const trapped = landing === 14;
	return {
		player: {
			...player,
			position: landing,
			credits: player.credits + (passedEarth ? EARTH_GRANT : 0),
			inBlackHole: trapped,
			blackHoleTurns: trapped ? 0 : 0,
		},
		move: {
			playerIndex: 0, // patched by caller
			from,
			path,
			dice: [...dice] as [number, number],
			passedEarth,
			warp,
			trapped,
			escaped,
		},
	};
}

export function rollDiceAndMove(
	state: GameState,
	options: { dice?: [number, number]; rng?: () => number } = {},
): GameState {
	const idx = state.currentPlayerIndex;
	const current = state.players[idx] as Player;
	let dice: [number, number];
	if (options.dice !== undefined) {
		validateDice(options.dice);
		dice = [...options.dice] as [number, number];
	} else if (options.rng !== undefined) {
		dice = [drawDie(options.rng), drawDie(options.rng)];
	} else {
		throw new RangeError("rollDiceAndMove requires explicit dice or an injected rng");
	}
	const isDoubles = dice[0] === dice[1];

	if (current.inBlackHole && !isDoubles) {
		// Trapped: stay put; on the 3rd attempt, auto-pay if affordable.
		const turns = Math.min(3, current.blackHoleTurns + 1);
		const players = clonePlayers(state);
		const player = players[idx] as Player;
		if (turns >= 3 && player.credits >= BLACK_HOLE_ESCAPE_COST) {
			player.credits -= BLACK_HOLE_ESCAPE_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			return {
				...state,
				players,
				lastRoll: dice,
				lastMove: {
					playerIndex: idx,
					from: player.position,
					path: [],
					dice,
					passedEarth: false,
					warp: null,
					trapped: false,
					escaped: "paid",
				},
			};
		}
		player.blackHoleTurns = turns;
		return {
			...state,
			players,
			lastRoll: dice,
			lastMove: {
				playerIndex: idx,
				from: player.position,
				path: [],
				dice,
				passedEarth: false,
				warp: null,
				trapped: true,
				escaped: null,
			},
		};
	}

	const players = clonePlayers(state);
	const result = applyMovement(
		players[idx] as Player,
		dice,
		current.inBlackHole ? "doubles" : null,
	);
	result.move.playerIndex = idx;
	players[idx] = result.player;
	return { ...state, players, lastRoll: dice, lastMove: result.move };
}

/**
 * Voluntary escape: pay 50 CR to leave the Black Hole in place (no move).
 * Returns null if the current player is not trapped or cannot afford it.
 */
export function escapeBlackHoleByPayment(state: GameState): GameState | null {
	const idx = state.currentPlayerIndex;
	const current = state.players[idx] as Player;
	if (!current.inBlackHole || current.credits < BLACK_HOLE_ESCAPE_COST) return null;
	const players = clonePlayers(state);
	const player = players[idx] as Player;
	player.credits -= BLACK_HOLE_ESCAPE_COST;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	return {
		...state,
		players,
		lastMove: {
			playerIndex: idx,
			from: player.position,
			path: [],
			dice: null,
			passedEarth: false,
			warp: null,
			trapped: false,
			escaped: "paid",
		},
	};
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		lastMove: null,
	};
}
