/**
 * Space Monopoly — pure headless movement engine.
 *
 * Deterministic, synchronous, immutable. All randomness is injected via `Rng`
 * (tests inject fixed queues; the view layer defaults to `Math.random`).
 * Zero Svelte/DOM imports. Events describe what happened so the view layer
 * can choreograph beats over already-settled state.
 *
 * Documented M1 rule defaults:
 * - Rolling doubles does NOT grant an extra roll in normal play; doubles are
 *   meaningful only as the Black Hole escape mechanic. Every roll hands off
 *   exactly one turn, keeping the ≤3.2s-per-roll choreography budget sound.
 * - Doubles escape frees AND moves the trapped ship by the rolled total.
 * - Fuel escape (manual or auto on turn 3) frees the ship in place; the player
 *   does not move on the release turn. Manual fuel payment is a free action
 *   taken before rolling, after which the player may roll normally.
 */
import {
	AUTO_PAY_TURN,
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	STARTING_CREDITS,
	spaceAt,
} from "./board";
import type { DiceResult, GameEvent, GameState, Player, Rng } from "./types";

export interface RollOutcome {
	state: GameState;
	events: GameEvent[];
	dice: DiceResult;
}

export interface ActionOutcome {
	state: GameState;
	events: GameEvent[];
}

/** Rolls a single d6 from an injected RNG; guards against rng() === 1. */
export function rollDie(rng: Rng): number {
	const clamped = Math.min(Math.max(rng(), 0), 0.999999999);
	return 1 + Math.floor(clamped * 6);
}

export function rollDicePair(rng: Rng): DiceResult {
	const first = rollDie(rng);
	const second = rollDie(rng);
	return { dice: [first, second], total: first + second, doubles: first === second };
}

/** Initializes 2–4 players on Earth (Space 0) with starting credits. Board phase from the start. */
export function createGame(playerCount: 2 | 3 | 4): GameState {
	return {
		players: Array.from(
			{ length: playerCount },
			(_, id): Player => ({
				id,
				pos: EARTH_INDEX,
				credits: STARTING_CREDITS,
				inBlackHole: false,
				blackHoleTurns: 0,
			}),
		),
		currentPlayerIndex: 0,
		lastRoll: null,
		turn: 1,
	};
}

function replacePlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((existing) => (existing.id === player.id ? player : existing)),
	};
}

/** Forward ring walk from `from`, `steps` tiles; returns the path (excludes `from`). */
function pathFrom(from: number, steps: number): number[] {
	const path: number[] = [];
	let pos = from;
	for (let i = 0; i < steps; i += 1) {
		pos = (pos + 1) % BOARD_SIZE;
		path.push(pos);
	}
	return path;
}

/**
 * Advances a player by `steps`, emitting `moved` plus landing consequences in
 * the engine event-order contract. Returns the settled player and events.
 */
function moveWithLanding(state: GameState, player: Player, steps: number): ActionOutcome {
	const from = player.pos;
	const path = pathFrom(from, steps);
	const landedOn = path[path.length - 1] ?? from;
	const events: GameEvent[] = [{ type: "moved", playerId: player.id, from, to: landedOn, path }];

	let updated: Player = { ...player, pos: landedOn };
	const grant = (via: "land" | "pass" | "warp-pass"): void => {
		events.push({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT, via });
		updated = { ...updated, credits: updated.credits + EARTH_GRANT };
	};

	// Earth Mission Grant: passing or landing on Space 0 pays exactly once per move.
	if (landedOn === EARTH_INDEX) grant("land");
	else if (path.includes(EARTH_INDEX)) grant("pass");

	// Wormhole warp on landing: fixed forward jump, never chained.
	const landingSpace = spaceAt(landedOn);
	if (landingSpace.kind === "wormhole") {
		const warpPath = pathFrom(landedOn, (landingSpace.target - landedOn + BOARD_SIZE) % BOARD_SIZE);
		events.push({ type: "warp", playerId: player.id, from: landedOn, to: landingSpace.target });
		if (warpPath.includes(EARTH_INDEX)) grant("warp-pass");
		updated = { ...updated, pos: landingSpace.target };
	}

	// Black Hole capture on the settled position.
	if (spaceAt(updated.pos).kind === "blackhole" && updated.pos === BLACK_HOLE_INDEX) {
		events.push({ type: "blackhole-capture", playerId: player.id });
		updated = { ...updated, inBlackHole: true, blackHoleTurns: 0 };
	}

	return { state: replacePlayer(state, updated), events };
}

/**
 * Rolls 2d6 for the active player and resolves the full turn movement:
 * trapped-turn escape logic (doubles / auto-fuel) or a normal flight.
 * `rng` is a required injection (engine stays deterministic; the view layer
 * passes `Math.random`).
 */
export function rollDiceAndMove(state: GameState, rng: Rng): RollOutcome {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("rollDiceAndMove: no active player");
	const dice = rollDicePair(rng);
	let events: GameEvent[] = [];
	let next = state;

	if (player.inBlackHole) {
		if (dice.doubles) {
			// Doubles: freed from the Event Horizon, then fly the rolled total.
			events.push({ type: "blackhole-freed", playerId: player.id, method: "doubles" });
			const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
			next = replacePlayer(next, freed);
			const move = moveWithLanding(next, freed, dice.total);
			next = move.state;
			events = [...events, ...move.events];
		} else {
			const turns = player.blackHoleTurns + 1;
			if (turns >= AUTO_PAY_TURN && player.credits >= FUEL_COST) {
				// 3rd trapped turn: auto-pay thruster fuel if affordable.
				events.push({ type: "blackhole-freed", playerId: player.id, method: "auto-fuel" });
				next = replacePlayer(next, {
					...player,
					credits: player.credits - FUEL_COST,
					inBlackHole: false,
					blackHoleTurns: 0,
				});
			} else {
				events.push({ type: "blackhole-held", playerId: player.id, turns });
				next = replacePlayer(next, { ...player, blackHoleTurns: turns });
			}
		}
	} else {
		const move = moveWithLanding(next, player, dice.total);
		next = move.state;
		events = move.events;
	}

	return {
		state: { ...next, lastRoll: dice },
		events,
		dice,
	};
}

/**
 * Manual fuel escape: a free action while trapped. Frees the ship in place
 * (no movement this action); the player may then roll normally.
 */
export function payFuelEscape(state: GameState): ActionOutcome {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("payFuelEscape: no active player");
	if (!player.inBlackHole || player.credits < FUEL_COST) return { state, events: [] };
	return {
		state: replacePlayer(state, {
			...player,
			credits: player.credits - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		events: [{ type: "blackhole-freed", playerId: player.id, method: "fuel" }],
	};
}

/** Advances the active seat to the next player and clears the dice tray. */
export function endTurn(state: GameState): GameState {
	const count = state.players.length;
	if (count === 0) throw new Error("endTurn: no players");
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % count,
		turn: state.turn + 1,
		lastRoll: null,
	};
}

/** Sanity helper used by tests/debug: board ring integrity. */
export function boardRingSize(): number {
	return BOARD.length === BOARD_SIZE ? BOARD_SIZE : -1;
}
