import type { GameState, HullId, Player } from "./types";

export const BOARD_SIZE = 28;
export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL = 50;
export const WORMHOLE_JUMP = 14;

const DEFAULT_FLEET: { name: string; color: string; hull: HullId }[] = [
	{ name: "Vanguard-1", color: "#4be1ff", hull: "vanguard" },
	{ name: "Cassini-2", color: "#ffb84d", hull: "cassini" },
	{ name: "Helios-3", color: "#4fe3a5", hull: "helios" },
	{ name: "Aegis-4", color: "#ff5c77", hull: "aegis" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (playerCount % 1 !== 0 || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${String(playerCount)}`);
	}
	const players: Player[] = DEFAULT_FLEET.slice(0, playerCount).map((f, i) => ({
		id: i,
		name: f.name,
		color: f.color,
		hull: f.hull,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0 };
}

export interface RollResult {
	state: GameState;
	dice: readonly [number, number];
	/** Dice-path positions after each step, excluding any wormhole jump. */
	steps: number[];
	from: number;
	/** Final settled position (after any wormhole jump). */
	to: number;
	moved: boolean;
	passedEarth: boolean;
	warped: boolean;
	warpFrom: number | null;
	warpTo: number | null;
	/** Became trapped by this roll (landed on 14). */
	trapped: boolean;
	/** Still trapped after this roll (failed escape, no move). */
	stillTrapped: boolean;
	escapedByDoubles: boolean;
	autoPaid: boolean;
}

function cloneWith(state: GameState, updated: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === updated.id ? updated : { ...p })),
	};
}

function isValidDie(v: unknown): v is number {
	return typeof v === "number" && v % 1 === 0 && v >= 1 && v <= 6;
}

function rollPair(rng: () => number): readonly [number, number] {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

/** Move `player` forward `total` steps from `from`, applying Earth/warp/trap rules. */
function applyMove(
	state: GameState,
	player: Player,
	from: number,
	dice: readonly [number, number],
): {
	state: GameState;
	steps: number[];
	passedEarth: boolean;
	warped: boolean;
	warpFrom: number | null;
	warpTo: number | null;
	trapped: boolean;
} {
	const total = dice[0] + dice[1];
	const steps: number[] = [];
	for (let i = 1; i <= total; i += 1) steps.push((from + i) % BOARD_SIZE);
	const passedEarth = steps.some((s) => s === 0);
	const landing = steps[steps.length - 1];
	if (landing === undefined) throw new RangeError("Dice roll produced no steps");
	let position = landing;
	let warped = false;
	let warpFrom: number | null = null;
	let warpTo: number | null = null;
	let grant = passedEarth ? EARTH_GRANT : 0;
	if (position === 7 || position === 21) {
		warped = true;
		warpFrom = position;
		const dest = (position + WORMHOLE_JUMP) % BOARD_SIZE;
		warpTo = dest;
		if (position === 21) grant += EARTH_GRANT; // 21 -> 7 passes Earth
		position = dest;
	}
	const trapped = position === 14;
	const next: Player = {
		...player,
		position,
		credits: player.credits + grant,
		inBlackHole: trapped,
		blackHoleTurns: 0,
	};
	return {
		state: cloneWith(state, next),
		steps,
		passedEarth: passedEarth || (warped && warpFrom === 21),
		warped,
		warpFrom,
		warpTo,
		trapped,
	};
}

/**
 * Roll 2d6 and move the active player. Dice are injectable for tests.
 * Never advances `currentPlayerIndex` — call `endTurn` explicitly.
 * Trapped players: doubles escapes and moves; otherwise the failed roll counts
 * toward `blackHoleTurns`, and on the 3rd failed roll the player auto-pays
 * 50 CR (if solvent) and moves. An unaffordable auto-pay leaves the player
 * trapped (turns capped at 3, retried next turn).
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): RollResult {
	if (!dice && !rng) {
		throw new RangeError("rollDiceAndMove requires explicit dice or an rng");
	}
	const roll = dice ?? rollPair(rng as () => number);
	if (!isValidDie(roll[0]) || !isValidDie(roll[1])) {
		throw new RangeError(`dice must be integers 1-6, got ${String(roll[0])},${String(roll[1])}`);
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("GameState has no current player");
	const from = player.position;
	const doubles = roll[0] === roll[1];

	if (player.inBlackHole) {
		if (doubles) {
			const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
			const r = applyMove(cloneWith(state, freed), freed, from, roll);
			const settled = r.state.players[state.currentPlayerIndex];
			return {
				state: r.state,
				dice: roll,
				steps: r.steps,
				from,
				to: settled?.position ?? from,
				moved: true,
				passedEarth: r.passedEarth,
				warped: r.warped,
				warpFrom: r.warpFrom,
				warpTo: r.warpTo,
				trapped: r.trapped,
				stillTrapped: false,
				escapedByDoubles: true,
				autoPaid: false,
			};
		}
		const failedTurns = Math.min(3, player.blackHoleTurns + 1);
		if (failedTurns < 3 || player.credits < BLACK_HOLE_FUEL) {
			const stuck: Player = { ...player, blackHoleTurns: failedTurns };
			return {
				state: cloneWith(state, stuck),
				dice: roll,
				steps: [],
				from,
				to: from,
				moved: false,
				passedEarth: false,
				warped: false,
				warpFrom: null,
				warpTo: null,
				trapped: false,
				stillTrapped: true,
				escapedByDoubles: false,
				autoPaid: false,
			};
		}
		// 3rd failed roll and solvent: auto-pay fuel, then move.
		const paid: Player = {
			...player,
			credits: player.credits - BLACK_HOLE_FUEL,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		const r = applyMove(cloneWith(state, paid), paid, from, roll);
		const settled = r.state.players[state.currentPlayerIndex];
		return {
			state: r.state,
			dice: roll,
			steps: r.steps,
			from,
			to: settled?.position ?? from,
			moved: true,
			passedEarth: r.passedEarth,
			warped: r.warped,
			warpFrom: r.warpFrom,
			warpTo: r.warpTo,
			trapped: r.trapped,
			stillTrapped: false,
			escapedByDoubles: false,
			autoPaid: true,
		};
	}

	const r = applyMove(state, player, from, roll);
	const settled = r.state.players[state.currentPlayerIndex];
	return {
		state: r.state,
		dice: roll,
		steps: r.steps,
		from,
		to: settled?.position ?? from,
		moved: true,
		passedEarth: r.passedEarth,
		warped: r.warped,
		warpFrom: r.warpFrom,
		warpTo: r.warpTo,
		trapped: r.trapped,
		stillTrapped: false,
		escapedByDoubles: false,
		autoPaid: false,
	};
}

export function endTurn(state: GameState): GameState {
	if (state.players.length === 0) throw new RangeError("No players");
	return {
		...state,
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
	};
}

export interface PayEscapeResult {
	state: GameState;
	paid: boolean;
}

/** Pay 50 CR to leave the Black Hole. Does not move or advance the turn.
 *  Returns `paid: false` with the state unchanged if not trapped or unaffordable. */
export function payBlackHoleEscape(state: GameState): PayEscapeResult {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_FUEL) {
		return { state, paid: false };
	}
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return { state: cloneWith(state, freed), paid: true };
}
