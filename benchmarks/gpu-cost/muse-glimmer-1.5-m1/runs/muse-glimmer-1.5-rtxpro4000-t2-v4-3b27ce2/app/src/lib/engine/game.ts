import { BLACK_HOLE_INDEX, BOARD_SIZE, WORMHOLE_ALPHA, WORMHOLE_BETA } from "./board.js";
import type { DicePair, GameState, HullId, Player, RollResult } from "./types.js";

export const STARTING_CREDITS = 1500;
export const EARTH_PAYOUT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_AUTO_PAY_TURNS = 3;

const HULLS: readonly HullId[] = ["vanguard", "cassini", "helios", "aegis"];

function validateDice(dice: DicePair): void {
	for (const d of dice) {
		if (d % 1 !== 0 || d < 1 || d > 6) {
			throw new RangeError(`die value must be an integer 1-6, got ${d}`);
		}
	}
}

function withPlayer(state: GameState, updated: Player): GameState {
	const players = state.players.map((p) => (p.id === updated.id ? updated : p));
	return { ...state, players };
}

/** Shared dice-move resolution: wrap payout, landing warp (no chains), trap on 14. */
function resolveMove(
	player: Player,
	total: number,
): {
	player: Player;
	path: number[];
	earthPayouts: number;
	warped: RollResult["warped"];
	trapped: boolean;
} {
	const start = player.position;
	const landing = (start + total) % BOARD_SIZE;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) path.push((start + step) % BOARD_SIZE);
	let earthPayouts = Math.floor((start + total) / BOARD_SIZE);
	let final = landing;
	let warped: RollResult["warped"] = null;
	if (landing === WORMHOLE_ALPHA || landing === WORMHOLE_BETA) {
		const to = landing === WORMHOLE_ALPHA ? WORMHOLE_BETA : WORMHOLE_ALPHA;
		if (landing === WORMHOLE_BETA) earthPayouts += 1; // warp passes Earth
		warped = { from: landing, to };
		final = to;
		path.push(to);
	}
	const trapped = final === BLACK_HOLE_INDEX;
	const updated: Player = {
		...player,
		position: final,
		credits: player.credits + earthPayouts * EARTH_PAYOUT,
		inBlackHole: trapped,
		blackHoleTurns: 0,
	};
	return { player: updated, path, earthPayouts, warped, trapped };
}

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i++) {
		players.push({
			id: i,
			name: `Commander ${i + 1}`,
			hull: HULLS[i] as HullId,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return { players, currentPlayerIndex: 0 };
}

export function rollDiceAndMove(
	state: GameState,
	dice: DicePair,
): { state: GameState; result: RollResult } {
	validateDice(dice);
	const total = dice[0] + dice[1];
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no current player");

	if (player.inBlackHole) {
		const isDoubles = dice[0] === dice[1];
		if (!isDoubles) {
			const turns = Math.min(player.blackHoleTurns + 1, BLACK_HOLE_AUTO_PAY_TURNS);
			// Auto-pay attempt only when the counter reaches 3 (re-attempted each
			// subsequent trapped roll while unaffordable).
			if (turns >= BLACK_HOLE_AUTO_PAY_TURNS && player.credits >= BLACK_HOLE_ESCAPE_COST) {
				const updated: Player = {
					...player,
					credits: player.credits - BLACK_HOLE_ESCAPE_COST,
					inBlackHole: false,
					blackHoleTurns: 0,
				};
				return {
					state: withPlayer(state, updated),
					result: {
						dice,
						total,
						path: [player.position],
						passedEarth: false,
						earthPayouts: 0,
						warped: null,
						trapped: true,
						escaped: true,
						autoPaid: true,
					},
				};
			}
			const updated: Player = { ...player, blackHoleTurns: turns };
			return {
				state: withPlayer(state, updated),
				result: {
					dice,
					total,
					path: [player.position],
					passedEarth: false,
					earthPayouts: 0,
					warped: null,
					trapped: true,
					escaped: false,
					autoPaid: false,
				},
			};
		}
		// Doubles escape: free, move the full roll through the generic path.
		const moved = resolveMove({ ...player, inBlackHole: false }, total);
		return {
			state: withPlayer(state, moved.player),
			result: {
				dice,
				total,
				path: moved.path,
				passedEarth: moved.earthPayouts > 0,
				earthPayouts: moved.earthPayouts,
				warped: moved.warped,
				trapped: moved.trapped,
				escaped: true,
				autoPaid: false,
			},
		};
	}

	const moved = resolveMove(player, total);
	return {
		state: withPlayer(state, moved.player),
		result: {
			dice,
			total,
			path: moved.path,
			passedEarth: moved.earthPayouts > 0,
			earthPayouts: moved.earthPayouts,
			warped: moved.warped,
			trapped: moved.trapped,
			escaped: false,
			autoPaid: false,
		},
	};
}

/** Voluntary Black Hole escape: deduct fuel, clear trap, move nowhere. No-op if untrapped or unaffordable. */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return state;
	return withPlayer(state, {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
	};
}
