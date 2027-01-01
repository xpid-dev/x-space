import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_MAX_FAILURES,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameState,
	type HullId,
	type MoveTrace,
	type Player,
	STARTING_CREDITS,
	WORMHOLE_DISTANCE,
} from "./types";

const ROSTER: ReadonlyArray<{ hull: HullId; color: string }> = [
	{ hull: "vanguard", color: "#4be1ff" },
	{ hull: "cassini", color: "#ffb84d" },
	{ hull: "helios", color: "#4fe3a5" },
	{ hull: "aegis", color: "#ff7a59" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${String(playerCount)})`);
	}
	const players: Player[] = ROSTER.slice(0, playerCount).map((entry, i) => ({
		id: i,
		name: `${entry.hull.toUpperCase()}-${i + 1}`,
		hull: entry.hull,
		color: entry.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}

function replacePlayer(players: readonly Player[], id: number, patch: Partial<Player>): Player[] {
	return players.map((p) => (p.id === id ? { ...p, ...patch } : p));
}

function validateDice(dice: readonly [number, number]): void {
	if (
		!Number.isInteger(dice[0]) ||
		!Number.isInteger(dice[1]) ||
		dice[0] < 1 ||
		dice[0] > 6 ||
		dice[1] < 1 ||
		dice[1] > 6
	) {
		throw new RangeError(`dice values must be integers 1-6 (got ${dice[0]},${dice[1]})`);
	}
}

function rollRandom(rng: () => number): [number, number] {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as const;
}

/** Resolve a normal (untrapped or escaped) move from `from` by `total`. */
function resolveMove(
	from: number,
	total: number,
): {
	path: number[];
	landing: number;
	grantedEarth: boolean;
	warpedFrom: number | null;
	trappedNow: boolean;
} {
	const raw = from + total;
	const path: number[] = [];
	for (let step = from + 1; step <= raw; step++) path.push(step % BOARD_SIZE);
	let landing = raw % BOARD_SIZE;
	let grantedEarth = raw >= BOARD_SIZE;
	let warpedFrom: number | null = null;
	if (landing === 7 || landing === 21) {
		warpedFrom = landing;
		landing = (landing + WORMHOLE_DISTANCE) % BOARD_SIZE;
		path.push(landing);
		if (warpedFrom === 21) grantedEarth = true; // warp passes Earth
	}
	return { path, landing, grantedEarth, warpedFrom, trappedNow: landing === 14 };
}

export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): GameState {
	if (state.hasRolled) throw new Error("Current player has already rolled; end the turn first.");
	if (!dice && !rng) throw new Error("Provide explicit dice or an rng function.");
	const rolled: [number, number] = dice ? [...dice] : rng ? rollRandom(rng) : [1, 1];
	validateDice(rolled);
	const [d1, d2] = rolled;
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player.");
	const doubles = d1 === d2;
	const base = { hasRolled: true, lastRoll: rolled as readonly [number, number] };

	if (player.inBlackHole && !doubles) {
		const failures = player.blackHoleTurns + 1;
		if (failures >= BLACK_HOLE_MAX_FAILURES) {
			// 3rd failure: auto-pay fuel, released even if credits < cost (floor 0), no move.
			const players = replacePlayer(state.players, player.id, {
				credits: Math.max(0, player.credits - BLACK_HOLE_FUEL_COST),
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			const trace: MoveTrace = {
				playerIndex: state.currentPlayerIndex,
				dice: rolled,
				from: player.position,
				path: [player.position],
				landing: player.position,
				grantedEarth: false,
				warpedFrom: null,
				trapped: true,
				escaped: false,
				autoPaid: true,
			};
			return { ...state, ...base, players, lastMove: trace };
		}
		const players = replacePlayer(state.players, player.id, { blackHoleTurns: failures });
		const trace: MoveTrace = {
			playerIndex: state.currentPlayerIndex,
			dice: rolled,
			from: player.position,
			path: [player.position],
			landing: player.position,
			grantedEarth: false,
			warpedFrom: null,
			trapped: true,
			escaped: false,
			autoPaid: false,
		};
		return { ...state, ...base, players, lastMove: trace };
	}

	// Untrapped, or trapped and escaped on doubles.
	const total = d1 + d2;
	const { path, landing, grantedEarth, warpedFrom, trappedNow } = resolveMove(
		player.position,
		total,
	);
	const players = replacePlayer(state.players, player.id, {
		position: landing,
		credits: player.credits + (grantedEarth ? EARTH_GRANT : 0),
		inBlackHole: trappedNow,
		blackHoleTurns: trappedNow ? 0 : player.inBlackHole ? 0 : player.blackHoleTurns,
	});
	const trace: MoveTrace = {
		playerIndex: state.currentPlayerIndex,
		dice: rolled,
		from: player.position,
		path,
		landing,
		grantedEarth,
		warpedFrom,
		trapped: player.inBlackHole,
		escaped: player.inBlackHole,
		autoPaid: false,
	};
	return { ...state, ...base, players, lastMove: trace };
}

export function endTurn(state: GameState): GameState {
	if (!state.hasRolled) throw new Error("Cannot end turn before rolling.");
	const next = state.currentPlayerIndex + 1;
	return {
		...state,
		currentPlayerIndex: next % state.players.length,
		round: next >= state.players.length ? state.round + 1 : state.round,
		hasRolled: false,
	};
}

/**
 * Manual fuel escape: trapped + not yet rolled + credits >= cost.
 * Deducts 50 CR, clears the trap, and consumes the turn (no move).
 * Insufficient credits or not trapped returns the state unchanged.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || state.hasRolled || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	return {
		...state,
		players: replacePlayer(state.players, player.id, {
			credits: player.credits - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		hasRolled: true,
		lastMove: {
			playerIndex: state.currentPlayerIndex,
			dice: state.lastRoll ?? [0, 0],
			from: player.position,
			path: [player.position],
			landing: player.position,
			grantedEarth: false,
			warpedFrom: null,
			trapped: true,
			escaped: true,
			autoPaid: false,
		},
	};
}
