import { getWarpPath } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	BOARD_SIZE,
	type DiceRoll,
	type DiceSource,
	type DieValue,
	EARTH_GRANT,
	type FleetClass,
	GameActionError,
	type GamePhase,
	type GameState,
	type MovementResult,
	type Player,
	type PlayerCount,
	STARTING_CREDITS,
	type WarpDirection,
} from "./types";

const FLEETS: readonly FleetClass[] = ["vanguard", "cassini", "helios", "aegis"];

function isDieValue(value: unknown): value is DieValue {
	return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

function resolveDice(source: DiceSource): DiceRoll {
	const candidate: unknown = typeof source === "function" ? source() : source;
	if (!Array.isArray(candidate) || candidate.length !== 2) {
		throw new GameActionError("invalid-dice", "Dice must contain exactly two d6 values.");
	}
	const first: unknown = candidate[0];
	const second: unknown = candidate[1];
	if (!isDieValue(first) || !isDieValue(second)) {
		throw new GameActionError("invalid-dice", "Each die must be an integer from 1 to 6.");
	}
	return { dieA: first, dieB: second };
}

export function totalDice(roll: DiceRoll): number {
	return roll.dieA + roll.dieB;
}

export function isDoubles(roll: DiceRoll): boolean {
	return roll.dieA === roll.dieB;
}

export function createGame(playerCount: PlayerCount): GameState {
	const count: number = playerCount;
	if (!Number.isInteger(count) || count < 2 || count > 4) {
		throw new GameActionError("invalid-player-count", "A mission requires 2, 3, or 4 players.");
	}
	const players: Player[] = [];
	for (let id = 0; id < count; id += 1) {
		const fleet = FLEETS[id];
		if (!fleet) {
			throw new GameActionError(
				"invalid-player-count",
				"No fleet hull is available for this seat.",
			);
		}
		const fleetName = `${fleet[0]?.toUpperCase()}${fleet.slice(1)}`;
		players.push({
			id,
			name: `${fleetName}-${id + 1}`,
			fleet,
			position: 0,
			credits: STARTING_CREDITS,
			blackHole: { status: "free" },
		});
	}
	return {
		players,
		currentPlayerIndex: 0,
		lastRoll: null,
		lastMove: null,
		phase: "awaiting-roll",
	};
}

export function getActivePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new GameActionError("invalid-phase", "The active commander is not available.");
	}
	return player;
}

function updateActivePlayer(
	state: GameState,
	player: Player,
	phase: GamePhase,
	roll: DiceRoll,
	movement: MovementResult,
): GameState {
	return {
		...state,
		players: state.players.map((candidate, index) =>
			index === state.currentPlayerIndex ? player : candidate,
		),
		lastRoll: roll,
		lastMove: movement,
		phase,
	};
}

function blockedMovement(player: Player): MovementResult {
	return {
		from: player.position,
		path: [],
		destination: player.position,
		earthGrants: 0,
		warp: null,
		captured: false,
		blocked: true,
		escaped: false,
	};
}

function movePlayer(
	player: Player,
	distance: number,
	escaped = false,
): {
	player: Player;
	movement: MovementResult;
} {
	const from = player.position;
	let position = from;
	let credits = player.credits;
	let earthGrants = 0;
	const path: number[] = [];

	for (let step = 0; step < distance; step += 1) {
		position = (position + 1) % BOARD_SIZE;
		path.push(position);
		if (position === 0) {
			credits += EARTH_GRANT;
			earthGrants += 1;
		}
	}

	let warp: WarpDirection | null = null;
	if (position === 7 || position === 21) {
		warp = position === 7 ? "alpha" : "beta";
		for (const next of getWarpPath(position)) {
			position = next;
			if (position === 0) {
				credits += EARTH_GRANT;
				earthGrants += 1;
			}
		}
	}

	const captured = warp === null && position === 14;
	const blackHole = captured
		? ({ status: "trapped", turns: 0 } as const)
		: escaped
			? ({ status: "free" } as const)
			: player.blackHole;
	const movedPlayer: Player = { ...player, position, credits, blackHole };
	return {
		player: movedPlayer,
		movement: {
			from,
			path,
			destination: position,
			earthGrants,
			warp,
			captured,
			blocked: false,
			escaped,
		},
	};
}

function assertRollPhase(state: GameState): void {
	if (state.phase !== "awaiting-roll") {
		throw new GameActionError("invalid-phase", "Finish the current turn before rolling again.");
	}
}

export function rollDiceAndMove(state: GameState, source: DiceSource): GameState {
	assertRollPhase(state);
	const roll = resolveDice(source);
	const player = getActivePlayer(state);
	const distance = totalDice(roll);

	if (player.blackHole.status === "free") {
		const outcome = movePlayer(player, distance);
		return updateActivePlayer(state, outcome.player, "awaiting-end-turn", roll, outcome.movement);
	}

	if (isDoubles(roll)) {
		const outcome = movePlayer(player, distance, true);
		return updateActivePlayer(state, outcome.player, "awaiting-end-turn", roll, outcome.movement);
	}

	const turns = player.blackHole.turns + 1;
	if (turns >= 3 && player.credits >= BLACK_HOLE_FUEL_COST) {
		const paidPlayer: Player = {
			...player,
			credits: player.credits - BLACK_HOLE_FUEL_COST,
			blackHole: { status: "free" },
		};
		const outcome = movePlayer(paidPlayer, distance, true);
		return updateActivePlayer(state, outcome.player, "awaiting-end-turn", roll, outcome.movement);
	}

	const trappedPlayer: Player = {
		...player,
		blackHole: { status: "trapped", turns },
	};
	return updateActivePlayer(
		state,
		trappedPlayer,
		"awaiting-end-turn",
		roll,
		blockedMovement(player),
	);
}

export function payBlackHoleEscape(state: GameState, source: DiceSource): GameState {
	assertRollPhase(state);
	const player = getActivePlayer(state);
	if (player.blackHole.status !== "trapped") {
		throw new GameActionError("not-trapped", "This commander is not trapped in the Event Horizon.");
	}
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new GameActionError(
			"insufficient-fuel",
			`Escape thruster fuel costs ${BLACK_HOLE_FUEL_COST} CR.`,
		);
	}
	const roll = resolveDice(source);
	const paidPlayer: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		blackHole: { status: "free" },
	};
	const outcome = movePlayer(paidPlayer, totalDice(roll), true);
	return updateActivePlayer(state, outcome.player, "awaiting-end-turn", roll, outcome.movement);
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") {
		throw new GameActionError("invalid-phase", "Roll or escape before ending the turn.");
	}
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		lastRoll: null,
		lastMove: null,
		phase: "awaiting-roll",
	};
}
