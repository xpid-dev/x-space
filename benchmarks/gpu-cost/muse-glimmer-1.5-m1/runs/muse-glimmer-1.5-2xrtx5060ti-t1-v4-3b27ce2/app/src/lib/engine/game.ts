import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	FUEL_ESCAPE_COST,
	type GameState,
	type HullClass,
	type LastMove,
	type LastMoveOutcome,
	MAX_TRAPPED_ATTEMPTS,
	type Player,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

export type PlayerCount = 2 | 3 | 4;

const FLEET: readonly { hull: HullClass; callsign: string; livery: string }[] = [
	{ hull: "vanguard", callsign: "VANGUARD-1", livery: "#4be1ff" },
	{ hull: "cassini", callsign: "CASSINI-2", livery: "#ffb84d" },
	{ hull: "helios", callsign: "HELIOS-3", livery: "#4fe3a5" },
	{ hull: "aegis", callsign: "AEGIS-4", livery: "#c59bff" },
];

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`Player count must be 2, 3, or 4; got ${String(playerCount)}`);
	}
	const players: Player[] = Array.from({ length: playerCount }, (_, i) => {
		const seat = FLEET[i];
		if (!seat) throw new RangeError(`No fleet seat for player ${i}`);
		return {
			id: `p${i + 1}`,
			callsign: seat.callsign,
			hull: seat.hull,
			livery: seat.livery,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
	});
	return { players, currentPlayerIndex: 0, hasRolled: false, lastMove: null };
}

function dieFrom(rng: () => number): number {
	return 1 + Math.floor(rng() * 6);
}

function validateDice(dice: readonly [number, number]): void {
	for (const value of dice) {
		if (!Number.isInteger(value) || value < 1 || value > 6) {
			throw new RangeError(`Die value must be an integer 1–6; got ${String(value)}`);
		}
	}
}

function replacePlayer(state: GameState, index: number, next: Player): GameState {
	const players = state.players.map((p, i) => (i === index ? next : p));
	return { ...state, players };
}

/**
 * Move a free player `steps` tiles clockwise, applying exactly-once Earth
 * crediting and a single non-chaining wormhole warp. Returns the updated
 * player and move metadata. Does not handle Black Hole capture itself.
 */
function advance(
	player: Player,
	steps: number,
): { player: Player; passedEarth: boolean; warpedFrom: number | null; position: number } {
	const raw = player.position + steps;
	const passedEarth = raw >= BOARD_SIZE;
	let position = raw % BOARD_SIZE;
	let credits = player.credits + (passedEarth ? EARTH_GRANT : 0);
	let warpedFrom: number | null = null;
	if (position === WORMHOLE_ALPHA_INDEX) {
		warpedFrom = WORMHOLE_ALPHA_INDEX;
		position = WORMHOLE_BETA_INDEX;
	} else if (position === WORMHOLE_BETA_INDEX) {
		warpedFrom = WORMHOLE_BETA_INDEX;
		position = WORMHOLE_ALPHA_INDEX;
		// Warp passes Earth; credit only if the initial move did not already.
		if (!passedEarth) credits += EARTH_GRANT;
	}
	return { player: { ...player, position, credits }, passedEarth, warpedFrom, position };
}

function settleLanding(
	player: Player,
	position: number,
): { player: Player; outcome: LastMoveOutcome } {
	if (position === BLACK_HOLE_INDEX) {
		return {
			player: { ...player, inBlackHole: true, blackHoleTurns: 0 },
			outcome: "captured",
		};
	}
	return { player, outcome: "moved" };
}

/**
 * Roll two dice and move the active player. Pure and immutable: returns a
 * new GameState. Dice may be supplied directly (tests / E2E seam) or
 * generated from an injected `rng`; supplying neither throws. Throws if
 * the active player already rolled this turn.
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
): GameState {
	if (state.hasRolled) {
		throw new Error("Active player has already rolled this turn");
	}
	let resolved: readonly [number, number];
	if (dice !== undefined) {
		validateDice(dice);
		resolved = dice;
	} else if (rng !== undefined) {
		resolved = [dieFrom(rng), dieFrom(rng)];
	} else {
		throw new Error("rollDiceAndMove requires dice or an rng");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No active player");
	const [d1, d2] = resolved;
	const steps = d1 + d2;
	const isDoubles = d1 === d2;

	if (player.inBlackHole) {
		// Roll first: doubles always free; on the 3rd trapped attempt a
		// non-double auto-pays fuel; otherwise stay trapped.
		if (!isDoubles && player.blackHoleTurns < MAX_TRAPPED_ATTEMPTS - 1) {
			const next: Player = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
			const lastMove: LastMove = {
				playerId: player.id,
				dice: [d1, d2],
				from: player.position,
				to: player.position,
				passedEarth: false,
				warpedFrom: null,
				trapped: true,
				outcome: "trapped-stay",
			};
			return { ...replacePlayer(state, state.currentPlayerIndex, next), hasRolled: true, lastMove };
		}
		const escapeOutcome: LastMoveOutcome = isDoubles ? "escaped-doubles" : "escaped-auto-pay";
		const freed: Player = {
			...player,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: isDoubles ? player.credits : Math.max(0, player.credits - FUEL_ESCAPE_COST),
		};
		const advanced = advance(freed, steps);
		const landed = settleLanding(advanced.player, advanced.position);
		const lastMove: LastMove = {
			playerId: player.id,
			dice: [d1, d2],
			from: player.position,
			to: landed.player.position,
			passedEarth: advanced.passedEarth,
			warpedFrom: advanced.warpedFrom,
			trapped: landed.player.inBlackHole,
			outcome: landed.outcome === "captured" ? "captured" : escapeOutcome,
		};
		return {
			...replacePlayer(state, state.currentPlayerIndex, landed.player),
			hasRolled: true,
			lastMove,
		};
	}

	const advanced = advance(player, steps);
	const landed = settleLanding(advanced.player, advanced.position);
	const lastMove: LastMove = {
		playerId: player.id,
		dice: [d1, d2],
		from: player.position,
		to: landed.player.position,
		passedEarth: advanced.passedEarth,
		warpedFrom: advanced.warpedFrom,
		trapped: landed.player.inBlackHole,
		outcome: landed.outcome,
	};
	return {
		...replacePlayer(state, state.currentPlayerIndex, landed.player),
		hasRolled: true,
		lastMove,
	};
}

/**
 * Pay 50 CR fuel to leave the Black Hole without rolling. The turn
 * continues (hasRolled stays false). Throws when not trapped or already
 * rolled. Credits floor at 0 in M1 (no bankruptcy yet).
 */
export function escapeBlackHoleByPayment(state: GameState): GameState {
	if (state.hasRolled) {
		throw new Error("Cannot pay fuel escape after rolling");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole) {
		throw new Error("Active player is not trapped in the Black Hole");
	}
	const next: Player = {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: Math.max(0, player.credits - FUEL_ESCAPE_COST),
	};
	const lastMove: LastMove = {
		playerId: player.id,
		dice: null,
		from: player.position,
		to: player.position,
		passedEarth: false,
		warpedFrom: null,
		trapped: false,
		outcome: "escaped-manual",
	};
	return { ...replacePlayer(state, state.currentPlayerIndex, next), hasRolled: false, lastMove };
}

export function endTurn(state: GameState): GameState {
	if (!state.hasRolled) {
		throw new Error("Cannot end turn before rolling");
	}
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		hasRolled: false,
	};
}
