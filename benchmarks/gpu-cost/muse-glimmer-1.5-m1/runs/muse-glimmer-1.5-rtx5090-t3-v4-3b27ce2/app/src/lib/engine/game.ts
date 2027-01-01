import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { GameState, Player, RollResult } from "./types";

export const FLEET_ROSTER: readonly { name: string; hull: Player["hull"]; color: string }[] = [
	{ name: "Vanguard", hull: "vanguard", color: "#4be1ff" },
	{ name: "Cassini", hull: "cassini", color: "#4fe3a5" },
	{ name: "Helios", hull: "helios", color: "#ffb84d" },
	{ name: "Aegis", hull: "aegis", color: "#8f7bff" },
];

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be an integer between 2 and 4, got ${playerCount}`);
	}
	return {
		players: FLEET_ROSTER.slice(0, playerCount).map((fleet, id) => ({
			id,
			name: fleet.name,
			color: fleet.color,
			hull: fleet.hull,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
	};
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: state.currentPlayerIndex,
	};
}

function assertDie(value: number): void {
	if (!Number.isInteger(value) || value < 1 || value > 6) {
		throw new RangeError(`die value must be an integer between 1 and 6, got ${value}`);
	}
}

/** Advance `player` by `total` dice steps from `from`; returns visited steps + dice-pass Earth flag. */
function diceSteps(from: number, total: number): { steps: number[]; passedEarthByDice: boolean } {
	const steps: number[] = [];
	let pos = from;
	for (let i = 0; i < total; i++) {
		pos = (pos + 1) % BOARD_SIZE;
		steps.push(pos);
	}
	return { steps, passedEarthByDice: steps.includes(EARTH_INDEX) };
}

/**
 * Resolve landing after dice movement. Mutates the cloned player only.
 * Wormholes trigger on dice landing only, single hop, never chained.
 */
function resolveLanding(
	player: Player,
	steps: number[],
	passedEarthByDice: boolean,
): { wormhole: RollResult["wormhole"]; passedEarth: boolean } {
	const passedEarth = passedEarthByDice;
	if (passedEarth) player.credits += EARTH_GRANT;
	const landing = steps[steps.length - 1];
	if (landing === undefined) return { wormhole: null, passedEarth };
	if (landing === WORMHOLE_ALPHA_INDEX) {
		player.position = WORMHOLE_BETA_INDEX;
		return { wormhole: "alpha", passedEarth };
	}
	if (landing === WORMHOLE_BETA_INDEX) {
		player.position = WORMHOLE_ALPHA_INDEX;
		player.credits += EARTH_GRANT;
		return { wormhole: "beta", passedEarth: true };
	}
	if (landing === BLACK_HOLE_INDEX) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
	}
	return { wormhole: null, passedEarth };
}

/** `roll` is injected so the engine stays deterministic and DOM-free. */
export function rollDiceAndMove(
	state: GameState,
	roll: () => readonly [number, number],
): { state: GameState; result: RollResult } {
	const next = cloneState(state);
	const player = next.players[next.currentPlayerIndex];
	if (!player) throw new RangeError("GameState has no current player");
	const [d1, d2] = roll();
	assertDie(d1);
	assertDie(d2);
	const dice: readonly [number, number] = [d1, d2];
	const total = d1 + d2;
	const wasTrapped = player.inBlackHole;
	let escaped = false;
	let autoPaid = false;
	let steps: number[] = [];
	let passedEarth = false;
	let wormhole: RollResult["wormhole"] = null;

	if (wasTrapped) {
		if (d1 === d2) {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			escaped = true;
		} else if (player.blackHoleTurns + 1 >= 3) {
			player.blackHoleTurns = 3;
			if (player.credits >= BLACK_HOLE_ESCAPE_COST) {
				player.credits -= BLACK_HOLE_ESCAPE_COST;
				player.inBlackHole = false;
				player.blackHoleTurns = 0;
				autoPaid = true;
				escaped = true;
			}
		} else {
			player.blackHoleTurns += 1;
		}
	}
	if (!player.inBlackHole) {
		const move = diceSteps(player.position, total);
		steps = move.steps;
		player.position = steps[steps.length - 1] ?? player.position;
		const landing = resolveLanding(player, steps, move.passedEarthByDice);
		wormhole = landing.wormhole;
		passedEarth = landing.passedEarth;
	}
	return {
		state: next,
		result: {
			dice,
			total,
			steps,
			passedEarth,
			wormhole,
			trapped: player.inBlackHole,
			escaped,
			autoPaid,
		},
	};
}

export function endTurn(state: GameState): GameState {
	if (state.players.length === 0) return state;
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
	};
}

/** Voluntary escape: pays 50 CR, clears the trap, does not move or advance the turn. */
export function payBlackHoleEscape(state: GameState): { state: GameState; ok: boolean } {
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) {
		return { state, ok: false };
	}
	const next = cloneState(state);
	const current = next.players[next.currentPlayerIndex];
	if (!current) return { state, ok: false };
	current.credits -= BLACK_HOLE_ESCAPE_COST;
	current.inBlackHole = false;
	current.blackHoleTurns = 0;
	return { state: next, ok: true };
}
