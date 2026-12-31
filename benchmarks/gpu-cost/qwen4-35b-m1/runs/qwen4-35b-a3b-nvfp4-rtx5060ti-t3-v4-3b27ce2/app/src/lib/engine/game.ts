/**
 * Pure, synchronous, headless movement engine (docs/2-milestone-poc.md §3).
 *
 * Every transition returns a fresh state plus the immutable events that
 * describe it; inputs are never mutated. Dice come from an injected
 * `DiceRng` (no Math.random in the engine — see eslint no-restricted-properties).
 *
 * Rule contracts (locked by game.test.ts):
 * - Ring math: (pos + roll) % 28. Earth grants +200 exactly once per crossing
 *   (pass OR land). The 7→21 warp leg never grants; the 21→7 leg crosses
 *   Earth and grants once. Warp/capture landings never re-trigger effects.
 * - Black Hole: capture sets inBlackHole, turns 0. Trapped turn: doubles free
 *   and move normally; otherwise turns++ and auto-pay is attempted once
 *   blackHoleTurns reaches BLACKHOLE_AUTO_PAY_TURN (retry while credits
 *   < FUEL_COST). payFuelCredits frees before rolling.
 */

import {
	BLACKHOLE_AUTO_PAY_TURN,
	BLACKHOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	getSpace,
	STARTING_CREDITS,
	WORMHOLE_OFFSET,
} from "./board";
import type {
	DiceRng,
	DieFace,
	GameEvent,
	GameState,
	HullClass,
	PlayerState,
	TurnOutcome,
} from "./types";

/** Default fleet roster: hull class, callsign, and livery tint per seat. */
export const FLEET_ROSTER: readonly {
	readonly hull: HullClass;
	readonly callsign: string;
	readonly livery: string;
}[] = [
	{ hull: "vanguard", callsign: "VANGUARD-1", livery: "#4be1ff" },
	{ hull: "cassini", callsign: "CASSINI-2", livery: "#ffb84d" },
	{ hull: "helios", callsign: "HELIOS-3", livery: "#8f7bff" },
	{ hull: "aegis", callsign: "AEGIS-4", livery: "#4fe3a5" },
];

function isDieFace(value: number): value is DieFace {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

function readFaces(rng: DiceRng): readonly [DieFace, DieFace] {
	const faces = rng();
	const [first, second] = faces;
	if (!isDieFace(first) || !isDieFace(second)) {
		throw new Error("Dice RNG returned a face outside 1–6");
	}
	return [first, second];
}

function withPlayer(state: GameState, index: number, patch: Partial<PlayerState>): GameState {
	return {
		...state,
		players: state.players.map((player, i) => (i === index ? { ...player, ...patch } : player)),
	};
}

function requirePlayer(state: GameState): PlayerState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error(`No active player at index ${state.currentPlayerIndex}`);
	}
	return player;
}

/** Initialize a 2–4 player match: everyone docked at Earth with starting credits. */
export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (playerCount < 2 || playerCount > 4 || !Number.isInteger(playerCount)) {
		throw new Error(`playerCount must be 2, 3, or 4 (got ${String(playerCount)})`);
	}
	const players: PlayerState[] = [];
	for (let i = 0; i < playerCount; i += 1) {
		const roster = FLEET_ROSTER[i];
		if (!roster) {
			throw new Error(`Fleet roster is missing seat ${i}`);
		}
		players.push({
			id: `p${i + 1}`,
			callsign: roster.callsign,
			hull: roster.hull,
			livery: roster.livery,
			credits: STARTING_CREDITS,
			position: EARTH_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return { players, currentPlayerIndex: 0, turn: 1, lastRoll: null };
}

/**
 * Roll 2d6 and resolve the active player's move.
 *
 * Event order: dice → move (with per-tile path) → earthGrant (once per
 * crossing) → warp / blackHoleCapture. Trapped non-doubles turns emit dice
 * only (plus a possible autoFuel escape).
 */
export function rollDiceAndMove(state: GameState, rng: DiceRng): TurnOutcome {
	const index = state.currentPlayerIndex;
	const player = requirePlayer(state);
	const faces = readFaces(rng);
	const events: GameEvent[] = [];
	events.push({
		type: "dice",
		player: player.id,
		faces,
		total: faces[0] + faces[1],
	});

	let credits = player.credits;
	let position = player.position;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;
	const [dieA, dieB] = faces;
	const doubles = dieA === dieB;

	if (player.inBlackHole) {
		if (doubles) {
			inBlackHole = false;
			blackHoleTurns = 0;
			events.push({ type: "blackHoleEscape", player: player.id, via: "doubles", paid: 0 });
		} else {
			blackHoleTurns += 1;
			if (blackHoleTurns >= BLACKHOLE_AUTO_PAY_TURN && credits >= FUEL_COST) {
				credits -= FUEL_COST;
				inBlackHole = false;
				blackHoleTurns = 0;
				events.push({
					type: "blackHoleEscape",
					player: player.id,
					via: "autoFuel",
					paid: FUEL_COST,
				});
			}
			return {
				state: {
					...state,
					players: withPlayer(state, index, { credits, inBlackHole, blackHoleTurns }).players,
					lastRoll: faces,
				},
				events,
			};
		}
	}

	const from = position;
	const steps = dieA + dieB;
	const destination = (from + steps) % BOARD_SIZE;
	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}

	// Earth grant: passing OR landing crosses the ring seam exactly once.
	if (from + steps >= BOARD_SIZE) {
		credits += EARTH_GRANT;
		events.push({ type: "earthGrant", player: player.id, amount: EARTH_GRANT });
	}
	position = destination;
	events.push({ type: "move", player: player.id, from, to: destination, path });

	const landing = getSpace(destination);
	if (landing.kind === "corner") {
		if (landing.corner === "wormhole-alpha" || landing.corner === "wormhole-beta") {
			const dest = landing.warpTo;
			if (dest === undefined) {
				throw new Error(`Wormhole corner ${landing.name} is missing warpTo`);
			}
			events.push({
				type: "warp",
				player: player.id,
				from: destination,
				to: dest,
				corner: landing.corner,
			});
			// The Beta→Alpha leg crosses Earth; the Alpha→Beta leg does not.
			if (destination + WORMHOLE_OFFSET >= BOARD_SIZE) {
				credits += EARTH_GRANT;
				events.push({ type: "earthGrant", player: player.id, amount: EARTH_GRANT });
			}
			position = dest;
			// Warp landings never re-trigger effects (no chaining).
		} else if (landing.corner === "blackhole") {
			inBlackHole = true;
			blackHoleTurns = 0;
			events.push({ type: "blackHoleCapture", player: player.id });
		}
	}

	const nextState = withPlayer(state, index, { credits, position, inBlackHole, blackHoleTurns });
	return { state: { ...nextState, lastRoll: faces }, events };
}

/** Burn thruster fuel to free the active player from the Black Hole (before rolling). */
export function payFuelCredits(state: GameState): TurnOutcome {
	const index = state.currentPlayerIndex;
	const player = requirePlayer(state);
	if (!player.inBlackHole) {
		throw new Error(`${player.callsign} is not trapped in the Black Hole`);
	}
	if (player.credits < FUEL_COST) {
		throw new Error(`${player.callsign} cannot afford ${FUEL_COST} CR thruster fuel`);
	}
	const nextState = withPlayer(state, index, {
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: player.credits - FUEL_COST,
	});
	return {
		state: nextState,
		events: [{ type: "blackHoleEscape", player: player.id, via: "fuel", paid: FUEL_COST }],
	};
}

/** Advance the active seat; resets lastRoll and increments the turn counter. */
export function endTurn(state: GameState): TurnOutcome {
	const player = requirePlayer(state);
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	const nextPlayer = state.players[nextIndex];
	if (!nextPlayer) {
		throw new Error("Fleet roster shrank mid-match");
	}
	const turn = state.turn + 1;
	return {
		state: { ...state, currentPlayerIndex: nextIndex, turn, lastRoll: null },
		events: [{ type: "turnEnded", player: player.id, nextPlayer: nextPlayer.id, turn }],
	};
}

export { BLACKHOLE_INDEX };
