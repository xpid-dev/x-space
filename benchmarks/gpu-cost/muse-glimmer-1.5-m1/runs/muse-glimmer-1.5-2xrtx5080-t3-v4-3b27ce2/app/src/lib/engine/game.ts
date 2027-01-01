import { BOARD_SIZE, EARTH_GRANT, ESCAPE_COST, MAX_BLACK_HOLE_TURNS } from "./board";
import type { GameState, HullId, Player } from "./types";

export const FLEET: readonly { hull: HullId; name: string; color: string }[] = [
	{ hull: "vanguard", name: "Vanguard", color: "#4be1ff" },
	{ hull: "cassini", name: "Cassini", color: "#4fe3a5" },
	{ hull: "helios", name: "Helios", color: "#ffb84d" },
	{ hull: "aegis", name: "Aegis", color: "#8f7bff" },
];

function clonePlayers(players: readonly Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

/** Create a game for 2-4 players, all on Earth (0) with starting credits. */
export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	const players: Player[] = FLEET.slice(0, playerCount).map((f, i) => ({
		id: i,
		name: `${f.name}-${i + 1}`,
		credits: 1500,
		position: 0,
		inBlackHole: false,
		blackHoleTurns: 0,
		hull: f.hull,
		color: f.color,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		lastRoll: null,
		lastPath: [],
		lastWarp: null,
		lastEarthGrant: false,
		lastEscape: "none",
	};
}

function rollFace(rng: () => number): number {
	const value = rng();
	if (!Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError(`rng() must return a number in [0, 1) (got ${value})`);
	}
	return Math.floor(value * 6) + 1;
}

function advance(players: Player[], index: number): Player {
	return players[index] as Player;
}

/**
 * Roll 2d6 (via injected rng) and move the current player. Pure: returns a
 * new state, never mutates the input. Only the dice landing (not passing
 * through) can warp or trap; Earth is granted at most once per roll.
 * Trapped players: doubles free them and move; otherwise blackHoleTurns
 * increments, and on the 3rd failed attempt 50 CR is auto-paid (clamped
 * at 0) and they move. Only the current player is affected.
 */
export function rollDiceAndMove(state: GameState, rng: () => number): GameState {
	const d1 = rollFace(rng);
	const d2 = rollFace(rng);
	const total = d1 + d2;
	const players = clonePlayers(state.players);
	const player = advance(players, state.currentPlayerIndex);
	const doubles = d1 === d2;

	let escapeKind: GameState["lastEscape"] = "none";

	if (player.inBlackHole && !doubles && player.blackHoleTurns + 1 < MAX_BLACK_HOLE_TURNS) {
		player.blackHoleTurns += 1;
		return {
			...state,
			players,
			lastRoll: { d1, d2, total },
			lastPath: [],
			lastWarp: null,
			lastEarthGrant: false,
			lastEscape: "none",
		};
	}

	if (player.inBlackHole && !doubles) {
		// 3rd failed attempt: auto-pay (clamped, never negative), then move.
		player.credits = Math.max(0, player.credits - ESCAPE_COST);
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		escapeKind = "auto-pay";
	} else if (player.inBlackHole && doubles) {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		escapeKind = "doubles";
	}

	const path: number[] = [];
	for (let step = 1; step <= total; step += 1) {
		path.push((player.position + step) % BOARD_SIZE);
	}
	let earthGrant = path.includes(0);
	const landing = path[path.length - 1] as number;
	let warp: number | null = null;
	if (landing === 7) warp = 21;
	if (landing === 21) {
		warp = 7;
		earthGrant = true; // warp passes Earth
	}
	if (earthGrant) player.credits += EARTH_GRANT;
	player.position = warp ?? landing;
	if (warp === null && landing === 14) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
	}

	return {
		...state,
		players,
		lastRoll: { d1, d2, total },
		lastPath: path,
		lastWarp: warp,
		lastEarthGrant: earthGrant,
		lastEscape: escapeKind,
	};
}

/** Pay 50 CR to escape the Black Hole without moving. Only the current player. */
export function payEscape(state: GameState): { state: GameState; ok: boolean } {
	const player = state.players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole || player.credits < ESCAPE_COST) {
		return { state, ok: false };
	}
	const players = clonePlayers(state.players);
	const current = advance(players, state.currentPlayerIndex);
	current.credits -= ESCAPE_COST;
	current.inBlackHole = false;
	current.blackHoleTurns = 0;
	return {
		state: { ...state, players, lastPath: [], lastWarp: null, lastEscape: "paid" },
		ok: true,
	};
}

/** Advance to the next player. Trap state is untouched. */
export function endTurn(state: GameState): GameState {
	return {
		...state,
		players: clonePlayers(state.players),
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
	};
}
