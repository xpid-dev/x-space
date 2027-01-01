import type { GameEvent, GameState, Player, RollResult } from "./types";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	DEFAULT_FLEET,
	EARTH_GRANT,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	return {
		players: DEFAULT_FLEET.slice(0, playerCount).map((d, i) => ({
			id: i,
			name: d.name,
			hull: d.hull,
			color: d.color,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		rolledThisTurn: false,
		lastRoll: null,
	};
}

function validateDice(dice: readonly [number, number]): void {
	for (const d of dice) {
		if (d !== Math.floor(d) || d < 1 || d > 6)
			throw new RangeError(`dice faces must be integers 1-6 (got ${d})`);
	}
}

function withPlayer(state: GameState, index: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)),
	};
}

/** Resolve landing on a dice-step destination (single wormhole, no chaining). */
function resolveLanding(
	player: Player,
	landing: number,
	events: GameEvent[],
): { player: Player; event: GameEvent | null } {
	if (landing === WORMHOLE_ALPHA_INDEX) {
		const event: GameEvent = { type: "wormhole-warp", playerId: player.id, from: 7, to: 21 };
		events.push(event);
		return { player: { ...player, position: 21 }, event };
	}
	if (landing === WORMHOLE_BETA_INDEX) {
		events.push({ type: "earth-grant", playerId: player.id });
		const event: GameEvent = { type: "wormhole-warp", playerId: player.id, from: 21, to: 7 };
		events.push(event);
		return { player: { ...player, position: 7, credits: player.credits + EARTH_GRANT }, event };
	}
	if (landing === BLACK_HOLE_INDEX) {
		const event: GameEvent = { type: "blackhole-capture", playerId: player.id };
		events.push(event);
		return {
			player: { ...player, position: landing, inBlackHole: true, blackHoleTurns: 0 },
			event,
		};
	}
	return { player: { ...player, position: landing }, event: null };
}

function movePlayer(
	state: GameState,
	player: Player,
	total: number,
): { state: GameState; path: number[]; events: GameEvent[] } {
	const events: GameEvent[] = [];
	const path: number[] = [];
	let pos = player.position;
	let credits = player.credits;
	// Earth grant exactly once when a dice step crosses/passes index 0 (pos+total>=28).
	if (pos + total >= BOARD_SIZE) {
		credits += EARTH_GRANT;
		events.push({ type: "earth-grant", playerId: player.id });
	}
	for (let step = 0; step < total; step++) {
		pos = (pos + 1) % BOARD_SIZE;
		path.push(pos);
	}
	const { player: landed } = resolveLanding({ ...player, credits }, pos, events);
	return {
		state: {
			...state,
			players: state.players.map((p) => (p.id === player.id ? landed : p)),
			rolledThisTurn: true,
			lastRoll: state.lastRoll,
		},
		path,
		events,
	};
}

export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): RollResult {
	// Double-roll guard first: return input state unchanged, no validation, no events.
	if (state.rolledThisTurn) {
		return { state, dice: state.lastRoll ?? dice ?? [1, 1], path: [], events: [] };
	}
	let roll: readonly [number, number];
	if (dice) {
		roll = dice;
	} else if (rng) {
		roll = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
	} else {
		throw new RangeError("dice or rng is required");
	}
	validateDice(roll);
	const player = state.players[state.currentPlayerIndex] as Player;
	const total = roll[0] + roll[1];
	const isDoubles = roll[0] === roll[1];

	if (!player.inBlackHole) {
		const { state: moved, path, events } = movePlayer({ ...state, lastRoll: roll }, player, total);
		return { state: moved, dice: roll, path, events };
	}

	// Trapped: attempt increments; doubles always escape (incl. 3rd); 3rd non-doubles auto-pays if affordable.
	const attempt = player.blackHoleTurns + 1;
	if (isDoubles) {
		const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		const { state: moved, path, events } = movePlayer({ ...state, lastRoll: roll }, freed, total);
		events.unshift({ type: "blackhole-escape", playerId: player.id, method: "doubles" });
		return { state: moved, dice: roll, path, events };
	}
	if (attempt >= 3 && player.credits >= BLACK_HOLE_FUEL_COST) {
		const freed: Player = {
			...player,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: player.credits - BLACK_HOLE_FUEL_COST,
		};
		const next = withPlayer(
			{ ...state, lastRoll: roll, rolledThisTurn: true },
			state.currentPlayerIndex,
			{
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: freed.credits,
			},
		);
		return {
			state: next,
			dice: roll,
			path: [],
			events: [{ type: "blackhole-escape", playerId: player.id, method: "paid" }],
		};
	}
	const next = withPlayer(
		{ ...state, lastRoll: roll, rolledThisTurn: true },
		state.currentPlayerIndex,
		{
			blackHoleTurns: attempt,
		},
	);
	return {
		state: next,
		dice: roll,
		path: [],
		events: [{ type: "blackhole-stay", playerId: player.id, attempt }],
	};
}

/** Manual fuel escape. Precondition: current player trapped and credits >= 50. Frees and allows a same-turn roll. */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) return state;
	return withPlayer({ ...state, rolledThisTurn: false, lastRoll: null }, state.currentPlayerIndex, {
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
	});
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		rolledThisTurn: false,
		lastRoll: null,
	};
}
