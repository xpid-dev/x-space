/**
 * Space Monopoly — pure headless movement engine (Milestone 1).
 *
 * All transitions are synchronous, immutable (each call returns a fresh
 * state), and deterministic when an RNG is injected. No Svelte/DOM imports.
 *
 * Documented Milestone 1 defaults (open details resolved per ENGINEERING §1):
 * - Starting credits: 1500 CR per commander; Earth grant +200 CR.
 * - Fuel escape costs 50 CR; a trapped player who pays does NOT move that turn.
 * - A trapped non-doubles roll does not move the ship; the turn waits for a
 *   fuel burn or a "hold position" end-turn.
 * - On the third trapped turn the emergency protocol auto-burns fuel
 *   (min of the 50 CR cost and available credits — a documented bailout so an
 *   invalid stuck state is never representable) and the ship moves that turn.
 * - Wormhole warps only trigger on a dice landing on 7/21; arriving at a
 *   wormhole via a warp never re-triggers it.
 */

import {
	BLACK_HOLE_AUTO_PAY_TURNS,
	BLACK_HOLE_INDEX,
	DEFAULT_FLEET,
	EARTH_GRANT_CR,
	FUEL_COST_CR,
	SPACE_COUNT,
	STARTING_CREDITS_CR,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_WARP_SPACES,
} from "./board";
import type {
	DiceRoll,
	DieValue,
	DistributiveOmit,
	GameEvent,
	GameState,
	LastMove,
	Player,
	PlayerCount,
	Rng,
} from "./types";

const VALID_PLAYER_COUNTS: readonly number[] = [2, 3, 4];

function assertPlayerCount(playerCount: PlayerCount): void {
	if (!VALID_PLAYER_COUNTS.includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3 or 4 (got ${String(playerCount)})`);
	}
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error(`no player at index ${state.currentPlayerIndex}`);
	}
	return player;
}

function pushEvent(state: GameState, event: DistributiveOmit<GameEvent, "round">): void {
	state.log.push({ ...event, round: state.round });
}

function rollDie(rng: Rng): DieValue {
	const sample = rng();
	if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
		throw new RangeError("rng must return a value in [0, 1)");
	}
	return (1 + Math.floor(sample * 6)) as DieValue;
}

/** Rolls two dice with the injected RNG. Exported for tests and the view layer. */
export function rollDice(rng: Rng): DiceRoll {
	const first = rollDie(rng);
	const second = rollDie(rng);
	return {
		faces: [first, second],
		total: first + second,
		doubles: first === second,
	};
}

/**
 * Creates a match: `playerCount` commanders at Space 0 (Earth) with starting
 * credits, phase `awaiting-roll`, round 1.
 */
export function createGame(playerCount: PlayerCount): GameState {
	assertPlayerCount(playerCount);
	const players: Player[] = DEFAULT_FLEET.slice(0, playerCount).map((seat, index) => ({
		id: index,
		name: seat.name,
		livery: seat.livery,
		position: 0,
		credits: STARTING_CREDITS_CR,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		round: 1,
		lastRoll: null,
		lastMove: null,
		log: [{ type: "match-launched", playerCount, round: 1 }],
	};
}

function creditEarthGrant(state: GameState, player: Player): void {
	player.credits += EARTH_GRANT_CR;
	pushEvent(state, { type: "earth-grant", playerId: player.id, amount: EARTH_GRANT_CR });
}

/**
 * Applies a wormhole warp from `from` to `to`. Crossing Earth during the warp
 * (21 → 7 covers 14 spaces and passes Space 0) credits the grant exactly once;
 * 7 → 21 never does. Returns whether the warp credited the grant.
 */
function applyWarp(state: GameState, player: Player, from: number, to: number): boolean {
	const granted = from + WORMHOLE_WARP_SPACES >= SPACE_COUNT;
	if (granted) {
		creditEarthGrant(state, player);
	}
	player.position = to;
	pushEvent(state, { type: "wormhole-warp", playerId: player.id, from, to });
	return granted;
}

function resolveLanding(state: GameState, player: Player, roll: DiceRoll): LastMove {
	const from = player.position;
	const steps = roll.total;
	const landedOn = (from + steps) % SPACE_COUNT;

	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((from + step) % SPACE_COUNT);
	}

	// One structural condition covers passing, landing exactly on 0, and both
	// warp directions: the grant fires iff the travel crossed the 28-space mark.
	const crossedEarth = from + steps >= SPACE_COUNT;
	player.position = landedOn;
	pushEvent(state, { type: "ship-moved", playerId: player.id, from, to: landedOn });
	if (crossedEarth) {
		creditEarthGrant(state, player);
	}

	let warped: LastMove["warped"] = null;
	let warpGranted = false;
	let captured = false;
	if (landedOn === WORMHOLE_ALPHA_INDEX) {
		warpGranted = applyWarp(state, player, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX);
		warped = { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX };
	} else if (landedOn === WORMHOLE_BETA_INDEX) {
		warpGranted = applyWarp(state, player, WORMHOLE_BETA_INDEX, WORMHOLE_ALPHA_INDEX);
		warped = { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX };
	} else if (landedOn === BLACK_HOLE_INDEX) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		captured = true;
		pushEvent(state, { type: "black-hole-captured", playerId: player.id });
	}

	return {
		playerId: player.id,
		roll,
		from,
		path,
		landedOn,
		warped,
		captured,
		// True when this turn credited the Earth grant — via the dice move
		// (pass/land on 0) or via a Beta→Alpha warp pass. The view uses this
		// flag to trigger the Earth Flyby beat exactly once.
		earthGrant: crossedEarth || warpGranted,
		destination: player.position,
	};
}

function burnAutoFuel(state: GameState, player: Player): void {
	// Documented bailout default: burn whatever is available (never negative).
	const amount = Math.min(FUEL_COST_CR, player.credits);
	player.credits -= amount;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	pushEvent(state, { type: "fuel-paid", playerId: player.id, amount, auto: true });
	pushEvent(state, { type: "black-hole-released", playerId: player.id, method: "auto-pay" });
}

/**
 * Rolls the dice and resolves the active player's movement.
 *
 * Trapped-player control flow (documented defaults above):
 * - third trapped turn → auto fuel burn, then the roll moves the ship;
 * - doubles → freed and moved the same turn;
 * - otherwise → the ship holds, `blackHoleTurns` increments, phase becomes
 *   `awaiting-fuel` and no movement happens.
 */
export function rollDiceAndMove(state: GameState, rng: Rng): GameState {
	if (state.phase !== "awaiting-roll") {
		throw new Error(`rollDiceAndMove: illegal phase "${state.phase}"`);
	}
	const next = structuredClone(state);
	const player = activePlayer(next);
	const roll = rollDice(rng);
	next.lastRoll = roll;
	pushEvent(next, { type: "dice-rolled", playerId: player.id, roll });

	if (player.inBlackHole) {
		if (player.blackHoleTurns >= BLACK_HOLE_AUTO_PAY_TURNS) {
			burnAutoFuel(next, player);
		} else if (!roll.doubles) {
			player.blackHoleTurns += 1;
			next.phase = "awaiting-fuel";
			return next;
		} else {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			pushEvent(next, { type: "black-hole-released", playerId: player.id, method: "doubles" });
		}
	}

	next.lastMove = resolveLanding(next, player, roll);
	next.phase = "awaiting-end";
	return next;
}

/**
 * Burns 50 CR thruster fuel to escape the Black Hole. The ship is released in
 * place (no movement this turn). Throws when credits are insufficient.
 */
export function payFuelEscape(state: GameState): GameState {
	if (state.phase !== "awaiting-fuel") {
		throw new Error(`payFuelEscape: illegal phase "${state.phase}"`);
	}
	const next = structuredClone(state);
	const player = activePlayer(next);
	if (!player.inBlackHole) {
		throw new Error("payFuelEscape: active player is not trapped");
	}
	if (player.credits < FUEL_COST_CR) {
		throw new Error(`payFuelEscape: insufficient credits (${player.credits} < ${FUEL_COST_CR})`);
	}
	player.credits -= FUEL_COST_CR;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	pushEvent(next, { type: "fuel-paid", playerId: player.id, amount: FUEL_COST_CR, auto: false });
	pushEvent(next, { type: "black-hole-released", playerId: player.id, method: "fuel" });
	next.phase = "awaiting-end";
	return next;
}

/**
 * Ends the current turn and advances to the next commander. Accepts both
 * `awaiting-end` (move resolved) and `awaiting-fuel` (trapped player holding
 * position without paying).
 */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end" && state.phase !== "awaiting-fuel") {
		throw new Error(`endTurn: illegal phase "${state.phase}"`);
	}
	const next = structuredClone(state);
	const player = activePlayer(next);
	pushEvent(next, { type: "turn-ended", playerId: player.id });
	const nextIndex = (next.currentPlayerIndex + 1) % next.players.length;
	if (nextIndex === 0) {
		next.round += 1;
	}
	next.currentPlayerIndex = nextIndex;
	next.phase = "awaiting-roll";
	next.lastMove = null;
	return next;
}
