import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { GameState, HullId, MoveTrace, Player } from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_ESCAPE_COST = 50;
export const BLACK_HOLE_AUTO_PAY_TURNS = 3;

const FLEET: { callsign: string; hull: HullId; color: string }[] = [
	{ callsign: "Vanguard", hull: "vanguard", color: "#4be1ff" },
	{ callsign: "Cassini", hull: "cassini", color: "#4fe3a5" },
	{ callsign: "Helios", hull: "helios", color: "#ffb84d" },
	{ callsign: "Aegis", hull: "aegis", color: "#8f7bff" },
];

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${playerCount})`);
	}
	return {
		players: FLEET.slice(0, playerCount).map((f, id) => ({
			id,
			callsign: f.callsign,
			hull: f.hull,
			color: f.color,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : { ...p })) };
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("currentPlayerIndex out of bounds");
	return player;
}

function validateDice(dice: [number, number]): void {
	for (const d of dice) {
		if (!Number.isInteger(d) || d < 1 || d > 6) {
			throw new RangeError(`dice values must be integers 1-6 (got ${d})`);
		}
	}
}

/**
 * Rolls two dice via the injected `roller` (engine never uses Math.random) and
 * moves the active player. Pure and immutable: returns a new state, or the
 * input state unchanged if the player already rolled this turn.
 * Warp/trap trigger only on the final *dice* landing; passing through 7/21/14
 * during dice steps has no effect. Earth grant is +200 exactly once per roll,
 * including warp 21→7 (passing Earth).
 */
export function rollDiceAndMove(state: GameState, roller: () => [number, number]): GameState {
	if (state.hasRolled) return state;
	const dice = roller();
	validateDice(dice);
	const [d1, d2] = dice;
	const roll = d1 + d2;
	const doubles = d1 === d2;
	const player = activePlayer(state);
	const from = player.position;

	if (player.inBlackHole) {
		if (!doubles) {
			const turns = player.blackHoleTurns + 1;
			const canAutoPay =
				turns >= BLACK_HOLE_AUTO_PAY_TURNS && player.credits >= BLACK_HOLE_ESCAPE_COST;
			const updated: Player = canAutoPay
				? {
						...player,
						credits: player.credits - BLACK_HOLE_ESCAPE_COST,
						inBlackHole: false,
						blackHoleTurns: 0,
					}
				: { ...player, blackHoleTurns: turns };
			const trace: MoveTrace = {
				playerId: player.id,
				from,
				steps: [],
				dice,
				earthGrant: false,
				trapped: !canAutoPay,
				escaped: canAutoPay,
			};
			return { ...withPlayer(state, updated), hasRolled: true, lastRoll: dice, lastMove: trace };
		}
		// Doubles: free in place, reset trap fields, then move normally below.
		const freed: Player = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		return moveFrom(state, freed, dice, roll, true);
	}
	return moveFrom(state, player, dice, roll, false);
}

function moveFrom(
	state: GameState,
	player: Player,
	dice: [number, number],
	roll: number,
	escaped: boolean,
): GameState {
	const from = player.position;
	const steps: number[] = [];
	for (let i = 1; i <= roll; i++) steps.push((from + i) % BOARD_SIZE);
	const diceLanding = steps[steps.length - 1] ?? from;
	let position = diceLanding;
	let warpedTo: number | undefined;
	let earthGrant = steps.includes(EARTH_INDEX);

	if (diceLanding === WORMHOLE_ALPHA_INDEX) {
		warpedTo = WORMHOLE_BETA_INDEX;
		position = warpedTo;
	} else if (diceLanding === WORMHOLE_BETA_INDEX) {
		warpedTo = WORMHOLE_ALPHA_INDEX;
		position = warpedTo;
		earthGrant = true; // warp 21→7 passes Earth
	}

	const trapped = diceLanding === BLACK_HOLE_INDEX;
	const updated: Player = {
		...player,
		position,
		credits: player.credits + (earthGrant ? EARTH_GRANT : 0),
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
	};
	const trace: MoveTrace = {
		playerId: player.id,
		from,
		steps,
		dice,
		warpedTo,
		earthGrant,
		trapped,
		escaped,
	};
	return { ...withPlayer(state, updated), hasRolled: true, lastRoll: dice, lastMove: trace };
}

/**
 * Voluntary escape: frees the player in place for 50 CR, resetting trap fields.
 * `hasRolled` is untouched, so paying before rolling still allows a roll.
 * No-op (same state) if untrapped or credits are insufficient — never negative.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = activePlayer(state);
	if (!player.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return state;
	return withPlayer(state, {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}

/** Advances the turn, resets hasRolled, and clears roll/move traces so the view never replays a flight. */
export function endTurn(state: GameState): GameState {
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		hasRolled: false,
		lastRoll: null,
		lastMove: null,
	};
}
