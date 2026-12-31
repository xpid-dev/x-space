import { BOARD } from "./board";
import type {
	Dice,
	DiceRoller,
	GameState,
	Movement,
	MovementEvent,
	MovementSegment,
	Player,
	RollResult,
} from "./types";
import {
	BLACK_HOLE_FUEL_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	GameRuleError,
	STARTING_CREDITS,
} from "./types";

const MAX_BLACK_HOLE_ATTEMPTS = 3;

const FLEET = [
	{ hull: "vanguard", livery: "#4be1ff" },
	{ hull: "cassini", livery: "#4fe3a5" },
	{ hull: "helios", livery: "#ffb84d" },
	{ hull: "aegis", livery: "#8f7bff" },
] as const;

export function randomDie(): number {
	const values = new Uint32Array(1);
	globalThis.crypto.getRandomValues(values);
	return 1 + ((values[0] ?? 0) % 6);
}

function cloneState(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((player) => ({
			...player,
			status:
				player.status.kind === "black-hole"
					? { kind: "black-hole", turns: player.status.turns }
					: { kind: "active" },
		})),
	};
}

function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new GameRuleError("INVALID_STATE", "The current commander is missing.");
	}
	return player;
}

function validateMissionState(state: GameState): void {
	if (
		state.players.length < 2 ||
		state.players.length > 4 ||
		!Number.isInteger(state.currentPlayerIndex) ||
		state.currentPlayerIndex < 0 ||
		state.currentPlayerIndex >= state.players.length
	) {
		throw new GameRuleError(
			"INVALID_STATE",
			"The mission must have 2–4 seats and a valid current commander.",
		);
	}
}

function requireAwaitingRoll(state: GameState): void {
	if (state.phase !== "awaiting-roll") {
		throw new GameRuleError("INVALID_PHASE", "Finish the current turn before rolling again.");
	}
}

function validateDie(value: number): void {
	if (!Number.isInteger(value) || value < 1 || value > 6) {
		throw new GameRuleError("INVALID_DICE", "Each die must be an integer from 1 to 6.");
	}
}

function pathFrom(start: number, steps: number): number[] {
	return Array.from({ length: steps }, (_, offset) => (start + offset + 1) % BOARD_SIZE);
}

function applyEarth(
	segment: "roll" | "warp",
	path: readonly number[],
	player: Player,
	events: MovementEvent[],
): void {
	for (const position of path) {
		if (position !== 0) continue;
		player.credits += EARTH_GRANT;
		events.push({ kind: "earth", segment, amount: EARTH_GRANT });
	}
}

function resolveMovement(
	state: GameState,
	playerIndex: number,
	dice: Dice,
	start: number,
	initialEvents: MovementEvent[] = [],
): { state: GameState; movement: Movement } {
	const next = cloneState(state);
	const player = next.players[playerIndex];
	if (!player) throw new GameRuleError("INVALID_STATE", "The moving commander is missing.");

	const total = dice[0] + dice[1];
	const rollPath = pathFrom(start, total);
	const rollSegment: MovementSegment = {
		kind: "roll",
		from: start,
		to: rollPath[rollPath.length - 1] ?? start,
		path: rollPath,
	};
	const segments = [rollSegment];
	const events = [...initialEvents];
	player.position = rollSegment.to;
	applyEarth("roll", rollPath, player, events);

	let end = rollSegment.to;
	// A wormhole is resolved once per roll. The destination is never chained.
	if (end === 7 || end === 21) {
		const destination = end === 7 ? 21 : 7;
		const warpPath = pathFrom(end, 14);
		const warpSegment: MovementSegment = {
			kind: "warp",
			from: end,
			to: destination,
			path: warpPath,
		};
		segments.push(warpSegment);
		events.push({ kind: "wormhole", from: end, to: destination });
		player.position = destination;
		applyEarth("warp", warpPath, player, events);
		end = destination;
	}

	if (end === 14) {
		player.status = { kind: "black-hole", turns: 0 };
		events.push({ kind: "black-hole", position: 14 });
	} else if (player.status.kind === "black-hole") {
		player.status = { kind: "active" };
	}
	player.position = end;
	next.phase = "awaiting-end-turn";

	return {
		state: next,
		movement: {
			playerId: player.id,
			start,
			end,
			segments,
			events,
		},
	};
}

function holdInBlackHole(
	state: GameState,
	playerIndex: number,
	initialEvents: MovementEvent[] = [],
): {
	state: GameState;
	movement: Movement;
} {
	const next = cloneState(state);
	const player = next.players[playerIndex];
	if (player?.status.kind !== "black-hole") {
		throw new GameRuleError("INVALID_STATE", "The trapped commander is missing.");
	}
	const turns = Math.min(player.status.turns + 1, MAX_BLACK_HOLE_ATTEMPTS);
	player.status = { kind: "black-hole", turns };
	next.phase = "awaiting-end-turn";
	return {
		state: next,
		movement: {
			playerId: player.id,
			start: 14,
			end: 14,
			segments: [],
			events: [...initialEvents, { kind: "hold", position: 14, turns }],
		},
	};
}

function resolveTrappedRoll(state: GameState, playerIndex: number, dice: Dice): RollResult {
	const player = currentPlayer(state);
	if (player.status.kind !== "black-hole") {
		throw new GameRuleError("INVALID_STATE", "The commander is not trapped.");
	}
	const doubles = dice[0] === dice[1];
	if (doubles) {
		const resolved = resolveMovement(state, playerIndex, dice, 14, [
			{ kind: "release", reason: "doubles" },
		]);
		return { ...resolved, dice, total: dice[0] + dice[1], doubles };
	}

	// The third consecutive failed roll attempts fuel and always resolves the turn.
	// If payment is unaffordable, keep the ship trapped but hand off cleanly rather
	// than leaving the same seat able to roll repeatedly until doubles.
	if (player.status.turns >= MAX_BLACK_HOLE_ATTEMPTS - 1) {
		if (player.credits < BLACK_HOLE_FUEL_COST) {
			const held = holdInBlackHole(state, playerIndex, [
				{
					kind: "fuel-insufficient",
					required: BLACK_HOLE_FUEL_COST,
					available: player.credits,
				},
			]);
			return { ...held, dice, total: dice[0] + dice[1], doubles };
		}
		const paid = cloneState(state);
		const paidPlayer = paid.players[playerIndex];
		if (!paidPlayer) throw new GameRuleError("INVALID_STATE", "The trapped commander is missing.");
		paidPlayer.credits -= BLACK_HOLE_FUEL_COST;
		paidPlayer.status = { kind: "active" };
		const resolved = resolveMovement(paid, playerIndex, dice, 14, [
			{ kind: "fuel", amount: BLACK_HOLE_FUEL_COST },
			{ kind: "release", reason: "automatic" },
		]);
		return { ...resolved, dice, total: dice[0] + dice[1], doubles };
	}

	const held = holdInBlackHole(state, playerIndex);
	return { ...held, dice, total: dice[0] + dice[1], doubles };
}

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new GameRuleError("INVALID_PLAYER_COUNT", "A mission requires between 2 and 4 players.");
	}
	return {
		players: Array.from({ length: playerCount }, (_, index) => {
			const ship = FLEET[index];
			if (!ship) throw new GameRuleError("INVALID_STATE", "Fleet seat is unavailable.");
			return {
				id: `player-${index + 1}`,
				name: `Player ${index + 1}`,
				hull: ship.hull,
				livery: ship.livery,
				credits: STARTING_CREDITS,
				position: 0,
				status: { kind: "active" },
			};
		}),
		currentPlayerIndex: 0,
		round: 1,
		phase: "awaiting-roll",
	};
}

export function rollDiceAndMove(state: GameState, roller: DiceRoller = randomDie): RollResult {
	validateMissionState(state);
	requireAwaitingRoll(state);
	const player = currentPlayer(state);
	const first = roller();
	const second = roller();
	validateDie(first);
	validateDie(second);
	const dice: Dice = [first, second];
	const doubles = first === second;

	if (player.status.kind === "black-hole") {
		return resolveTrappedRoll(state, state.currentPlayerIndex, dice);
	}
	const resolved = resolveMovement(state, state.currentPlayerIndex, dice, player.position);
	return { ...resolved, dice, total: first + second, doubles };
}

export function payBlackHoleFuel(state: GameState): GameState {
	validateMissionState(state);
	requireAwaitingRoll(state);
	const player = currentPlayer(state);
	if (player.status.kind !== "black-hole") {
		throw new GameRuleError("NOT_TRAPPED", "Escape fuel is only available inside the Black Hole.");
	}
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new GameRuleError(
			"INSUFFICIENT_FUEL",
			`Escape fuel costs ${BLACK_HOLE_FUEL_COST} CR; insufficient credits.`,
		);
	}
	const next = cloneState(state);
	const nextPlayer = next.players[state.currentPlayerIndex];
	if (!nextPlayer) throw new GameRuleError("INVALID_STATE", "The trapped commander is missing.");
	nextPlayer.credits -= BLACK_HOLE_FUEL_COST;
	nextPlayer.status = { kind: "active" };
	return next;
}

export function endTurn(state: GameState): GameState {
	validateMissionState(state);
	if (state.phase !== "awaiting-end-turn") {
		throw new GameRuleError("INVALID_PHASE", "Roll and resolve the current turn first.");
	}
	const next = cloneState(state);
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	next.currentPlayerIndex = nextIndex;
	if (nextIndex === 0) next.round += 1;
	next.phase = "awaiting-roll";
	return next;
}

/** Board metadata is re-exported here for consumers that only need game rules. */
export { BOARD };
