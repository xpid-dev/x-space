/**
 * Pure, synchronous, headless movement engine.
 *
 * All transitions return new state (players array and touched players are
 * copied); input state is never mutated. RNG is an injected parameter —
 * the engine never touches Math.random or any browser global.
 *
 * Canonical turn resolution (documented defaults, ENGINEERING §1):
 * - Normal turn: advance `(pos + total) % 28`; +200 CR for passing or
 *   landing on Earth (0). Landing on Wormhole Alpha (7) warps to 21;
 *   landing on Wormhole Beta (21) warps to 7 and collects the Earth grant
 *   (the warp passes Earth). Warp landings never re-trigger warp/capture
 *   effects (no re-warp chains).
 * - Black Hole: landing on 14 traps the ship (`blackHoleTurns = 0`).
 *   On trapped turns the player still rolls: doubles frees them and they
 *   move by that roll under normal rules (re-capture on a later 14
 *   landing applies). Otherwise `blackHoleTurns` increments; on the third
 *   trapped turn fuel is auto-burned (−50 CR, floored at 0), the ship is
 *   freed, and it stays at 14. `escapeBlackHole` is the optional explicit
 *   "burn fuel now" action (same effect, consumes the turn, no roll).
 */
import { EARTH_INDEX, spaceAt, WORMHOLE_WARP } from "./board";
import {
	BOARD_SIZE,
	type DiceResult,
	type DiceRng,
	type GameState,
	type Player,
	type ShipId,
} from "./types";

/** Mission Grant credited for passing or landing on Earth. */
export const EARTH_GRANT = 200;
/** Thruster fuel cost to escape the Event Horizon. */
export const FUEL_COST = 50;
/** Third consecutive trapped turn auto-burns fuel. */
export const BLACK_HOLE_AUTO_ESCAPE_TURNS = 3;
export const DEFAULT_STARTING_CREDITS = 1500;

const HULLS: readonly { shipId: ShipId; callsign: string; livery: string }[] = [
	{ shipId: "vanguard", callsign: "VANGUARD", livery: "#4be1ff" },
	{ shipId: "cassini", callsign: "CASSINI", livery: "#4fe3a5" },
	{ shipId: "helios", callsign: "HELIOS", livery: "#ffb84d" },
	{ shipId: "aegis", callsign: "AEGIS", livery: "#8f7bff" },
];

function rollDie(rng: DiceRng): number {
	return Math.floor(rng() * 6) + 1;
}

export function rollDice(rng: DiceRng): DiceResult {
	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	return { dice: [d1, d2], total: d1 + d2, doubles: d1 === d2 };
}

/** Deterministic mulberry32 RNG — used by unit tests and the `?testSeed=` E2E seam. */
export function createSeededRng(seed: number): DiceRng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface CreateGameOptions {
	/** Documented M1 default: 1500 CR per commander. */
	startingCredits?: number;
}

export function createGame(playerCount: 2 | 3 | 4, options: CreateGameOptions = {}): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3, or 4 — got ${String(playerCount)}`);
	}
	const credits = options.startingCredits ?? DEFAULT_STARTING_CREDITS;
	const players: Player[] = HULLS.slice(0, playerCount).map((hull, index) => ({
		id: index,
		name: `${hull.callsign}-${index + 1}`,
		shipId: hull.shipId,
		livery: hull.livery,
		credits,
		position: EARTH_INDEX,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		lastRoll: null,
		rolledThisTurn: false,
	};
}

function replacePlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/**
 * Canonical turn resolver. Handles normal turns and trapped (Black Hole)
 * turns. Throws if the active player already resolved their action.
 */
export function rollDiceAndMove(state: GameState, rng: DiceRng): GameState {
	const active = state.players[state.currentPlayerIndex];
	if (!active) {
		throw new Error("GameState has no active player");
	}
	if (state.rolledThisTurn) {
		throw new Error(`${active.name} already resolved a turn action`);
	}
	const result = rollDice(rng);
	const base = { ...state, lastRoll: result, rolledThisTurn: true };

	if (active.inBlackHole) {
		return resolveTrappedTurn(base, active, result);
	}
	return resolveMove(base, active, result.total);
}

function resolveTrappedTurn(state: GameState, active: Player, result: DiceResult): GameState {
	if (result.doubles) {
		// Freed by doubles — the ship flies under normal rules this turn.
		const freedPlayer: Player = { ...active, inBlackHole: false, blackHoleTurns: 0 };
		const freed = replacePlayer(state, freedPlayer);
		return resolveMove(freed, freedPlayer, result.total);
	}

	const turns = active.blackHoleTurns + 1;
	if (turns >= BLACK_HOLE_AUTO_ESCAPE_TURNS) {
		// Auto-burn fuel on the third trapped turn; ship stays at the Black Hole.
		const burned = replacePlayer(state, {
			...active,
			credits: Math.max(0, active.credits - FUEL_COST),
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		return burned;
	}
	return replacePlayer(state, { ...active, blackHoleTurns: turns });
}

/**
 * Applies movement for `total` steps from the player's current position,
 * including Earth payout, wormhole warps, and Black Hole capture.
 */
function resolveMove(state: GameState, player: Player, total: number): GameState {
	const from = player.position;
	const target = (from + total) % BOARD_SIZE;
	const passedEarth = from + total >= BOARD_SIZE;

	let credits = player.credits + (passedEarth ? EARTH_GRANT : 0);
	let position = target;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;

	const landed = spaceAt(target);
	if (landed.kind === "corner") {
		if (landed.cornerId === "wormhole-alpha" || landed.cornerId === "wormhole-beta") {
			// Warp forward half the board. The 21 → 7 warp passes Earth;
			// warp landings never re-trigger warp or capture effects.
			position = WORMHOLE_WARP[landed.cornerId];
			if (landed.cornerId === "wormhole-beta") {
				credits += EARTH_GRANT;
			}
		} else if (landed.cornerId === "blackhole") {
			inBlackHole = true;
			blackHoleTurns = 0;
		}
	}

	return replacePlayer(state, {
		...player,
		credits,
		position,
		inBlackHole,
		blackHoleTurns,
	});
}

/**
 * Optional explicit escape: burn fuel now instead of rolling for doubles.
 * Valid only while trapped and before rolling; frees the ship in place and
 * consumes the turn. Fuel payment floors at 0 CR (bankruptcy is Milestone 2).
 */
export function escapeBlackHole(state: GameState): GameState {
	const active = state.players[state.currentPlayerIndex];
	if (!active) {
		throw new Error("GameState has no active player");
	}
	if (!active.inBlackHole) {
		throw new Error(`${active.name} is not trapped in the Black Hole`);
	}
	if (state.rolledThisTurn) {
		throw new Error(`${active.name} already resolved a turn action`);
	}
	return {
		...replacePlayer(state, {
			...active,
			credits: Math.max(0, active.credits - FUEL_COST),
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		rolledThisTurn: true,
	};
}

/** Advances play to the next commander; wraps the round counter at player 0. */
export function endTurn(state: GameState): GameState {
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextIndex,
		round: nextIndex === 0 ? state.round + 1 : state.round,
		lastRoll: null,
		rolledThisTurn: false,
	};
}
