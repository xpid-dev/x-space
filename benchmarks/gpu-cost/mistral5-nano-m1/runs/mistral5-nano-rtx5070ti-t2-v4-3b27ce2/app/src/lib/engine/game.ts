import { getSpace } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	WORMHOLE_DISTANCE,
} from "./rules";
import type { DiceRoll, DiceRoller, Die, GameState, MoveTrace, Player, PlayerCount } from "./types";

export {
	BLACK_HOLE_FUEL_COST,
	EARTH_GRANT,
	STARTING_CREDITS,
	WORMHOLE_DISTANCE,
} from "./rules";

const HULLS = ["vanguard", "cassini", "helios", "aegis"] as const;
const LIVERIES = ["ion", "mint", "amber", "violet"] as const;
const CALLSIGNS = ["VANGUARD-1", "CASSINI-2", "HELIOS-3", "AEGIS-4"] as const;

function isPlayerCount(value: number): value is PlayerCount {
	return Number.isInteger(value) && value >= 2 && value <= 4;
}

function isDie(value: number): value is Die {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

function assertGame(state: GameState): void {
	if (!isPlayerCount(state.players.length) || !Number.isInteger(state.currentPlayerIndex)) {
		throw new RangeError("Invalid game state");
	}
	if (state.currentPlayerIndex < 0 || state.currentPlayerIndex >= state.players.length) {
		throw new RangeError("Invalid active player");
	}
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Active player missing");
	return player;
}

function seat(id: number): Player {
	const hull = HULLS[id];
	const livery = LIVERIES[id];
	const callsign = CALLSIGNS[id];
	if (!hull || !livery || !callsign) throw new RangeError(`Invalid fleet seat: ${id}`);
	return {
		id,
		callsign,
		hull,
		livery,
		credits: STARTING_CREDITS,
		position: 0,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
}

export function createGame(playerCount: PlayerCount): GameState {
	if (!isPlayerCount(playerCount)) throw new RangeError("Player count must be 2, 3, or 4");
	return {
		players: Array.from({ length: playerCount }, (_, id) => seat(id)),
		currentPlayerIndex: 0,
		awaitingEndTurn: false,
		lastRoll: null,
		lastMove: null,
	};
}

function readDie(roller: DiceRoller): Die {
	if (typeof roller !== "function") throw new TypeError("Dice roller must be a function");
	const value = roller();
	if (!isDie(value)) throw new RangeError(`Invalid die result: ${value}`);
	return value;
}

function makeRoll(first: Die, second: Die): DiceRoll {
	return { first, second, total: first + second, doubles: first === second };
}

function countEarthPasses(from: number, steps: number): number {
	let count = 0;
	for (let step = 1; step <= steps; step += 1) {
		if ((from + step) % BOARD_SIZE === EARTH_INDEX) count += 1;
	}
	return count;
}

function replacePlayer(
	state: GameState,
	player: Player,
	lastRoll: DiceRoll | null,
	lastMove: MoveTrace,
): GameState {
	return {
		...state,
		players: state.players.map((candidate) => (candidate.id === player.id ? player : candidate)),
		awaitingEndTurn: true,
		lastRoll,
		lastMove,
	};
}

function movePlayer(
	state: GameState,
	player: Player,
	roll: DiceRoll,
	releasedDoubles: boolean,
): GameState {
	const path = Array.from(
		{ length: roll.total },
		(_, index) => (player.position + index + 1) % BOARD_SIZE,
	);
	let destination = player.position;
	if (path.length > 0) destination = path[path.length - 1] ?? player.position;
	const landing = getSpace(destination);
	let wormhole: MoveTrace["wormhole"] = null;
	let capture: MoveTrace["capture"] = null;
	let earthGrants = countEarthPasses(player.position, roll.total);

	if (landing.kind === "corner" && landing.corner === "wormhole") {
		wormhole = { entry: landing.index, exit: landing.destination };
		destination = landing.destination;
		earthGrants += countEarthPasses(landing.index, WORMHOLE_DISTANCE);
	}
	if (destination === BLACK_HOLE_INDEX) {
		capture = { space: BLACK_HOLE_INDEX, blackHoleTurns: 0 };
	}

	const updated: Player = {
		...player,
		credits: player.credits + earthGrants * EARTH_GRANT,
		position: destination,
		inBlackHole: capture !== null,
		blackHoleTurns: 0,
	};
	const trace: MoveTrace = {
		kind: "move",
		playerId: player.id,
		from: player.position,
		path,
		destination,
		earthGrants,
		wormhole,
		capture,
		release: releasedDoubles ? "doubles" : null,
		fuel: null,
	};
	return replacePlayer(state, updated, roll, trace);
}

function holdOrAutoPay(state: GameState, player: Player, roll: DiceRoll): GameState {
	const turnCount = player.blackHoleTurns + 1;
	if (turnCount >= 3 && player.credits >= BLACK_HOLE_FUEL_COST) {
		const updated: Player = {
			...player,
			credits: player.credits - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		const trace: MoveTrace = {
			kind: "paid",
			reason: "fuel",
			playerId: player.id,
			from: player.position,
			path: [],
			destination: player.position,
			earthGrants: 0,
			wormhole: null,
			capture: null,
			release: null,
			fuel: { amount: BLACK_HOLE_FUEL_COST, source: "auto" },
		};
		return replacePlayer(state, updated, roll, trace);
	}

	const updated: Player = { ...player, blackHoleTurns: turnCount };
	const trace: MoveTrace = {
		kind: "held",
		reason: "black-hole",
		playerId: player.id,
		from: player.position,
		path: [],
		destination: player.position,
		earthGrants: 0,
		wormhole: null,
		capture: null,
		release: null,
		fuel: null,
	};
	return replacePlayer(state, updated, roll, trace);
}

export function rollDiceAndMove(state: GameState, roller: DiceRoller): GameState {
	assertGame(state);
	if (state.awaitingEndTurn) return state;
	const player = activePlayer(state);
	const roll = makeRoll(readDie(roller), readDie(roller));
	if (player.inBlackHole) {
		return roll.doubles
			? movePlayer(state, player, roll, true)
			: holdOrAutoPay(state, player, roll);
	}
	return movePlayer(state, player, roll, false);
}

export function payBlackHoleFuel(state: GameState): GameState {
	assertGame(state);
	const player = activePlayer(state);
	if (state.awaitingEndTurn || !player.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	const updated: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const trace: MoveTrace = {
		kind: "paid",
		reason: "fuel",
		playerId: player.id,
		from: player.position,
		path: [],
		destination: player.position,
		earthGrants: 0,
		wormhole: null,
		capture: null,
		release: null,
		fuel: { amount: BLACK_HOLE_FUEL_COST, source: "manual" },
	};
	return replacePlayer(state, updated, null, trace);
}

export function endTurn(state: GameState): GameState {
	assertGame(state);
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		awaitingEndTurn: false,
		lastRoll: null,
		lastMove: null,
	};
}
