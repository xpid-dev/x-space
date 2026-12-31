import { BLACK_HOLE_INDEX, BOARD_SIZE, EARTH_INDEX, getSpace, walkedPath } from "./board";
import type {
	DicePair,
	DiceRoller,
	Die,
	GameState,
	MoveRecord,
	Player,
	RollResult,
	WarpRecord,
} from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_FUEL_COST = 50;

const DEFAULT_SEATS = [
	{ callsign: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ callsign: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ callsign: "HELIOS-3", hull: "helios", livery: "#4fe3a5" },
	{ callsign: "AEGIS-4", hull: "aegis", livery: "#8f7bff" },
] as const;

function copyPlayer(player: Player): Player {
	return {
		...player,
		blackHole:
			player.blackHole.status === "free"
				? { status: "free" }
				: { status: "trapped", failedRolls: player.blackHole.failedRolls },
	};
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("The active player index is invalid.");
	return player;
}

function assertReady(state: GameState): void {
	if (state.phase !== "ready") throw new Error("This action requires the ready phase.");
}

function isDie(value: number): value is Die {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

function readDice(roller: DiceRoller): DicePair {
	const dice = roller();
	const first = dice[0];
	const second = dice[1];
	if (
		dice.length !== 2 ||
		first === undefined ||
		second === undefined ||
		!isDie(first) ||
		!isDie(second)
	) {
		throw new Error("Dice must contain exactly two values from 1 to 6.");
	}
	return [first, second];
}

function randomDie(values: Uint32Array, index: number): Die {
	const value = values[index];
	if (value === undefined) throw new Error("The random dice source is unavailable.");
	return ((value % 6) + 1) as Die;
}

function defaultDice(): DicePair {
	const values = new Uint32Array(2);
	globalThis.crypto.getRandomValues(values);
	return [randomDie(values, 0), randomDie(values, 1)];
}

function grantCount(path: readonly number[]): number {
	return path.filter((position) => position === EARTH_INDEX).length;
}

function resolveLanding(position: number): {
	finalPosition: number;
	warp?: WarpRecord;
} {
	if (position !== 7 && position !== 21) return { finalPosition: position };
	const to = position === 7 ? 21 : 7;
	return {
		finalPosition: to,
		warp: { from: position, to, path: walkedPath(position, BOARD_SIZE / 2) },
	};
}

function moveRecord(
	player: Player,
	dice: DicePair,
	path: readonly number[],
	finalPosition: number,
	warp: WarpRecord | undefined,
	earthGrants: number,
	captured: boolean,
	blackHoleFailed = false,
	fuelSpent = 0,
): MoveRecord {
	return {
		playerId: player.id,
		dice,
		total: dice[0] + dice[1],
		path,
		finalPosition,
		...(warp ? { warp } : {}),
		earthGrants,
		captured,
		blackHoleFailed,
		fuelSpent,
	};
}

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error("A mission requires between two and four players.");
	}
	return {
		players: Array.from({ length: playerCount }, (_, id) => {
			const seat = DEFAULT_SEATS[id];
			if (!seat) throw new Error(`Missing fleet seat ${id}.`);
			return {
				id,
				...seat,
				credits: STARTING_CREDITS,
				position: EARTH_INDEX,
				blackHole: { status: "free" },
			};
		}),
		currentPlayerIndex: 0,
		phase: "ready",
	};
}

export function rollDiceAndMove(state: GameState, roller: DiceRoller = defaultDice): RollResult {
	assertReady(state);
	const playerIndex = state.currentPlayerIndex;
	const player = activePlayer(state);
	getSpace(player.position);
	const dice = readDice(roller);
	const total = dice[0] + dice[1];
	const players = state.players.map(copyPlayer);
	const current = players[playerIndex];
	if (!current) throw new Error("The active player index is invalid.");

	if (current.blackHole.status === "trapped" && dice[0] !== dice[1]) {
		const failedRolls = current.blackHole.failedRolls + 1;
		const autoPay = failedRolls >= 3 && current.credits >= BLACK_HOLE_FUEL_COST;
		players[playerIndex] = {
			...current,
			credits: current.credits - (autoPay ? BLACK_HOLE_FUEL_COST : 0),
			blackHole: autoPay ? { status: "free" } : { status: "trapped", failedRolls },
		};
		return {
			state: { ...state, players, phase: "awaiting-end-turn" },
			move: moveRecord(
				current,
				dice,
				[],
				current.position,
				undefined,
				0,
				false,
				true,
				autoPay ? BLACK_HOLE_FUEL_COST : 0,
			),
		};
	}

	const escapedDoubles = current.blackHole.status === "trapped" && dice[0] === dice[1];
	const path = walkedPath(current.position, total);
	const landing = path[path.length - 1] ?? current.position;
	const { finalPosition, warp } = resolveLanding(landing);
	const earthGrants = grantCount(path) + (warp ? grantCount(warp.path) : 0);
	const captured = finalPosition === BLACK_HOLE_INDEX;
	const nextPlayer: Player = {
		...current,
		credits: current.credits + earthGrants * EARTH_GRANT,
		position: finalPosition,
		blackHole: captured
			? { status: "trapped", failedRolls: 0 }
			: escapedDoubles || current.blackHole.status === "free"
				? { status: "free" }
				: { status: "trapped", failedRolls: current.blackHole.failedRolls },
	};
	players[playerIndex] = nextPlayer;
	return {
		state: { ...state, players, phase: "awaiting-end-turn" },
		move: moveRecord(current, dice, path, finalPosition, warp, earthGrants, captured),
	};
}

export function payBlackHoleFuel(state: GameState): GameState {
	assertReady(state);
	const playerIndex = state.currentPlayerIndex;
	const player = activePlayer(state);
	if (player.blackHole.status !== "trapped") {
		throw new Error("Only a trapped player can burn escape fuel.");
	}
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error("Insufficient credits for escape fuel.");
	}
	const players = state.players.map(copyPlayer);
	players[playerIndex] = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		blackHole: { status: "free" },
	};
	return { ...state, players, phase: "awaiting-end-turn" };
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") {
		throw new Error("End Turn is only available after a roll or escape payment.");
	}
	if (state.players.length < 2) throw new Error("A mission requires at least two players.");
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		phase: "ready",
	};
}
