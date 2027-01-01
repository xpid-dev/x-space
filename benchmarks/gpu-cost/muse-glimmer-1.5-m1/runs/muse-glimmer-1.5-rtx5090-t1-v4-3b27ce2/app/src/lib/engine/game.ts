import { spaceAt } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	EARTH_GRANT,
	FLEET_ROSTER,
	type GameEvent,
	type GameState,
	type Player,
	type RollResult,
	STARTING_CREDITS,
	WORMHOLE_JUMP,
} from "./types";

export function createGame(playerCount: 2 | 3 | 4): GameState {
	switch (playerCount) {
		case 2:
		case 3:
		case 4:
			break;
		default:
			throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	return {
		players: FLEET_ROSTER.slice(0, playerCount).map((seat, id) => ({
			id,
			name: seat.name,
			hull: seat.hull,
			livery: seat.livery,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		rolledThisTurn: false,
		turnCount: 1,
	};
}

function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player");
	return player;
}

function cloneState(state: GameState): GameState {
	return { ...state, players: state.players.map((p) => ({ ...p })) };
}

function dieFrom(rng: () => number): number {
	const v = rng();
	return 1 + Math.floor(Math.min(0.999999, Math.max(0, v)) * 6);
}

/**
 * Step `player` forward `steps` tiles, awarding the Earth grant whenever the
 * 27→0 boundary is crossed (including landing on 0). Appends stepped tiles
 * to `path` and grants to `events`. Returns the landing tile.
 */
function stepForward(player: Player, steps: number, path: number[], events: GameEvent[]): number {
	let pos = player.position;
	for (let i = 0; i < steps; i++) {
		const next = (pos + 1) % BOARD_SIZE;
		if (next === 0) {
			player.credits += EARTH_GRANT;
			events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT });
		}
		pos = next;
		path.push(pos);
	}
	return pos;
}

/** Landing resolution, applied once. Warp destinations never re-trigger. */
function resolveLanding(player: Player, path: number[], events: GameEvent[]): void {
	const kind = spaceAt(player.position).kind;
	if (kind === "wormhole-alpha" || kind === "wormhole-beta") {
		const from = player.position;
		const to = (from + WORMHOLE_JUMP) % BOARD_SIZE;
		// Warping forward 14 crosses Earth exactly once.
		player.credits += EARTH_GRANT;
		events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT });
		events.push({ type: "warp", playerId: player.id, from, to });
		player.position = to;
		path.push(to);
	} else if (kind === "black-hole") {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "trapped", playerId: player.id });
	}
	events.push({ type: "landed", playerId: player.id, space: player.position });
}

/**
 * Roll 2d6 for the current player and move. `rng` returns [0, 1) floats
 * (injectable for determinism). Throws if the player already rolled this turn.
 * Trapped players: doubles escape and move; otherwise blackHoleTurns++
 * and on the 3rd trapped roll auto-pay fuel if affordable (then move),
 * else stay trapped.
 */
export function rollDiceAndMove(state: GameState, rng: () => number): RollResult {
	if (state.rolledThisTurn) {
		throw new Error("Already rolled this turn — call endTurn first");
	}
	const d1 = dieFrom(rng);
	const d2 = dieFrom(rng);
	const dice: [number, number] = [d1, d2];
	const total = d1 + d2;
	const next = cloneState(state);
	const player = currentPlayer(next);
	next.rolledThisTurn = true;
	const path: number[] = [];
	const events: GameEvent[] = [];

	if (player.inBlackHole) {
		const doubles = d1 === d2;
		if (doubles) {
			events.push({ type: "escaped-doubles", playerId: player.id });
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			player.position = stepForward(player, total, path, events);
			resolveLanding(player, path, events);
		} else {
			player.blackHoleTurns += 1;
			if (player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS && player.credits >= BLACK_HOLE_FUEL_COST) {
				player.credits -= BLACK_HOLE_FUEL_COST;
				events.push({ type: "auto-paid", playerId: player.id, amount: BLACK_HOLE_FUEL_COST });
				player.inBlackHole = false;
				player.blackHoleTurns = 0;
				player.position = stepForward(player, total, path, events);
				resolveLanding(player, path, events);
			} else {
				events.push({ type: "stayed-trapped", playerId: player.id, turns: player.blackHoleTurns });
			}
		}
		return { state: next, dice, path, events };
	}

	player.position = stepForward(player, total, path, events);
	resolveLanding(player, path, events);
	return { state: next, dice, path, events };
}

/**
 * Voluntary pre-roll escape from the Black Hole: burn 50 CR fuel, no move.
 * No-op (returns the same state) when not trapped, already rolled this turn,
 * or credits < 50. Never moves the ship and never touches rolledThisTurn.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	const player = currentPlayer(state);
	if (!player.inBlackHole || state.rolledThisTurn || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	const next = cloneState(state);
	const p = currentPlayer(next);
	p.credits -= BLACK_HOLE_FUEL_COST;
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	return next;
}

export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	next.rolledThisTurn = false;
	next.turnCount += 1;
	return next;
}
