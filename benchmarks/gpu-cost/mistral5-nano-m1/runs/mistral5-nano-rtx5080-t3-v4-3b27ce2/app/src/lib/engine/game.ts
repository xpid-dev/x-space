import { spaceAt } from "./board";
import type { DiceRoll, Die, GameState, LastMove, MoveKind, Player, PlayerCount } from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;
export const BOARD_SIZE = 28;

const HULLS = ["vanguard", "cassini", "helios", "aegis"] as const;
const LIVERIES = ["#4be1ff", "#ffb84d", "#8f7bff", "#4fe3a5"] as const;
const NAMES = ["Vanguard-1", "Cassini-2", "Helios-3", "Aegis-4"] as const;

interface TravelResult {
	readonly path: readonly number[];
	readonly destination: number;
	readonly earthGrants: number;
}

function travel(origin: number, steps: number): TravelResult {
	let position = origin;
	let earthGrants = 0;
	const path: number[] = [];
	for (let step = 0; step < steps; step += 1) {
		position = (position + 1) % BOARD_SIZE;
		path.push(position);
		if (position === 0) earthGrants += 1;
	}
	return { path, destination: position, earthGrants };
}

function isDie(value: number): value is Die {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

function validateDice(dice: DiceRoll): void {
	if (!isDie(dice.a) || !isDie(dice.b)) {
		throw new Error("Dice must contain two integer values from 1 to 6");
	}
}

export function getActivePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Game has no active player");
	return player;
}

/** Manual fuel escape is unavailable on the capture turn itself. */
export function canPayBlackHoleFuel(state: GameState): boolean {
	const player = getActivePlayer(state);
	return (
		player.inBlackHole &&
		state.lastMove?.kind !== "black-hole-capture" &&
		player.credits >= BLACK_HOLE_FUEL_COST
	);
}

function makeLastMove(
	state: GameState,
	player: Player,
	dice: DiceRoll | null,
	origin: number,
	destination: number,
	kind: MoveKind,
	path: readonly number[],
	earthGrants: number,
	fuelPaid: number,
	escapeReason: LastMove["escapeReason"],
	warpPath: readonly number[] = [],
): LastMove {
	return {
		playerId: player.id,
		turnId: state.turnId,
		dice,
		origin,
		path,
		warpPath,
		destination,
		kind,
		earthGrants,
		fuelPaid,
		escapeReason,
	};
}

function replacePlayer(state: GameState, playerId: number, player: Player): GameState {
	return {
		...state,
		players: state.players.map((candidate) => (candidate.id === playerId ? player : candidate)),
	};
}

function resolveLanding(
	state: GameState,
	player: Player,
	dice: DiceRoll,
	origin: number,
	result: TravelResult,
	escapeReason: LastMove["escapeReason"] = null,
	fuelPaid = 0,
): GameState {
	let destination = result.destination;
	let path = result.path;
	let warpPath: readonly number[] = [];
	let earthGrants = result.earthGrants;
	let kind: MoveKind = "normal";
	let inBlackHole = false;
	const blackHoleTurns = 0;

	if (destination === 14) {
		kind = "black-hole-capture";
		inBlackHole = true;
	} else if (destination === 7 || destination === 21) {
		const warp = travel(destination, 14);
		warpPath = warp.path;
		path = [...path, ...warp.path];
		destination = warp.destination;
		earthGrants += warp.earthGrants;
		kind = "wormhole";
	}

	// Resolve only the landing space; a wormhole destination is never recursively warped.
	spaceAt(destination);
	const nextPlayer: Player = {
		...player,
		position: destination,
		credits: player.credits + earthGrants * EARTH_GRANT - fuelPaid,
		inBlackHole,
		blackHoleTurns,
	};
	const nextState = replacePlayer(state, player.id, nextPlayer);
	return {
		...nextState,
		phase: "escape",
		lastMove: makeLastMove(
			state,
			player,
			dice,
			origin,
			destination,
			kind,
			path,
			earthGrants,
			fuelPaid,
			escapeReason,
			warpPath,
		),
	};
}

export function createGame(playerCount: PlayerCount): GameState {
	const count: number = playerCount;
	if (!Number.isInteger(count) || count < 2 || count > 4) {
		throw new Error("Player count must be 2, 3, or 4");
	}
	const players: Player[] = Array.from({ length: count }, (_, index) => ({
		id: index,
		name: NAMES[index] ?? `Pilot-${index + 1}`,
		hull: HULLS[index] ?? "vanguard",
		livery: LIVERIES[index] ?? "#4be1ff",
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		phase: "rolling",
		turnId: 1,
		lastMove: null,
	};
}

export function rollDiceAndMove(state: GameState, dice: DiceRoll): GameState {
	validateDice(dice);
	if (state.phase !== "rolling") throw new Error("A roll is already in progress");
	const player = getActivePlayer(state);
	const origin = player.position;
	const total = dice.a + dice.b;

	if (!player.inBlackHole) {
		return resolveLanding(state, player, dice, origin, travel(origin, total));
	}

	const doubles = dice.a === dice.b;
	if (doubles) {
		return resolveLanding(state, player, dice, origin, travel(origin, total), "doubles");
	}

	if (player.blackHoleTurns >= 2) {
		if (player.credits < BLACK_HOLE_FUEL_COST) {
			throw new Error("Insufficient credits for automatic escape fuel");
		}
		return resolveLanding(
			state,
			player,
			dice,
			origin,
			travel(origin, total),
			"auto-fuel",
			BLACK_HOLE_FUEL_COST,
		);
	}

	const nextPlayer = { ...player, blackHoleTurns: player.blackHoleTurns + 1 };
	const nextState = replacePlayer(state, player.id, nextPlayer);
	return {
		...nextState,
		phase: "escape",
		lastMove: makeLastMove(state, player, dice, origin, origin, "black-hole-wait", [], 0, 0, null),
	};
}

export function payBlackHoleFuel(state: GameState): GameState {
	const player = getActivePlayer(state);
	if (!player.inBlackHole) throw new Error("The active ship is not trapped");
	if (state.lastMove?.kind === "black-hole-capture") {
		throw new Error("Fuel escape is available on a later trapped turn");
	}
	if (!canPayBlackHoleFuel(state)) {
		throw new Error("Insufficient credits for escape fuel");
	}
	const nextPlayer: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const nextState = replacePlayer(state, player.id, nextPlayer);
	return {
		...nextState,
		phase: "escape",
		lastMove: makeLastMove(
			state,
			player,
			null,
			player.position,
			player.position,
			"fuel-escape",
			[],
			0,
			BLACK_HOLE_FUEL_COST,
			"paid-fuel",
		),
	};
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "escape") throw new Error("Roll or resolve the current turn first");
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextIndex,
		round: nextIndex === 0 ? state.round + 1 : state.round,
		phase: "rolling",
		turnId: state.turnId + 1,
		lastMove: null,
	};
}
