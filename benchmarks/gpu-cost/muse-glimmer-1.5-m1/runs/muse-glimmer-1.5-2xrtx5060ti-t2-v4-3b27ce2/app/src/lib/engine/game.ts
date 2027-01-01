import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS } from "./board";
import type { DiceRoller, GameState, Player, PlayerCount } from "./types";

function validateDice(dice: [number, number]): void {
	if (
		!Number.isInteger(dice[0]) ||
		!Number.isInteger(dice[1]) ||
		dice[0] < 1 ||
		dice[0] > 6 ||
		dice[1] < 1 ||
		dice[1] > 6
	) {
		throw new RangeError(`Invalid dice roll: ${JSON.stringify(dice)}`);
	}
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}

function moveFrom(
	start: number,
	dice: [number, number],
): { final: number; crossedEarth: boolean; warpedFrom: number | null } {
	const total = dice[0] + dice[1];
	let pos = start;
	let crossedEarth = false;
	for (let step = 0; step < total; step++) {
		pos = (pos + 1) % BOARD_SIZE;
		if (pos === 0) crossedEarth = true;
	}
	let final = pos;
	let warpedFrom: number | null = null;
	if (final === 7) {
		warpedFrom = 7;
		final = 21;
	} else if (final === 21) {
		warpedFrom = 21;
		final = 7;
		// Warping 21 -> 7 passes Earth.
		crossedEarth = true;
	}
	return { final, crossedEarth, warpedFrom };
}

export function createGame(count: PlayerCount): GameState {
	if (![2, 3, 4].includes(count)) {
		throw new RangeError(`Player count must be 2, 3, or 4, got ${count}`);
	}
	const players: Player[] = Array.from({ length: count }, (_, i) => ({
		id: i,
		index: i,
		name: `Player ${i + 1}`,
		livery: i,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
		hasRolled: false,
	}));
	return { players, currentPlayerIndex: 0, round: 1, dice: null };
}

export function rollDiceAndMove(
	state: GameState,
	rollDice?: DiceRoller,
	rng?: () => number,
): GameState {
	const current = state.players[state.currentPlayerIndex];
	if (!current || current.hasRolled) return state;
	let dice: [number, number];
	if (rollDice) {
		dice = rollDice();
	} else if (rng) {
		dice = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
	} else {
		throw new RangeError("rollDiceAndMove requires an injected dice roller or rng");
	}
	validateDice(dice);
	const isDoubles = dice[0] === dice[1];

	if (current.inBlackHole) {
		if (isDoubles) {
			const freed: Player = { ...current, inBlackHole: false, blackHoleTurns: 0 };
			const { final, crossedEarth } = moveFrom(current.position, dice);
			const moved: Player = {
				...freed,
				position: final,
				credits: freed.credits + (crossedEarth ? EARTH_GRANT : 0),
				hasRolled: true,
				...(final === 14 ? { inBlackHole: true, blackHoleTurns: 0 } : {}),
			};
			return { ...withPlayer(state, moved), dice };
		}
		const turns = current.blackHoleTurns + 1;
		if (turns >= 3 && current.credits >= BLACK_HOLE_ESCAPE_COST) {
			const freed: Player = {
				...current,
				credits: current.credits - BLACK_HOLE_ESCAPE_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
				hasRolled: true,
			};
			return { ...withPlayer(state, freed), dice };
		}
		return { ...withPlayer(state, { ...current, blackHoleTurns: turns, hasRolled: true }), dice };
	}

	const { final, crossedEarth } = moveFrom(current.position, dice);
	const moved: Player = {
		...current,
		position: final,
		credits: current.credits + (crossedEarth ? EARTH_GRANT : 0),
		hasRolled: true,
		...(final === 14 ? { inBlackHole: true, blackHoleTurns: 0 } : {}),
	};
	return { ...withPlayer(state, moved), dice };
}

/** Pre-roll escape: frees a trapped player for fuel cost, leaving hasRolled untouched. */
export function payBlackHoleEscape(state: GameState): GameState {
	const current = state.players[state.currentPlayerIndex];
	if (!current?.inBlackHole || current.credits < BLACK_HOLE_ESCAPE_COST) return state;
	return withPlayer(state, {
		...current,
		credits: current.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

export function endTurn(state: GameState): GameState {
	const current = state.players[state.currentPlayerIndex];
	if (!current?.hasRolled) return state;
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: next,
		round: next === 0 ? state.round + 1 : state.round,
		dice: null,
		players: state.players.map((p) => (p.id === current.id ? { ...p, hasRolled: false } : p)),
	};
}
