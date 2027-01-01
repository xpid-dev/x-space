import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, EARTH_PAYOUT, STARTING_CREDITS } from "./board";
import type { GameState, HullId, Player, RollEvent } from "./types";

export type PlayerCount = 2 | 3 | 4;

const ROSTER: readonly { name: string; hull: HullId; color: string }[] = [
	{ name: "Vanguard-1", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cassini-2", hull: "cassini", color: "#4fe3a5" },
	{ name: "Helios-3", hull: "helios", color: "#ffb84d" },
	{ name: "Aegis-4", hull: "aegis", color: "#8f7bff" },
];

export function createGame(count: number): GameState {
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError(`Player count must be 2, 3, or 4 (got ${count})`);
	}
	return {
		players: ROSTER.slice(0, count).map(
			(r, id) =>
				({
					id,
					name: r.name,
					hull: r.hull,
					color: r.color,
					position: 0,
					credits: STARTING_CREDITS,
					inBlackHole: false,
					blackHoleTurns: 0,
				}) satisfies Player,
		),
		currentPlayerIndex: 0,
		lastEvent: null,
	};
}

function validateDie(v: number, label: string): number {
	if (v % 1 !== 0 || v < 1 || v > 6)
		throw new RangeError(`${label} must be an integer 1-6 (got ${v})`);
	return v;
}

function resolveDice(opts?: {
	dice?: readonly [number, number];
	rng?: () => number;
}): readonly [number, number] {
	// Precedence: explicit dice > rng (exactly two calls). No implicit randomness (engine stays deterministic).
	if (opts?.dice)
		return [validateDie(opts.dice[0], "dice[0]"), validateDie(opts.dice[1], "dice[1]")];
	if (!opts?.rng) throw new RangeError("rollDiceAndMove requires dice or rng");
	const rng = opts.rng;
	const a = rng();
	const b = rng();
	if (!(a >= 0 && a < 1) || !(b >= 0 && b < 1))
		throw new RangeError("rng() must return a value in [0, 1)");
	return [1 + Math.floor(a * 6), 1 + Math.floor(b * 6)];
}

const withPlayer = (state: GameState, player: Player): GameState => ({
	...state,
	players: state.players.map((p) => (p.id === player.id ? player : p)),
});

/** Shared payment path for manual and 3rd-attempt auto-pay. Returns null when unaffordable. */
export function tryPayEscape(player: Player): Player | null {
	if (!player.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return null;
	return {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
}

function movePlayer(
	player: Player,
	dice: readonly [number, number],
): { player: Player; event: RollEvent } {
	const total = dice[0] + dice[1];
	const from = player.position;
	const dicePath: number[] = [];
	for (let s = 1; s <= total; s++) dicePath.push((from + s) % BOARD_SIZE);
	let landing = dicePath[dicePath.length - 1] ?? from;
	const diceWrapped = from + total >= BOARD_SIZE;
	// Single payout decision: dice wrap OR warp out of Beta (21 -> 7 crosses Earth).
	let warp: { from: number; to: number } | null = null;
	if (landing === 7 || landing === 21) {
		warp = { from: landing, to: landing === 7 ? 21 : 7 };
		landing = warp.to;
	}
	const earthPayout = diceWrapped || warp?.from === 21;
	const credits = player.credits + (earthPayout ? EARTH_PAYOUT : 0);
	if (landing === 14) {
		return {
			player: { ...player, position: landing, credits, inBlackHole: true, blackHoleTurns: 0 },
			event: {
				playerId: player.id,
				dice,
				total,
				from,
				to: landing,
				dicePath,
				warp,
				earthPayout,
				trapped: "entered",
				creditsDelta: earthPayout ? EARTH_PAYOUT : 0,
			},
		};
	}
	return {
		player: { ...player, position: landing, credits, inBlackHole: false, blackHoleTurns: 0 },
		event: {
			playerId: player.id,
			dice,
			total,
			from,
			to: landing,
			dicePath,
			warp,
			earthPayout,
			trapped: null,
			creditsDelta: earthPayout ? EARTH_PAYOUT : 0,
		},
	};
}

export function rollDiceAndMove(
	state: GameState,
	opts?: { dice?: readonly [number, number]; rng?: () => number },
): GameState {
	const dice = resolveDice(opts);
	const current = state.players[state.currentPlayerIndex];
	if (!current) throw new RangeError("GameState has no current player");

	if (current.inBlackHole) {
		if (dice[0] === dice[1]) {
			const { player, event } = movePlayer(current, dice);
			return { ...withPlayer(state, player), lastEvent: { ...event, trapped: "escaped-doubles" } };
		}
		const attempts = current.blackHoleTurns + 1;
		if (attempts >= 3) {
			const paid = tryPayEscape(current);
			if (paid) {
				return {
					...withPlayer(state, paid),
					lastEvent: {
						playerId: current.id,
						dice,
						total: dice[0] + dice[1],
						from: current.position,
						to: current.position,
						dicePath: [],
						warp: null,
						earthPayout: false,
						trapped: "escaped-payment",
						creditsDelta: -BLACK_HOLE_ESCAPE_COST,
					},
				};
			}
		}
		// Stay trapped; attempts keep counting so a later attempt retries auto-pay.
		const staying = { ...current, blackHoleTurns: attempts };
		return {
			...withPlayer(state, staying),
			lastEvent: {
				playerId: current.id,
				dice,
				total: dice[0] + dice[1],
				from: current.position,
				to: current.position,
				dicePath: [],
				warp: null,
				earthPayout: false,
				trapped: "stayed",
				creditsDelta: 0,
			},
		};
	}

	const { player, event } = movePlayer(current, dice);
	return { ...withPlayer(state, player), lastEvent: event };
}

export function payBlackHoleEscape(state: GameState): GameState {
	const current = state.players[state.currentPlayerIndex];
	if (!current) return state;
	const paid = tryPayEscape(current);
	if (!paid) return state; // no-op when untrapped or unaffordable
	return {
		...withPlayer(state, paid),
		lastEvent: {
			playerId: current.id,
			dice: [0, 0] as const,
			total: 0,
			from: current.position,
			to: current.position,
			dicePath: [],
			warp: null,
			earthPayout: false,
			trapped: "escaped-payment",
			creditsDelta: -BLACK_HOLE_ESCAPE_COST,
		},
	};
}

export function endTurn(state: GameState): GameState {
	if (state.players.length === 0) return state;
	// Preserves lastEvent (view choreography reads it) and trapped status.
	return { ...state, currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length };
}
