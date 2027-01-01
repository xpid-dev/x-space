import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	type GameState,
	type HullId,
	type MoveRecord,
	type Player,
	type PlayerCount,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

const ROSTER: { name: string; hull: HullId; color: string }[] = [
	{ name: "Vanguard", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cassini", hull: "cassini", color: "#4fe3a5" },
	{ name: "Helios", hull: "helios", color: "#ffb84d" },
	{ name: "Aegis", hull: "aegis", color: "#8f7bff" },
];

export function createGame(playerCount: PlayerCount): GameState {
	const count: number = playerCount;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError(`Player count must be 2, 3, or 4, got ${count}`);
	}
	const players: Player[] = ROSTER.slice(0, playerCount).map((entry, id) => ({
		id,
		name: entry.name,
		hull: entry.hull,
		color: entry.color,
		position: EARTH_INDEX,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		dice: null,
		lastMove: null,
		hasRolled: false,
	};
}

function validateDice(dice: readonly [number, number]): [number, number] {
	const [first, second] = dice;
	if (first % 1 !== 0 || second % 1 !== 0 || first < 1 || first > 6 || second < 1 || second > 6) {
		throw new RangeError(`Invalid dice roll: [${String(first)}, ${String(second)}]`);
	}
	return [first, second];
}

function rollFromRng(rng: () => number): [number, number] {
	const die = () => Math.floor(rng() * 6) + 1;
	return [die(), die()];
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : { ...p })),
	};
}

function recordMove(state: GameState, player: Player, record: MoveRecord): GameState {
	return {
		...withPlayer(state, player),
		dice: record.dice,
		lastMove: record,
		hasRolled: true,
	};
}

/** Movement from a free position (no Black Hole trap in effect). */
function moveFree(
	state: GameState,
	player: Player,
	dice: [number, number],
	escapedFromTrap = false,
): GameState {
	const from = player.position;
	const roll = dice[0] + dice[1];
	const raw = from + roll;
	const earthGrant = raw >= BOARD_SIZE;
	const landing = raw % BOARD_SIZE;

	const path: number[] = [];
	for (let step = 1; step <= roll; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}

	let to = landing;
	let warp: MoveRecord["warp"] = null;
	let grant = earthGrant;
	if (landing === WORMHOLE_ALPHA_INDEX) {
		warp = "alpha";
		to = WORMHOLE_BETA_INDEX;
		path.push(to);
	} else if (landing === WORMHOLE_BETA_INDEX) {
		warp = "beta";
		to = WORMHOLE_ALPHA_INDEX;
		grant = true; // The warp passes Earth exactly once.
		path.push(to);
	}

	const trapped = to === BLACK_HOLE_INDEX;
	return recordMove(
		state,
		{
			...player,
			position: to,
			credits: player.credits + (grant ? EARTH_GRANT : 0),
			inBlackHole: trapped,
			blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
		},
		{
			playerId: player.id,
			dice,
			path,
			from,
			to,
			earthGrant: grant,
			warp,
			trapped,
			escaped: escapedFromTrap,
			autoPaid: false,
		},
	);
}

/**
 * Rolls two dice and moves the active player. Deterministic when `dice` is
 * injected (tests, E2E `?dice=` seam); otherwise rolls via the injected `rng`
 * (the view passes a `Math.random` wrapper — the engine itself stays pure).
 * No-ops if the active player has already rolled this turn.
 * `currentPlayerIndex` is never changed here — only `endTurn` advances it.
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): GameState {
	const active = state.players[state.currentPlayerIndex];
	if (active === undefined || state.hasRolled) return state;
	const roll =
		dice !== undefined
			? validateDice(dice)
			: rng !== undefined
				? rollFromRng(rng)
				: (() => {
						throw new RangeError("rollDiceAndMove requires injected dice or an rng");
					})();

	if (!active.inBlackHole) return moveFree(state, active, roll);

	const [first, second] = roll;
	if (first === second) {
		// Doubles: free, then move normally from the Black Hole.
		return moveFree(state, { ...active, inBlackHole: false, blackHoleTurns: 0 }, roll, true);
	}

	const turns = active.blackHoleTurns + 1;
	if (turns >= 3 && active.credits >= BLACK_HOLE_ESCAPE_COST) {
		// Third failed roll auto-pays fuel and frees the ship; no movement.
		return recordMove(
			state,
			{
				...active,
				credits: active.credits - BLACK_HOLE_ESCAPE_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
			},
			{
				playerId: active.id,
				dice: roll,
				path: [],
				from: active.position,
				to: active.position,
				earthGrant: false,
				warp: null,
				trapped: false,
				escaped: true,
				autoPaid: true,
			},
		);
	}

	// Failed escape: stay trapped. Turns keep counting even when unaffordable,
	// so a later pay attempt or doubles can still free the ship.
	return recordMove(
		state,
		{ ...active, blackHoleTurns: turns },
		{
			playerId: active.id,
			dice: roll,
			path: [],
			from: active.position,
			to: active.position,
			earthGrant: false,
			warp: null,
			trapped: false,
			escaped: false,
			autoPaid: false,
		},
	);
}

/**
 * Pays 50 CR to escape the Black Hole. Acts on the active player only.
 * Returns the state unchanged when not trapped or when funds are insufficient.
 * A paid escape consumes the turn (hasRolled) and resets blackHoleTurns.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const active = state.players[state.currentPlayerIndex];
	if (active === undefined || !active.inBlackHole || active.credits < BLACK_HOLE_ESCAPE_COST) {
		return state;
	}
	return {
		...withPlayer(state, {
			...active,
			credits: active.credits - BLACK_HOLE_ESCAPE_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		hasRolled: true,
	};
}

export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		dice: null,
		hasRolled: false,
	};
}
