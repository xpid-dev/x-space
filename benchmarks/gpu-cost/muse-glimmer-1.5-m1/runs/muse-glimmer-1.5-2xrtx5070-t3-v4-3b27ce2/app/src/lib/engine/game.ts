import {
	BLACK_HOLE_ESCAPE_FEE,
	BOARD_SIZE,
	EARTH_PAYOUT,
	type GameState,
	type Player,
	type PlayerCount,
	type RollResult,
	STARTING_CREDITS,
} from "./types";

export const HULLS: ReadonlyArray<{ name: string; color: string }> = [
	{ name: "Vanguard", color: "#4be1ff" },
	{ name: "Cassini", color: "#4fe3a5" },
	{ name: "Helios", color: "#ffb84d" },
	{ name: "Aegis", color: "#8f7bff" },
];

export function createGame(playerCount: PlayerCount): GameState {
	if (!new Set<number>([2, 3, 4]).has(playerCount)) {
		throw new RangeError(`Player count must be 2, 3, or 4; got ${playerCount}`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => {
		const hull = HULLS[id];
		if (!hull) throw new RangeError(`No hull for player ${id}`);
		return {
			id,
			name: `${hull.name}-${id + 1}`,
			hull: hull.name,
			color: hull.color,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
	});
	return { players, currentPlayerIndex: 0, turnCount: 1, hasRolled: false };
}

function rollDie(rng: () => number): number {
	const value = rng();
	if (!Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError(`rng() must return a finite number in [0, 1); got ${value}`);
	}
	return Math.floor(value * 6) + 1;
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/** Resolve dice landing: warp (single, no re-trigger) or Black Hole trap. */
function resolveLanding(
	player: Player,
	landed: number,
	earthPayout: boolean,
): { player: Player; warped: RollResult["warped"]; trapped: boolean } {
	if (landed === 7 || landed === 21) {
		const to = landed === 7 ? 21 : 7;
		const payout = earthPayout || landed === 21; // 21->7 passes Earth; paid once overall
		return {
			player: { ...player, position: to, credits: player.credits + (payout ? EARTH_PAYOUT : 0) },
			warped: { from: landed, to },
			trapped: false,
		};
	}
	if (landed === 14) {
		return {
			player: { ...player, position: 14, inBlackHole: true, blackHoleTurns: 0 },
			warped: null,
			trapped: true,
		};
	}
	return {
		player: {
			...player,
			position: landed,
			credits: player.credits + (earthPayout ? EARTH_PAYOUT : 0),
		},
		warped: null,
		trapped: false,
	};
}

function buildPath(from: number, steps: number): number[] {
	const path: number[] = [];
	for (let i = 1; i <= steps; i++) path.push((from + i) % BOARD_SIZE);
	return path;
}

export function rollDiceAndMove(state: GameState, rng: () => number): RollResult {
	if (state.hasRolled) throw new Error("Player has already rolled; call endTurn first");
	const current = state.players[state.currentPlayerIndex];
	if (!current) throw new Error("No current player");
	const dice: [number, number] = [rollDie(rng), rollDie(rng)];
	const roll = dice[0] + dice[1];
	const from = current.position;

	// Trapped in the Black Hole.
	if (current.inBlackHole) {
		const doubles = dice[0] === dice[1];
		if (doubles) {
			const landed = (from + roll) % BOARD_SIZE;
			const resolved = resolveLanding(
				{ ...current, inBlackHole: false, blackHoleTurns: 0 },
				landed,
				false,
			);
			const next = withPlayer({ ...state, hasRolled: true }, resolved.player);
			return {
				state: next,
				dice,
				path: buildPath(from, roll),
				earthPayout: false,
				warped: resolved.warped,
				trapped: false,
				escaped: "doubles",
				paid: 0,
				from,
				to: resolved.player.position,
			};
		}
		if (current.blackHoleTurns < 2) {
			const player = { ...current, blackHoleTurns: current.blackHoleTurns + 1 };
			const next = withPlayer({ ...state, hasRolled: true }, player);
			return {
				state: next,
				dice,
				path: [],
				earthPayout: false,
				warped: null,
				trapped: false,
				escaped: null,
				paid: 0,
				from,
				to: from,
			};
		}
		// Third non-doubles attempt: auto-pay if affordable, else stay trapped at 2.
		if (current.credits >= BLACK_HOLE_ESCAPE_FEE) {
			const landed = (from + roll) % BOARD_SIZE;
			const resolved = resolveLanding(
				{
					...current,
					inBlackHole: false,
					blackHoleTurns: 0,
					credits: current.credits - BLACK_HOLE_ESCAPE_FEE,
				},
				landed,
				false,
			);
			const next = withPlayer({ ...state, hasRolled: true }, resolved.player);
			return {
				state: next,
				dice,
				path: buildPath(from, roll),
				earthPayout: false,
				warped: resolved.warped,
				trapped: false,
				escaped: "auto-paid",
				paid: BLACK_HOLE_ESCAPE_FEE,
				from,
				to: resolved.player.position,
			};
		}
		const next = { ...state, hasRolled: true };
		return {
			state: next,
			dice,
			path: [],
			earthPayout: false,
			warped: null,
			trapped: false,
			escaped: null,
			paid: 0,
			from,
			to: from,
		};
	}

	const raw = from + roll;
	const landed = raw % BOARD_SIZE;
	const earthPayout = raw >= BOARD_SIZE; // pass or land on Earth (0)
	const resolved = resolveLanding(current, landed, earthPayout);
	const next = withPlayer({ ...state, hasRolled: true }, resolved.player);
	return {
		state: next,
		dice,
		path: buildPath(from, roll),
		earthPayout: resolved.warped ? resolved.warped.to === 7 || earthPayout : earthPayout,
		warped: resolved.warped,
		trapped: resolved.trapped,
		escaped: null,
		paid: 0,
		from,
		to: resolved.player.position,
	};
}

export function payBlackHoleEscape(state: GameState): GameState {
	if (state.hasRolled) throw new Error("Cannot pay Black Hole escape after rolling");
	const current = state.players[state.currentPlayerIndex];
	if (!current) throw new Error("No current player");
	if (!current.inBlackHole) throw new Error("Current player is not in the Black Hole");
	if (current.credits < BLACK_HOLE_ESCAPE_FEE) {
		throw new Error(`Insufficient credits for Black Hole escape (need ${BLACK_HOLE_ESCAPE_FEE})`);
	}
	return withPlayer(state, {
		...current,
		credits: current.credits - BLACK_HOLE_ESCAPE_FEE,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

export function endTurn(state: GameState): GameState {
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextIndex,
		turnCount: nextIndex === 0 ? state.turnCount + 1 : state.turnCount,
		hasRolled: false,
	};
}
