import {
	BLACK_HOLE,
	BLACK_HOLE_ESCAPE_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameEvent,
	type GameState,
	type Player,
	type RollResult,
	STARTING_CREDITS,
	WORMHOLE_ALPHA,
	WORMHOLE_BETA,
} from "./types";

const CALLSIGNS = ["VANGUARD-1", "CASSINI-2", "HELIOS-3", "AEGIS-4"] as const;

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	return {
		players: Array.from({ length: playerCount }, (_, id) => ({
			id,
			name: CALLSIGNS[id] ?? `PLAYER-${id + 1}`,
			credits: STARTING_CREDITS,
			position: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		turnCount: 0,
		lastRoll: null,
	};
}

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

function dieFromRng(rng: () => number): number {
	const v = rng();
	if (!Number.isFinite(v) || v < 0 || v >= 1) {
		throw new RangeError(`rng() must return a value in [0, 1); got ${v}`);
	}
	return 1 + Math.floor(v * 6);
}

function validateDie(d: number): void {
	if (!Number.isInteger(d) || d < 1 || d > 6) {
		throw new RangeError(`die value must be an integer 1-6; got ${d}`);
	}
}

export interface RollOptions {
	/** Explicit dice; takes precedence over rng. */
	dice?: readonly [number, number];
	rng?: () => number;
}

/**
 * Roll two dice and move the current player. Pure and immutable: the input
 * state is never mutated. Earth grant is paid once for the initial wrap
 * (pos + total >= 28) plus once for a 21 -> 7 warp (never both for one warp).
 * `path` contains dice steps only; warps arrive as events.
 */
export function rollDiceAndMove(state: GameState, opts: RollOptions = {}): RollResult {
	let dice: readonly [number, number];
	if (opts.dice !== undefined) {
		validateDie(opts.dice[0]);
		validateDie(opts.dice[1]);
		dice = [opts.dice[0], opts.dice[1]];
	} else if (opts.rng) {
		dice = [dieFromRng(opts.rng), dieFromRng(opts.rng)];
	} else {
		throw new RangeError("rollDiceAndMove requires explicit dice or an injectable rng");
	}
	const total = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];

	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) throw new RangeError("currentPlayerIndex out of range");
	const events: GameEvent[] = [];
	const base: GameState = {
		players,
		currentPlayerIndex: state.currentPlayerIndex,
		turnCount: state.turnCount + 1,
		lastRoll: dice,
	};

	if (player.inBlackHole) {
		if (isDoubles) {
			events.push({ type: "escaped", playerId: player.id, method: "doubles" });
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			return moveFrom(player, total, base, events);
		}
		player.blackHoleTurns += 1;
		// 3rd (and every later) non-double re-attempts auto-pay.
		if (player.blackHoleTurns >= 3 && player.credits >= BLACK_HOLE_ESCAPE_COST) {
			player.credits -= BLACK_HOLE_ESCAPE_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "escaped", playerId: player.id, method: "auto-paid" });
			return moveFrom(player, total, base, events);
		}
		return { state: base, dice, path: [], events };
	}

	return moveFrom(player, total, base, events);
}

function moveFrom(player: Player, total: number, base: GameState, events: GameEvent[]): RollResult {
	const start = player.position;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) {
		path.push((start + step) % BOARD_SIZE);
	}
	let landing = path[path.length - 1] ?? start;
	if (start + total >= BOARD_SIZE) {
		player.credits += EARTH_GRANT;
		events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT });
	}
	if (landing === WORMHOLE_ALPHA || landing === WORMHOLE_BETA) {
		const to = landing === WORMHOLE_ALPHA ? WORMHOLE_BETA : WORMHOLE_ALPHA;
		if (landing === WORMHOLE_BETA) {
			player.credits += EARTH_GRANT;
			events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT });
		}
		events.push({ type: "wormhole", playerId: player.id, from: landing, to });
		landing = to;
	}
	player.position = landing;
	if (landing === BLACK_HOLE) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "trapped", playerId: player.id });
	}
	return { state: base, dice: base.lastRoll ?? [0, 0], path, events };
}

export function endTurn(state: GameState): GameState {
	return {
		players: clonePlayers(state.players),
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		turnCount: state.turnCount,
		lastRoll: state.lastRoll,
	};
}

/**
 * Voluntary 50 CR Black Hole escape. No movement. Returns the same state
 * reference when untrapped or unaffordable (credits never go negative).
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return state;
	const players = clonePlayers(state.players);
	const p = players[state.currentPlayerIndex];
	if (!p) return state;
	p.credits -= BLACK_HOLE_ESCAPE_COST;
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	return { ...state, players };
}
