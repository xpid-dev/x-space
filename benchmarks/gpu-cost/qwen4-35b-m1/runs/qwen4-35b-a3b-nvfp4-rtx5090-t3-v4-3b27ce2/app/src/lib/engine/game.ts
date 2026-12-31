import {
	BOARD_SIZE,
	CORNER_EARTH,
	CORNER_WORMHOLE_ALPHA,
	CORNER_WORMHOLE_BETA,
	spaceAt,
} from "./board";
import type { GameState, Hull, Player, TurnEvent } from "./types";

/** Starting credit reserve for every commander (documented M1 default). */
export const START_CREDITS = 1500;
/** Earth (GO) Mission Grant for passing or landing on Space 0. */
export const EARTH_GRANT = 200;
/** Thruster fuel cost burned per trapped (non-doubles) turn / voluntary release. */
export const FUEL_COST = 50;
/** A trapped player auto-pays fuel and is released on their 3rd trapped turn. */
export const BLACK_HOLE_AUTO_PAY_TURNS = 3;

export const HULL_ORDER: readonly Hull[] = ["vanguard", "cassini", "helios", "aegis"];

/** Injected dice roller: two six-sided die. All callers (store, tests) inject. */
export type DiceRoller = () => [number, number];

function isDoubles(dice: [number, number]): boolean {
	return dice[0] === dice[1];
}

function createPlayer(id: number): Player {
	const hull = HULL_ORDER[id];
	if (!hull) throw new Error(`createPlayer: no hull for player ${id}`);
	return {
		id,
		hull,
		pos: CORNER_EARTH,
		credits: START_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
}

/**
 * Initialize a match: 2–4 players parked at Earth (Space 0).
 */
export function createGame(playerCount: 2 | 3 | 4): GameState {
	return {
		players: Array.from({ length: playerCount }, (_, i) => createPlayer(i)),
		currentPlayerIndex: 0,
		turn: 1,
		phase: "await-roll",
		dice: null,
		events: [],
	};
}

function replacePlayer(
	players: readonly Player[],
	index: number,
	patch: Partial<Player>,
): Player[] {
	return players.map((p, i) => (i === index ? { ...p, ...patch } : p));
}

/**
 * Advance the active ship clockwise by `steps`, collecting the Earth grant
 * exactly once if the path passes or lands on Space 0. Returns the tile path.
 */
function advance(
	pos: number,
	steps: number,
): { pos: number; path: number[]; passesEarth: boolean } {
	const path: number[] = [];
	let cursor = pos;
	let passesEarth = false;
	for (let i = 0; i < steps; i += 1) {
		cursor = (cursor + 1) % BOARD_SIZE;
		path.push(cursor);
		if (cursor === CORNER_EARTH) passesEarth = true;
	}
	return { pos: cursor, path, passesEarth };
}

/**
 * Resolve a landing: wormhole warp (never re-warped) or Black Hole capture.
 * Mutates a scratch copy of the active player and appends events.
 */
function resolveLanding(player: Player, events: TurnEvent[]): Player {
	let next = player;
	const space = spaceAt(next.pos);

	if (space.kind === "wormhole") {
		const target =
			next.pos === CORNER_WORMHOLE_ALPHA ? CORNER_WORMHOLE_BETA : CORNER_WORMHOLE_ALPHA;
		// Warping 21 → 7 crosses Space 0; warping 7 → 21 never does.
		const passesEarth = next.pos === CORNER_WORMHOLE_BETA;
		events.push({ type: "warp", playerId: next.id, from: next.pos, to: target, passesEarth });
		if (passesEarth) {
			next = { ...next, credits: next.credits + EARTH_GRANT };
			events.push({ type: "earthPayout", playerId: next.id });
		}
		next = { ...next, pos: target };
		return next;
	}

	if (space.kind === "blackhole") {
		events.push({ type: "trapped", playerId: next.id });
		next = { ...next, inBlackHole: true, blackHoleTurns: 0 };
	}

	return next;
}

/**
 * Roll 2d6 for the active player and move (pure, synchronous).
 *
 * Trapped (Black Hole) turns are escape-only:
 *  - doubles  → freed, and the ship moves normally this turn;
 *  - otherwise → burn 50 CR thruster fuel, stay trapped; on the 3rd trapped
 *    turn the fuel payment is forced and the ship is released (no move).
 *
 * `opts.rng` is required — the engine never calls Math.random itself.
 */
export function rollDiceAndMove(state: GameState, opts: { rng: DiceRoller }): GameState {
	if (state.phase !== "await-roll") {
		throw new Error(`rollDiceAndMove: cannot roll during phase "${state.phase}"`);
	}
	const dice = opts.rng();
	const events: TurnEvent[] = [];
	const index = state.currentPlayerIndex;
	const current = state.players[index];
	if (!current) throw new Error("rollDiceAndMove: missing active player");

	let player = current;

	if (player.inBlackHole) {
		if (isDoubles(dice)) {
			events.push({ type: "freed", playerId: player.id, by: "doubles" });
			player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
			const step = advance(player.pos, dice[0] + dice[1]);
			events.push({
				type: "moved",
				playerId: player.id,
				from: player.pos,
				to: step.pos,
				path: step.path,
			});
			if (step.passesEarth) {
				player = { ...player, credits: player.credits + EARTH_GRANT };
				events.push({ type: "earthPayout", playerId: player.id });
			}
			player = { ...player, pos: step.pos };
			player = resolveLanding(player, events);
		} else {
			events.push({ type: "fuelPaid", playerId: player.id, amount: FUEL_COST });
			player = { ...player, credits: player.credits - FUEL_COST };
			const turns = player.blackHoleTurns + 1;
			if (turns >= BLACK_HOLE_AUTO_PAY_TURNS) {
				events.push({ type: "freed", playerId: player.id, by: "forced" });
				player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
			} else {
				player = { ...player, blackHoleTurns: turns };
			}
		}
	} else {
		const step = advance(player.pos, dice[0] + dice[1]);
		events.push({
			type: "moved",
			playerId: player.id,
			from: player.pos,
			to: step.pos,
			path: step.path,
		});
		if (step.passesEarth) {
			player = { ...player, credits: player.credits + EARTH_GRANT };
			events.push({ type: "earthPayout", playerId: player.id });
		}
		player = { ...player, pos: step.pos };
		player = resolveLanding(player, events);
	}

	return {
		...state,
		players: replacePlayer(state.players, index, player),
		phase: "await-end",
		dice,
		events,
	};
}

/**
 * Voluntary Event Horizon escape: burn 50 CR fuel to be released without
 * moving. The released ship's turn ends immediately (phase → await-end).
 */
export function payFuel(state: GameState): GameState {
	const current = state.players[state.currentPlayerIndex];
	if (!current) throw new Error("payFuel: missing active player");
	if (!current.inBlackHole) throw new Error("payFuel: active player is not trapped");
	if (state.phase !== "await-roll") {
		throw new Error(`payFuel: cannot pay fuel during phase "${state.phase}"`);
	}
	const events: TurnEvent[] = [
		{ type: "fuelPaid", playerId: current.id, amount: FUEL_COST },
		{ type: "freed", playerId: current.id, by: "fuel" },
	];
	return {
		...state,
		players: replacePlayer(state.players, state.currentPlayerIndex, {
			...current,
			credits: current.credits - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		phase: "await-end",
		events,
	};
}

/** Advance to the next commander (pure). Emits no events. */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "await-end") {
		throw new Error(`endTurn: cannot end turn during phase "${state.phase}"`);
	}
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		turn: state.turn + 1,
		phase: "await-roll",
		dice: null,
		events: [],
	};
}
