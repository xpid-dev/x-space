import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { DicePair, GameEvent, GameState, Player, RollResult } from "./types";
import { HULL_IDS } from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const ESCAPE_COST = 50;
export const MAX_ESCAPE_ATTEMPTS = 3;
export const WARP_DISTANCE = 14;

const DEFAULT_NAMES: readonly string[] = ["Vanguard-1", "Cassini-2", "Helios-3", "Aegis-4"];

/** Create a fresh game. Players start on Earth (0) with 1500 CR. */
export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be an integer from 2 to 4, got ${playerCount}`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => ({
		id,
		name: DEFAULT_NAMES[id] ?? `Player ${id + 1}`,
		hull: HULL_IDS[id] ?? "vanguard",
		position: EARTH_INDEX,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, lastRoll: null, turnNumber: 0 };
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: state.currentPlayerIndex,
		lastRoll: state.lastRoll,
		turnNumber: state.turnNumber,
	};
}

function validateDice(dice: readonly [number, number]): DicePair {
	const [a, b] = dice;
	if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 6 || b < 1 || b > 6) {
		throw new RangeError(`Dice faces must be integers from 1 to 6, got [${a}, ${b}]`);
	}
	return [a, b] as const;
}

function rollFromRng(rng: () => number): DicePair {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as const;
}

interface MoveOutcome {
	events: GameEvent[];
	path: number[];
	warpFrom: number | null;
	warpTo: number | null;
}

/**
 * Move a (free) player forward `total` steps from `from`, applying the Earth
 * grant, a single wormhole warp (never chained), and Black Hole trapping.
 * Mutates only the cloned player in `next`.
 */
function applyMovement(
	player: Player,
	from: number,
	total: number,
	events: GameEvent[],
): MoveOutcome {
	const path: number[] = [];
	let position = from;
	let granted = false;
	for (let step = 0; step < total; step++) {
		position = (position + 1) % BOARD_SIZE;
		path.push(position);
		if (position === EARTH_INDEX && !granted) {
			// Passing or landing on Earth — exactly one grant per movement.
			granted = true;
			player.credits += EARTH_GRANT;
			events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT, via: "pass" });
		}
	}

	let warpFrom: number | null = null;
	let warpTo: number | null = null;
	if (position === WORMHOLE_ALPHA_INDEX || position === WORMHOLE_BETA_INDEX) {
		warpFrom = position;
		warpTo = (position + WARP_DISTANCE) % BOARD_SIZE;
		path.push(warpTo);
		// Warping from Beta crosses Earth (21 + 14 = 35) — the only warp grant.
		if (warpFrom === WORMHOLE_BETA_INDEX && !granted) {
			player.credits += EARTH_GRANT;
			events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT, via: "warp" });
		}
		events.push({ type: "warp", playerId: player.id, from: warpFrom, to: warpTo });
		position = warpTo;
	}

	if (position === BLACK_HOLE_INDEX) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "trap", playerId: player.id, at: BLACK_HOLE_INDEX });
	} else {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
	}

	player.position = position;
	events.push({ type: "move", playerId: player.id, from, to: position, total });
	return { events, path, warpFrom, warpTo };
}

/**
 * Roll and move the active player. Pure and immutable — the input state is
 * never mutated. Dice are injected for determinism; omit them only when an
 * `rng` is supplied via `opts` (the store passes `Math.random`).
 *
 * Trapped players: doubles free them for free; `payEscape` with ≥50 CR frees
 * them for 50 CR; otherwise the attempt fails (`blackHoleTurns++`, capped at
 * 3) and the 3rd failed attempt auto-pays 50 CR if affordable, else the
 * player stays trapped. A failed attempt never moves the ship.
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	opts?: { payEscape?: boolean; rng?: () => number },
): RollResult {
	const pair: DicePair =
		dice !== undefined
			? validateDice(dice)
			: opts?.rng
				? rollFromRng(opts.rng)
				: (() => {
						throw new Error("rollDiceAndMove requires injected dice or opts.rng");
					})();
	const total = pair[0] + pair[1];
	const isDoubles = pair[0] === pair[1];

	const next = cloneState(state);
	const player = next.players[next.currentPlayerIndex];
	if (!player) throw new Error("GameState has no players");
	next.lastRoll = pair;
	const events: GameEvent[] = [{ type: "roll", playerId: player.id, dice: pair, total }];

	if (!player.inBlackHole) {
		const outcome = applyMovement(player, player.position, total, events);
		return {
			state: next,
			events,
			path: outcome.path,
			warpFrom: outcome.warpFrom,
			warpTo: outcome.warpTo,
			escaped: false,
		};
	}

	// Trapped in the Black Hole.
	const payEscape = opts?.payEscape ?? false;
	if (isDoubles) {
		events.push({ type: "escape", playerId: player.id, method: "doubles", amount: 0 });
		const outcome = applyMovement(player, player.position, total, events);
		return {
			state: next,
			events,
			path: outcome.path,
			warpFrom: outcome.warpFrom,
			warpTo: outcome.warpTo,
			escaped: true,
		};
	}
	if (payEscape && player.credits >= ESCAPE_COST) {
		player.credits -= ESCAPE_COST;
		events.push({ type: "escape", playerId: player.id, method: "pay", amount: ESCAPE_COST });
		const outcome = applyMovement(player, player.position, total, events);
		return {
			state: next,
			events,
			path: outcome.path,
			warpFrom: outcome.warpFrom,
			warpTo: outcome.warpTo,
			escaped: true,
		};
	}
	// Failed attempt — an unaffordable payEscape also counts as a failure.
	player.blackHoleTurns = Math.min(player.blackHoleTurns + 1, MAX_ESCAPE_ATTEMPTS);
	events.push({ type: "escape-fail", playerId: player.id, attempts: player.blackHoleTurns });
	if (player.blackHoleTurns >= MAX_ESCAPE_ATTEMPTS && player.credits >= ESCAPE_COST) {
		player.credits -= ESCAPE_COST;
		events.push({ type: "escape", playerId: player.id, method: "auto-pay", amount: ESCAPE_COST });
		const outcome = applyMovement(player, player.position, total, events);
		return {
			state: next,
			events,
			path: outcome.path,
			warpFrom: outcome.warpFrom,
			warpTo: outcome.warpTo,
			escaped: true,
		};
	}
	return { state: next, events, path: [], warpFrom: null, warpTo: null, escaped: false };
}

/** Advance to the next player (wrapping). Pure; increments turnNumber on wrap. */
export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	if (next.currentPlayerIndex === 0) next.turnNumber += 1;
	return next;
}
