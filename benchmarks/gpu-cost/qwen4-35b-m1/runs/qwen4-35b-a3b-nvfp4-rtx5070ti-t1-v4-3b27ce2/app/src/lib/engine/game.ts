/**
 * Pure, synchronous movement engine. No Svelte/DOM imports.
 *
 * Contract:
 * - Every transition returns a NEW state (input is never mutated).
 * - Illegal actions throw `EngineError`; callers guard with phase checks.
 * - Dice come from an injectable RNG (`() => number` in [0,1)); never patch Math.random.
 * - The view layer animates toward the settled state returned here.
 */
import {
	advance,
	BLACK_HOLE,
	BOARD_LENGTH,
	EARTH,
	WARP_STEPS,
	WORMHOLE_ALPHA,
	WORMHOLE_BETA,
} from "./board";
import type {
	EngineErrorCode,
	GameState,
	HullId,
	Phase,
	Player,
	TurnEvents,
	TurnOutcome,
} from "./types";

/** Documented default starting reserve (milestone leaves it open — ENGINEERING §1). */
export const STARTING_CREDITS = 1500;
/** Earth (GO) Mission Grant for passing or landing on Space 0. */
export const EARTH_GRANT = 200;
/** Thruster fuel cost for a voluntary Black Hole escape. */
export const FUEL_COST = 50;
/** Trapped-turn limit: on the 3rd trapped turn the bank auto-burns fuel. */
export const TRAPPED_TURN_LIMIT = 3;

export type DiceRng = () => number;

export class EngineError extends Error {
	readonly code: EngineErrorCode;
	constructor(code: EngineErrorCode, message: string) {
		super(message);
		this.name = "EngineError";
		this.code = code;
	}
}

export const FLEET: readonly {
	readonly hull: HullId;
	readonly callsign: string;
	readonly livery: string;
}[] = [
	{ hull: "vanguard", callsign: "VANGUARD-1", livery: "#4be1ff" },
	{ hull: "cassini", callsign: "CASSINI-2", livery: "#4fe3a5" },
	{ hull: "helios", callsign: "HELIOS-3", livery: "#ffb84d" },
	{ hull: "aegis", callsign: "AEGIS-4", livery: "#8f7bff" },
];

/** Roll one d6 from an injectable RNG. */
export function rollDie(rng: DiceRng): number {
	return Math.floor(rng() * 6) + 1;
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new EngineError("INVALID_PHASE", "Active player index is out of range");
	}
	return player;
}

/** Initialize a 2–4 player match: everyone at Earth (Space 0) with starting credits. */
export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new EngineError("INVALID_PLAYER_COUNT", `Player count must be 2–4, got ${playerCount}`);
	}
	const players: Player[] = FLEET.slice(0, playerCount).map((ship, i) => ({
		id: `p${i + 1}`,
		hull: ship.hull,
		callsign: ship.callsign,
		livery: ship.livery,
		position: EARTH,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		phase: "awaiting-roll",
		players,
		currentPlayerIndex: 0,
		round: 1,
		lastRoll: null,
	};
}

function requireRollPhase(state: GameState): void {
	if (state.phase !== "awaiting-roll" && state.phase !== "trapped-roll") {
		throw new EngineError(
			"INVALID_PHASE",
			`Cannot roll in phase "${state.phase}" (expected awaiting-roll or trapped-roll)`,
		);
	}
}

/**
 * Roll 2d6, advance the active player clockwise, and resolve landing effects:
 * Earth payout, wormhole warp (never chained), Black Hole capture/escape.
 * Returns the settled state plus observable events for the choreography queue.
 * `rng` is required: the engine owns no entropy source (deterministic by lint
 * contract); callers inject `Math.random` or a seeded test RNG.
 */
export function rollDiceAndMove(state: GameState, rng: DiceRng): TurnOutcome {
	requireRollPhase(state);
	const player = activePlayer(state);
	const wasTrapped = player.inBlackHole;

	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const total = d1 + d2;
	const doubles = d1 === d2;

	// Mutable accumulators; the public objects are assembled once at the end.
	const players: Player[] = state.players.map((p) => ({ ...p }));
	const draft = players[state.currentPlayerIndex];
	if (!draft) {
		throw new EngineError("INVALID_PHASE", "Active player index is out of range");
	}
	const path: number[] = [];
	let earthPayout = false;
	let warp: { from: number; to: number } | null = null;
	let captured = false;
	let escaped = false;
	let autoFuelPaid = 0;

	if (wasTrapped && !doubles) {
		// Trapped non-doubles: hold position, spend a trapped turn.
		draft.blackHoleTurns += 1;
		if (draft.blackHoleTurns >= TRAPPED_TURN_LIMIT) {
			autoFuelPaid = Math.min(FUEL_COST, draft.credits);
			draft.credits -= autoFuelPaid;
			draft.inBlackHole = false;
			draft.blackHoleTurns = 0;
			escaped = true;
		}
	} else {
		if (wasTrapped) {
			// Doubles while trapped: break the event horizon and fly.
			draft.inBlackHole = false;
			draft.blackHoleTurns = 0;
			escaped = true;
		}
		const start = draft.position;
		const landed = advance(start, total);
		// Passing or landing exactly on Earth pays the Mission Grant.
		earthPayout = start + total >= BOARD_LENGTH;
		for (let step = 1; step <= total; step += 1) {
			path.push(advance(start, step));
		}
		draft.position = landed;

		// Wormhole warp — resolved once, never chained (7→21 pays nothing;
		// 21→7 crosses Earth and pays the grant).
		if (landed === WORMHOLE_ALPHA) {
			warp = { from: WORMHOLE_ALPHA, to: WORMHOLE_BETA };
			draft.position = advance(WORMHOLE_ALPHA, WARP_STEPS);
		} else if (landed === WORMHOLE_BETA) {
			warp = { from: WORMHOLE_BETA, to: WORMHOLE_ALPHA };
			draft.position = advance(WORMHOLE_BETA, WARP_STEPS);
			// 21 → 35 mod 28 = 7 crosses Earth: collect the grant.
			earthPayout = true;
		}

		if (earthPayout) {
			draft.credits += EARTH_GRANT;
		}
		if (draft.position === BLACK_HOLE && !draft.inBlackHole) {
			draft.inBlackHole = true;
			draft.blackHoleTurns = 0;
			captured = true;
		}
	}

	const events: TurnEvents = {
		playerIndex: state.currentPlayerIndex,
		dice: [d1, d2],
		total,
		doubles,
		path,
		earthPayout,
		warp,
		captured,
		escaped,
		autoFuelPaid,
		creditsAfter: draft.credits,
		trappedTurnsAfter: draft.blackHoleTurns,
	};
	const nextState: GameState = {
		phase: "awaiting-end",
		players,
		currentPlayerIndex: state.currentPlayerIndex,
		round: state.round,
		lastRoll: [d1, d2],
	};
	return { state: nextState, events };
}

/**
 * Voluntary Black Hole escape: burn fuel credits (floored at 0 — M1 has no
 * bankruptcy). Only legal in the trapped-roll phase.
 */
export function payFuelEscape(state: GameState): GameState {
	if (state.phase !== "trapped-roll") {
		throw new EngineError(
			"INVALID_PHASE",
			`Cannot burn fuel in phase "${state.phase}" (expected trapped-roll)`,
		);
	}
	const player = activePlayer(state);
	if (!player.inBlackHole) {
		throw new EngineError("NOT_TRAPPED", "Active player is not trapped in the Black Hole");
	}
	const players: Player[] = state.players.map((p) => ({ ...p }));
	const draft = players[state.currentPlayerIndex];
	if (!draft) {
		throw new EngineError("NOT_TRAPPED", "Active player index is out of range");
	}
	const paid = Math.min(FUEL_COST, draft.credits);
	draft.credits -= paid;
	draft.inBlackHole = false;
	draft.blackHoleTurns = 0;
	return { ...state, players, phase: "awaiting-end" };
}

/** Advance to the next player; round increments when play wraps to index 0. */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end") {
		throw new EngineError(
			"INVALID_PHASE",
			`Cannot end turn in phase "${state.phase}" (expected awaiting-end)`,
		);
	}
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	const phase: Phase = state.players[next]?.inBlackHole ? "trapped-roll" : "awaiting-roll";
	return {
		...state,
		currentPlayerIndex: next,
		round: next === 0 ? state.round + 1 : state.round,
		phase,
	};
}
