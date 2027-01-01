import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS } from "./board";
import { type DiceRoll, type GameState, HULLS, type Player } from "./types";

export type DiceRoller = () => DiceRoll;

function missingRoller(): DiceRoll {
	throw new Error("rollDiceAndMove requires explicit dice or an injected roller");
}

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

function assertDice(dice: DiceRoll): void {
	if (
		dice.d1 % 1 !== 0 ||
		dice.d2 % 1 !== 0 ||
		dice.d1 < 1 ||
		dice.d1 > 6 ||
		dice.d2 < 1 ||
		dice.d2 > 6
	) {
		throw new RangeError(`Invalid dice values: ${dice.d1}, ${dice.d2}`);
	}
}

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	const players: Player[] = HULLS.slice(0, playerCount).map((hull, i) => ({
		id: i,
		name: hull.label,
		hull: hull.id,
		color: hull.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, phase: "awaiting-roll", lastRoll: null, lastMove: null };
}

/**
 * Roll and move the current player. Pure: returns a new state, never mutates.
 * Phase guard runs before dice validation (illegal phase ⇒ unchanged state).
 * Trapped players: doubles frees and moves normally; otherwise the turn fails
 * (blackHoleTurns increments). On the 3rd failed roll, auto-pay 50 CR if
 * affordable (frees in place, no move); if unaffordable, stays trapped.
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: DiceRoll,
	roller: DiceRoller = missingRoller,
): GameState {
	if (state.phase !== "awaiting-roll") return state;
	const roll = dice ?? roller();
	assertDice(roll);

	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) return state;
	const from = player.position;
	const total = roll.d1 + roll.d2;
	const isDoubles = roll.d1 === roll.d2;

	if (player.inBlackHole && !isDoubles) {
		player.blackHoleTurns += 1;
		let trapped = true;
		if (player.blackHoleTurns >= 3 && player.credits >= BLACK_HOLE_ESCAPE_COST) {
			player.credits -= BLACK_HOLE_ESCAPE_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			trapped = false;
		}
		return {
			...state,
			players,
			phase: "awaiting-end",
			lastRoll: { ...roll },
			lastMove: { playerId: player.id, from, path: [], earthPassed: false, trapped },
		};
	}

	// Free movement (untrapped, or trapped and rolled doubles).
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	const path: number[] = [];
	for (let step = 1; step <= total; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}
	const landing = path[path.length - 1] ?? from;
	const earthPassed = from + total >= BOARD_SIZE;
	if (earthPassed) player.credits += EARTH_GRANT;

	let destination = landing;
	let warpedTo: number | undefined;
	if (landing === 7) {
		destination = 21;
		warpedTo = 21;
	} else if (landing === 21) {
		destination = 7;
		warpedTo = 7;
		player.credits += EARTH_GRANT; // warp passes Earth
	}

	player.position = destination;
	const trapped = destination === 14;
	if (trapped) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
	}
	return {
		...state,
		players,
		phase: "awaiting-end",
		lastRoll: { ...roll },
		lastMove: { playerId: player.id, from, path, warpedTo, earthPassed, trapped },
	};
}

/** Pay 50 CR to escape the Black Hole in place. Leaves phase awaiting-roll. */
export function payBlackHoleEscape(state: GameState): GameState {
	if (state.phase !== "awaiting-roll") return state;
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return state;
	const players = clonePlayers(state.players);
	const current = players[state.currentPlayerIndex];
	if (!current) return state;
	current.credits -= BLACK_HOLE_ESCAPE_COST;
	current.inBlackHole = false;
	current.blackHoleTurns = 0;
	return { ...state, players };
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end") return state;
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		phase: "awaiting-roll",
		lastRoll: null,
		lastMove: null,
	};
}
