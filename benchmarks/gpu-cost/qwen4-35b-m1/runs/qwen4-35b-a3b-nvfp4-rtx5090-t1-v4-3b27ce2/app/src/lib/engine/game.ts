/**
 * Space Monopoly — pure headless movement engine (Milestone 1).
 *
 * Every transition is pure: functions return new state and never mutate
 * inputs. The RNG is injected (ENGINEERING.md §3) so unit tests and the E2E
 * test seam script dice sequences deterministically; the view layer supplies
 * `Math.random` in production.
 *
 * Documented M1 rule defaults (docs/2-milestone-poc.md §3):
 * - Moving clockwise: `(pos + roll) % 28`; +200 CR when passing OR landing
 *   on Earth (raw travel >= 28 covers both).
 * - Wormholes: landing on 7 warps to 21 (no grant); landing on 21 warps to 7
 *   and credits the +200 Mission Grant (the leg passes Earth). Warp
 *   destinations never re-trigger a portal — no ping-pong, ever.
 * - Black Hole: landing traps the ship. On trapped turns the player may burn
 *   50 CR fuel at any point (then roll normally the same turn) or roll:
 *   doubles escape and fly the roll; a miss stays trapped. On the third
 *   consecutive miss (blackHoleTurns === 3) fuel is auto-burned instead —
 *   the failed attempt consumed the turn, so the ship rests at 14 until the
 *   next turn. Credits may go negative; elimination is a later milestone.
 * - No general doubles extra-turn rule in M1 (spec omits it).
 */
import { BLACKHOLE_AUTO_PAY_TURNS, BOARD_SIZE, FUEL_COST, GO_CREDITS, spaceAt } from "./board";
import type {
	Dice,
	DieValue,
	EscapeRecord,
	GameState,
	HullClass,
	MoveTrace,
	Player,
	Rng,
	RollResult,
	WarpRecord,
} from "./types";

/** Default credit reserve at launch (M1 has no spending beyond fuel). */
export const DEFAULT_STARTING_CREDITS = 500;

/** Fleet order for 2–4 hotseat players. */
export const HULL_CLASSES: readonly HullClass[] = ["vanguard", "cassini", "helios", "aegis"];

export const CALLSIGNS: Record<HullClass, string> = {
	vanguard: "VANGUARD-1",
	cassini: "CASSINI-2",
	helios: "HELIOS-3",
	aegis: "AEGIS-4",
};

export interface CreateGameOptions {
	/** Injected uniform RNG in [0, 1) — required for determinism. */
	rng: Rng;
	startingCredits?: number;
}

function rollDie(rng: Rng): DieValue {
	const face = 1 + Math.floor(rng() * 6);
	return Math.min(6, Math.max(1, face)) as DieValue;
}

function rollDice(rng: Rng): Dice {
	return [rollDie(rng), rollDie(rng)];
}

function withPlayer(state: GameState, index: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, i) => (i === index ? { ...player, ...patch } : player)),
	};
}

interface TravelLeg {
	pos: number;
	path: number[];
	payout: number;
}

/** Move `steps` tiles clockwise from `from`, recording every tile stepped. */
function travel(from: number, steps: number): TravelLeg {
	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}
	const raw = from + steps;
	return {
		pos: raw % BOARD_SIZE,
		path,
		// Passing Earth (raw > 28) or landing on it (raw === 28) pays the grant.
		payout: raw >= BOARD_SIZE ? GO_CREDITS : 0,
	};
}

interface LandingOutcome {
	pos: number;
	warp: WarpRecord | null;
	captured: boolean;
	payout: number;
}

/**
 * Apply landing effects at `pos`. Wormhole warps never re-trigger a portal
 * (their destinations are the paired wormhole and the grant leg is explicit),
 * so 7 → 21 and 21 → 7 can never ping-pong.
 */
function resolveLanding(pos: number): LandingOutcome {
	const space = spaceAt(pos);
	if (space.kind === "wormhole") {
		const payout = space.warpGrantsEarth ? GO_CREDITS : 0;
		return {
			pos: space.warpTo,
			warp: { from: pos, to: space.warpTo, payout },
			captured: false,
			payout,
		};
	}
	if (space.kind === "blackhole") {
		return { pos, warp: null, captured: true, payout: 0 };
	}
	return { pos, warp: null, captured: false, payout: 0 };
}

/** Initialize 2–4 players at Earth (index 0) with starting credits. */
export function createGame(playerCount: number, options: CreateGameOptions): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	const startingCredits = options.startingCredits ?? DEFAULT_STARTING_CREDITS;
	if (!Number.isFinite(startingCredits) || startingCredits < 0) {
		throw new Error("startingCredits must be a non-negative finite number");
	}
	const players: Player[] = [];
	for (let id = 0; id < playerCount; id += 1) {
		const hullClass = HULL_CLASSES[id];
		if (!hullClass) throw new Error(`Missing hull class for player ${id}`);
		players.push({
			id,
			name: CALLSIGNS[hullClass],
			hullClass,
			pos: 0,
			credits: startingCredits,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return {
		players,
		currentPlayerIndex: 0,
		turnCount: 0,
		phase: "roll",
		dice: null,
		rng: options.rng,
	};
}

/**
 * Roll 2d6 for the active player and resolve movement.
 * Valid in phase `roll`; settles to phase `resolved` (End Turn required).
 */
export function rollDiceAndMove(state: GameState): RollResult {
	if (state.phase !== "roll") {
		throw new Error("rollDiceAndMove requires phase 'roll'");
	}
	const index = state.currentPlayerIndex;
	const player = state.players[index];
	if (!player) throw new Error(`No active player at index ${index}`);

	const dice = rollDice(state.rng);
	const isDoubles = dice[0] === dice[1];

	let credits = player.credits;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;
	let escapeRecord: EscapeRecord | null = null;
	let captured = false;
	let earthPayout = 0;
	let warp: WarpRecord | null = null;
	let path: number[] = [];
	let finalPos = player.pos;

	if (inBlackHole && !isDoubles) {
		// Missed escape roll: stay trapped; auto-burn fuel on the third miss.
		blackHoleTurns += 1;
		if (blackHoleTurns >= BLACKHOLE_AUTO_PAY_TURNS) {
			credits -= FUEL_COST;
			inBlackHole = false;
			blackHoleTurns = 0;
			escapeRecord = { kind: "auto-fuel", from: player.pos };
		}
	} else {
		// Free roll, or a doubles escape that frees the ship and flies the roll.
		if (inBlackHole) {
			inBlackHole = false;
			blackHoleTurns = 0;
			escapeRecord = { kind: "doubles", from: player.pos };
		}
		const leg = travel(player.pos, dice[0] + dice[1]);
		path = leg.path;
		earthPayout = leg.payout;
		credits += leg.payout;
		const landing = resolveLanding(leg.pos);
		finalPos = landing.pos;
		warp = landing.warp;
		captured = landing.captured;
		credits += landing.payout;
		if (captured) {
			inBlackHole = true;
			blackHoleTurns = 0;
		}
	}

	const nextState: GameState = {
		...withPlayer(state, index, { pos: finalPos, credits, inBlackHole, blackHoleTurns }),
		phase: "resolved",
		dice,
	};
	const trace: MoveTrace = {
		playerIndex: index,
		startPos: player.pos,
		dice,
		isDoubles,
		path,
		earthPayout,
		warp,
		captured,
		escape: escapeRecord,
		finalPos,
	};
	return { state: nextState, trace };
}

/**
 * Voluntary fuel burn: escapes the active trapped player at any point of a
 * trapped `roll` phase; the player may then roll normally the same turn.
 */
export function payBlackHoleFuel(state: GameState): GameState {
	if (state.phase !== "roll") {
		throw new Error("payBlackHoleFuel requires phase 'roll'");
	}
	const index = state.currentPlayerIndex;
	const player = state.players[index];
	if (!player) throw new Error(`No active player at index ${index}`);
	if (!player.inBlackHole) {
		throw new Error("payBlackHoleFuel: active player is not trapped");
	}
	return withPlayer(state, index, {
		credits: player.credits - FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

/** Advance to the next player. Valid only after a roll has resolved. */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "resolved") {
		throw new Error("endTurn requires phase 'resolved'");
	}
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	return { ...state, currentPlayerIndex: next, phase: "roll", turnCount: state.turnCount + 1 };
}
