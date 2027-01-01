import type { GameState, MoveRecord, Player } from "./types";
import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	EARTH_GRANT,
	HULLS,
	STARTING_CREDITS,
} from "./types";

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (playerCount < 2 || playerCount > 4 || playerCount % 1 !== 0) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	const players: Player[] = HULLS.slice(0, playerCount).map((hull, id) => ({
		id,
		name: `${hull.label} · ${hull.callsign}`,
		hull: hull.id,
		color: hull.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		turnPhase: "awaitingRoll",
		lastRoll: null,
		lastMove: null,
	};
}

function assertDice(dice: readonly [number, number]): void {
	for (const d of dice) {
		if (d % 1 !== 0 || d < 1 || d > 6) {
			throw new RangeError(`die value must be an integer 1–6, got ${d}`);
		}
	}
}

function withPlayer(state: GameState, updated: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === updated.id ? updated : p)) };
}

/**
 * Pure, immutable roll-and-move. Dice are injected (view layer owns RNG so
 * tests/E2E are deterministic); validation runs before the phase guard.
 * No-op (returns the input reference) when not awaiting a roll.
 * Trapped players: doubles escape and move normally; otherwise they stay,
 * `blackHoleTurns` increments, and the 3rd failed roll auto-pays 50 CR
 * (floored at 0) to escape. All outcomes land in `awaitingEndTurn`.
 * Landing resolution applies exactly once — a warp destination never re-warps.
 */
export function rollDiceAndMove(state: GameState, dice: readonly [number, number]): GameState {
	assertDice(dice);
	if (state.turnPhase !== "awaitingRoll") return state;

	const player = state.players[state.currentPlayerIndex] as Player;
	const [d1, d2] = dice;
	const isDoubles = d1 === d2;
	const sum = d1 + d2;
	const base: Pick<MoveRecord, "playerId" | "dice"> = {
		playerId: player.id,
		dice: [d1, d2] as const,
	};

	if (player.inBlackHole && !isDoubles) {
		const turns = player.blackHoleTurns + 1;
		const autoPaid = turns >= BLACK_HOLE_MAX_TURNS;
		const updated: Player = autoPaid
			? {
					...player,
					inBlackHole: false,
					blackHoleTurns: 0,
					credits: Math.max(0, player.credits - BLACK_HOLE_ESCAPE_COST),
				}
			: { ...player, blackHoleTurns: turns };
		const move: MoveRecord = {
			...base,
			path: [],
			passedEarth: false,
			warpedFrom: null,
			trapped: false,
			escaped: autoPaid,
			earthGrant: 0,
			autoPaid,
		};
		return {
			...withPlayer(state, updated),
			turnPhase: "awaitingEndTurn",
			lastRoll: [d1, d2],
			lastMove: move,
		};
	}

	const escaped = player.inBlackHole;
	const path: number[] = [];
	let pos = player.position;
	for (let i = 0; i < sum; i++) {
		pos = (pos + 1) % BOARD_SIZE;
		path.push(pos);
	}
	const passedEarth = player.position + sum >= BOARD_SIZE;
	let credits = player.credits + (passedEarth ? EARTH_GRANT : 0);
	let warpedFrom: 7 | 21 | null = null;
	let trapped = false;
	let finalPos = pos;

	if (pos === 7 || pos === 21) {
		warpedFrom = pos;
		finalPos = (pos + 14) % BOARD_SIZE;
		// 21 → 7 passes Earth; 7 → 21 does not.
		if (pos === 21) credits += EARTH_GRANT;
	} else if (pos === 14) {
		trapped = true;
	}

	const updated: Player = {
		...player,
		position: finalPos,
		credits,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : 0,
	};
	const move: MoveRecord = {
		...base,
		path,
		passedEarth,
		warpedFrom,
		trapped,
		escaped,
		earthGrant: (passedEarth ? EARTH_GRANT : 0) + (warpedFrom === 21 ? EARTH_GRANT : 0),
		autoPaid: false,
	};
	return {
		...withPlayer(state, updated),
		turnPhase: "awaitingEndTurn",
		lastRoll: [d1, d2],
		lastMove: move,
	};
}

/** Manual Black Hole escape: trapped + awaitingRoll only. Stays put. */
export function payBlackHoleEscape(state: GameState): GameState {
	if (state.turnPhase !== "awaitingRoll" || !state.lastRoll) return state;
	const player = state.players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole) return state;
	const updated: Player = {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: Math.max(0, player.credits - BLACK_HOLE_ESCAPE_COST),
	};
	const move: MoveRecord = {
		playerId: player.id,
		dice: state.lastRoll,
		path: [],
		passedEarth: false,
		warpedFrom: null,
		trapped: false,
		escaped: true,
		earthGrant: 0,
		autoPaid: false,
	};
	return { ...withPlayer(state, updated), turnPhase: "awaitingEndTurn", lastMove: move };
}

export function endTurn(state: GameState): GameState {
	if (state.turnPhase !== "awaitingEndTurn") return state;
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		turnPhase: "awaitingRoll",
	};
}
