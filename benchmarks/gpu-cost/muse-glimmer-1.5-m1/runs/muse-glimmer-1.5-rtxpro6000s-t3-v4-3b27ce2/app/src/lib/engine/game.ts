import type { GameState, Hull, LastMove, Player } from "./types";
import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	EARTH_GRANT,
	STARTING_CREDITS,
} from "./types";

export const HULL_ORDER: Hull[] = ["vanguard", "cassini", "helios", "aegis"];
export const PLAYER_COLORS = ["#4be1ff", "#ffb84d", "#4fe3a5", "#ff5c77"] as const;
export const PLAYER_NAMES = ["Vanguard Cmdr", "Cassini Cmdr", "Helios Cmdr", "Aegis Cmdr"] as const;

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	const players: Player[] = HULL_ORDER.slice(0, playerCount).map((hull, i) => ({
		id: i,
		name: PLAYER_NAMES[i] ?? `Commander ${i + 1}`,
		hull,
		color: PLAYER_COLORS[i] ?? "#4be1ff",
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, lastRoll: null, lastMove: null };
}

function validateDice(dice: unknown): [number, number] {
	if (
		!Array.isArray(dice) ||
		dice.length !== 2 ||
		dice.some((d) => typeof d !== "number" || d % 1 !== 0 || d < 1 || d > 6)
	) {
		throw new RangeError(`dice must be a pair of integers in 1..6; got ${JSON.stringify(dice)}`);
	}
	return [dice[0] as number, dice[1] as number];
}

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

/** Move a (possibly escaped) player by `roll`; resolves Earth grant, wormholes, Black Hole. */
function resolveMove(
	player: Player,
	roll: number,
	rolled: [number, number],
	escaped: boolean,
): { player: Player; move: LastMove } {
	const from = player.position;
	const path: number[] = [];
	for (let step = 1; step <= roll; step++) path.push((from + step) % BOARD_SIZE);
	const rawLanding = (from + roll) % BOARD_SIZE;
	let position = rawLanding;
	let warpedTo: number | null = null;
	if (rawLanding === 7) {
		position = 21;
		warpedTo = 21;
	} else if (rawLanding === 21) {
		position = 7;
		warpedTo = 7;
	}
	// At most one grant per roll: a normal crossing and a 21->7 warp both count once.
	const passedEarth = from + roll >= BOARD_SIZE || warpedTo === 7;
	const trapped = position === 14;
	const next: Player = {
		...player,
		position,
		credits: player.credits + (passedEarth ? EARTH_GRANT : 0),
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : 0,
	};
	const move: LastMove = {
		playerId: player.id,
		from,
		to: position,
		path,
		rolled,
		passedEarth,
		warpedTo,
		trapped,
		escaped,
	};
	return { player: next, move };
}

export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): GameState {
	let rolled: [number, number];
	if (dice !== undefined) {
		rolled = validateDice(dice);
	} else if (rng !== undefined) {
		rolled = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
	} else {
		throw new Error("rollDiceAndMove requires explicit dice or an injectable rng");
	}
	const roll = rolled[0] + rolled[1];
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (!player) throw new Error("currentPlayerIndex out of range");
	const from = player.position;

	if (player.inBlackHole) {
		const isDoubles = rolled[0] === rolled[1];
		const autoPay = !isDoubles && player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS;
		if (isDoubles || autoPay) {
			const escaping: Player = {
				...player,
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: autoPay ? Math.max(0, player.credits - BLACK_HOLE_ESCAPE_COST) : player.credits,
			};
			const resolved = resolveMove(escaping, roll, rolled, true);
			players[state.currentPlayerIndex] = resolved.player;
			return { ...state, players, lastRoll: rolled, lastMove: resolved.move };
		}
		const stayed: Player = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
		players[state.currentPlayerIndex] = stayed;
		const move: LastMove = {
			playerId: player.id,
			from,
			to: from,
			path: [from],
			rolled,
			passedEarth: false,
			warpedTo: null,
			trapped: true,
			escaped: false,
		};
		return { ...state, players, lastRoll: rolled, lastMove: move };
	}

	const resolved = resolveMove(player, roll, rolled, false);
	players[state.currentPlayerIndex] = resolved.player;
	return { ...state, players, lastRoll: rolled, lastMove: resolved.move };
}

/** Voluntary escape: pay 50 CR and clear the trap without moving. No-op (same reference) otherwise. */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) return state;
	if (!player.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return state;
	const players = clonePlayers(state.players);
	players[state.currentPlayerIndex] = {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return { ...state, players };
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
	};
}
