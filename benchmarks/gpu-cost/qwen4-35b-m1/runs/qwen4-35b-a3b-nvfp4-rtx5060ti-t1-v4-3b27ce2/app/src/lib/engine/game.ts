/**
 * Space Monopoly — pure, synchronous movement engine.
 *
 * Rules contract (Milestone 1):
 * - Roll 2d6, advance clockwise `(pos + roll) % 28`; +200 CR passing/landing Earth.
 * - Landing on Wormhole Alpha (7) warps to 21; Wormhole Beta (21) warps to 7
 *   crossing Earth (+200 CR). A warp destination is FINAL — warps never chain.
 * - Landing on the Black Hole (14) traps the ship. Trapped turns: doubles free
 *   the player and move them (normal landing rules apply); otherwise the player
 *   burns FUEL_COST CR thruster fuel and stays on 14 (single-action hotseat
 *   default — an explicit pay/wait choice arrives with later milestones). If
 *   fuel is unaffordable, the trap holds until TRAPPED_TURNS_LIMIT, then fuel
 *   is auto-paid clamped to 0 CR.
 * - No extra turns on doubles in M1; `endTurn` always advances the seat.
 *
 * Determinism: dice come from an injected `Rng` (engine code must never touch
 * `Math.random` — enforced by eslint). All transitions return fresh state.
 */

import { BOARD, BOARD_SIZE, EARTH_GRANT, EARTH_INDEX } from "./board";
import type {
	BlackHoleOutcome,
	GameState,
	Player,
	PlayerCount,
	RingIndex,
	Rng,
	ShipHull,
	Space,
	TurnOutcome,
	TurnResult,
} from "./types";

/** Documented defaults for details the spec leaves open. */
export const STARTING_CREDITS = 1500;
export const FUEL_COST = 50;
/** Auto-pay fuel once this many trapped turns have elapsed. */
export const TRAPPED_TURNS_LIMIT = 3;

const HULL_ORDER: readonly ShipHull[] = ["vanguard", "cassini", "helios", "aegis"];

function hullFor(id: number): ShipHull {
	const hull = HULL_ORDER[id % HULL_ORDER.length];
	if (!hull) throw new Error(`Fleet hull table out of range: ${id}`);
	return hull;
}

/** Canonical callsign for a hull on a seat (shared by engine + setup UI). */
export function callsignFor(hull: ShipHull, seat: number): string {
	return `${hull.toUpperCase()}-${seat + 1}`;
}

function spaceAt(index: RingIndex): Space {
	const space = BOARD[index];
	if (!space) throw new Error(`Board index out of range: ${index}`);
	return space;
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error(`Invalid current player index: ${state.currentPlayerIndex}`);
	return player;
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((player) => ({ ...player })),
		currentPlayerIndex: state.currentPlayerIndex,
		turnPhase: state.turnPhase,
		lastResult: state.lastResult,
	};
}

/** 2d6 die from an injected rng; clamped defensively to [1, 6]. */
function rollDie(rng: Rng): number {
	return Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
}

interface MoveResolution {
	steps: RingIndex[];
	landedOn: RingIndex;
	earthGrant: boolean;
	creditsDelta: number;
	warp?: { from: RingIndex; to: RingIndex; grant: boolean };
}

/**
 * Advance a player clockwise by `count` tiles, resolving Earth passes and a
 * single wormhole landing. Warp destinations are final (no chained warps).
 */
function advance(player: Player, count: number): MoveResolution {
	const steps: RingIndex[] = [];
	let earthGrant = false;
	let creditsDelta = 0;

	for (let i = 0; i < count; i++) {
		player.pos = (player.pos + 1) % BOARD_SIZE;
		steps.push(player.pos);
		if (player.pos === EARTH_INDEX) {
			earthGrant = true;
			creditsDelta += EARTH_GRANT;
		}
	}

	let landedOn = player.pos;
	let warp: MoveResolution["warp"];
	const landing = spaceAt(landedOn);
	if (landing.kind === "wormhole") {
		const from = landing.index;
		const to = landing.destination;
		// Only the 21 → 7 hop crosses Earth (space 0); 7 → 21 does not.
		const grant = to < from;
		player.pos = to;
		landedOn = to;
		if (grant) {
			earthGrant = true;
			creditsDelta += EARTH_GRANT;
		}
		warp = { from, to, grant };
	}

	player.credits += creditsDelta;
	return { steps, landedOn, earthGrant, creditsDelta, warp };
}

/** Initialize a 2–4 player match: all ships at Earth with starting credits. */
export function createGame(playerCount: PlayerCount): GameState {
	// Runtime guard: UI/serialization may hand us anything despite the type.
	const count = playerCount as number;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new Error(`Unsupported player count: ${playerCount}`);
	}
	const players: Player[] = [];
	for (let id = 0; id < playerCount; id++) {
		const hull = hullFor(id);
		players.push({
			id,
			hull,
			callsign: callsignFor(hull, id),
			pos: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return { players, currentPlayerIndex: 0, turnPhase: "roll", lastResult: null };
}

/**
 * Roll for the active player and resolve the full turn (movement, Earth
 * grant, wormhole warp, Black Hole capture/escape). Returns the settled
 * state plus the TurnResult driving view-layer choreography.
 */
export function rollDiceAndMove(state: GameState, rng: Rng): TurnOutcome {
	if (state.turnPhase !== "roll") {
		throw new Error(`Cannot roll in turn phase "${state.turnPhase}"`);
	}

	const next = cloneState(state);
	const player = activePlayer(next);
	const dice: [number, number] = [rollDie(rng), rollDie(rng)];
	const total = dice[0] + dice[1];
	const doubles = dice[0] === dice[1];

	let steps: RingIndex[] = [];
	let landedOn = player.pos;
	let earthGrant = false;
	let creditsDelta = 0;
	let warp: TurnResult["wormholeWarp"];
	let blackHole: BlackHoleOutcome | undefined;

	if (player.inBlackHole) {
		if (doubles) {
			// Doubles: break free and fly — normal landing rules apply.
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			const moved = advance(player, total);
			steps = moved.steps;
			landedOn = moved.landedOn;
			earthGrant = moved.earthGrant;
			creditsDelta = moved.creditsDelta;
			warp = moved.warp;
			blackHole = "freed";
		} else if (player.credits >= FUEL_COST) {
			// Burn thruster fuel: escape, holding position on space 14.
			player.credits -= FUEL_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			creditsDelta = -FUEL_COST;
			blackHole = "escaped-fuel";
		} else if (player.blackHoleTurns + 1 >= TRAPPED_TURNS_LIMIT) {
			// Gravity winch: auto-pay fuel, clamped so credits never go negative.
			const paid = Math.min(player.credits, FUEL_COST);
			player.credits -= paid;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			creditsDelta = -paid;
			blackHole = "escaped-auto";
		} else {
			// Stranded: the trap holds for another turn.
			player.blackHoleTurns += 1;
			blackHole = "trapped";
		}
	} else {
		const moved = advance(player, total);
		steps = moved.steps;
		landedOn = moved.landedOn;
		earthGrant = moved.earthGrant;
		creditsDelta = moved.creditsDelta;
		warp = moved.warp;
		if (spaceAt(landedOn).kind === "blackhole") {
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			blackHole = "captured";
		}
	}

	next.turnPhase = "end";
	const result: TurnResult = {
		dice,
		total,
		doubles,
		steps,
		landedOn,
		earthGrant,
		wormholeWarp: warp,
		blackHole,
		creditsDelta,
	};
	next.lastResult = result;
	return { state: next, result };
}

/** Advance the active seat to the next player and re-open the roll phase. */
export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	next.turnPhase = "roll";
	return next;
}
