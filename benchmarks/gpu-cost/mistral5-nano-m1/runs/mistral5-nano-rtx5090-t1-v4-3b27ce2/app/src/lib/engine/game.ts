import { BOARD_SIZE, getSpace } from "./board";
import type {
	DiceResult,
	GameState,
	HullKind,
	MoveRecord,
	Player,
	PlayerCount,
	TurnPhase,
} from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_ALPHA_INDEX = 7;
export const WORMHOLE_BETA_INDEX = 21;
export const DEFAULT_RNG_SEED = 0x6d2b79f5;

const HULLS: readonly HullKind[] = ["vanguard", "cassini", "helios", "aegis"];
const CALLSIGNS = ["VANGUARD-1", "CASSINI-2", "HELIOS-3", "AEGIS-4"];
const LIVERY = ["#4be1ff", "#8f7bff", "#ffb84d", "#4fe3a5"];

interface MovementResult {
	player: Player;
	normalPath: readonly number[];
	warpPath: readonly number[];
	landingIndex: number;
	finalPosition: number;
	earthGranted: boolean;
	warp: { from: number; to: number } | null;
	captured: boolean;
	escape: MoveRecord["escape"];
}

export function createGame(playerCount: PlayerCount, seed?: number): GameState;
export function createGame(playerCount: number, seed = DEFAULT_RNG_SEED): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError("A mission requires 2, 3, or 4 players");
	}
	validateSeed(seed);
	const players: Player[] = Array.from({ length: playerCount }, (_, index) => ({
		id: `player-${index + 1}`,
		callsign: CALLSIGNS[index] ?? `PILOT-${index + 1}`,
		hull: HULLS[index] ?? "vanguard",
		color: LIVERY[index] ?? "#4be1ff",
		position: 0,
		credits: STARTING_CREDITS,
		status: { kind: "active" },
	}));
	return {
		players,
		currentPlayerIndex: 0,
		turnPhase: { kind: "ready" },
		lastRoll: null,
		lastMove: null,
		rngState: seed,
	};
}

/** Return every tile crossed after start, including the landing tile. */
export function getMovementPath(start: number, steps: number): number[] {
	getSpace(start);
	if (!Number.isInteger(steps) || steps < 0) {
		throw new RangeError("Movement steps must be a non-negative integer");
	}
	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((start + step) % BOARD_SIZE);
	}
	return path;
}

/**
 * Roll with the serializable PRNG state when no callback is supplied. The
 * browser supplies the initial seed; subsequent rolls remain pure and repeat-
 * able for a given state.
 */
export function rollDiceAndMove(state: GameState, rng?: () => number): GameState {
	if (rng !== undefined) {
		if (typeof rng !== "function") throw new TypeError("An RNG function is required");
		return rollDiceAndMoveWithDice(state, readDice(rng));
	}
	const random = readSeededDice(state.rngState);
	return rollDiceAndMoveWithDice({ ...state, rngState: random.nextState }, random.dice);
}

/** Deterministic entry point used by tests and the narrow browser fixture seam. */
export function rollDiceAndMoveWithDice(state: GameState, dice: DiceResult): GameState {
	validateDice(dice);
	assertReady(state);
	const player = activePlayer(state);

	if (player.status.kind === "black-hole") {
		if (dice.doubles) {
			const released: Player = { ...player, status: { kind: "active" } };
			return settleMovement(state, movePlayer(released, dice.total, "doubles"), dice, "doubles");
		}

		const failedRolls = Math.min(3, player.status.failedRolls + 1);
		const trapped: Player = { ...player, status: { kind: "black-hole", failedRolls } };
		if (failedRolls >= 3 && trapped.credits >= FUEL_COST) {
			const paid: Player = {
				...trapped,
				credits: trapped.credits - FUEL_COST,
				status: { kind: "active" },
			};
			return settleMovement(state, movePlayer(paid, dice.total, "auto"), dice, "auto");
		}

		const outcome = failedRolls >= 3 ? "insufficient-funds" : "escape-pending";
		const players = replacePlayer(state, trapped);
		return {
			...state,
			players,
			turnPhase: { kind: "black-hole", outcome },
			lastRoll: dice,
			lastMove: emptyMove(trapped, dice),
		};
	}

	return settleMovement(state, movePlayer(player, dice.total, "none"), dice, "none");
}

/**
 * Pay for a non-double escape using the roll already shown in the HUD.
 * Insufficient funds is a recoverable trapped outcome, not a bankruptcy event.
 */
export function payFuelEscape(state: GameState): GameState {
	const player = activePlayer(state);
	if (player.status.kind !== "black-hole") {
		throw new Error("Only a trapped commander can burn escape fuel");
	}
	if (
		state.turnPhase.kind !== "black-hole" ||
		(state.turnPhase.outcome !== "escape-pending" &&
			state.turnPhase.outcome !== "insufficient-funds")
	) {
		throw new Error("No escape is pending");
	}
	const roll = state.lastRoll;
	if (!roll || roll.doubles) throw new Error("A non-double roll is required for a paid escape");
	if (player.credits < FUEL_COST) {
		return {
			...state,
			turnPhase: { kind: "black-hole", outcome: "insufficient-funds" },
		};
	}
	const paid: Player = {
		...player,
		credits: player.credits - FUEL_COST,
		status: { kind: "active" },
	};
	return settleMovement(state, movePlayer(paid, roll.total, "paid"), roll, "paid");
}

export function endTurn(state: GameState): GameState {
	activePlayer(state);
	if (state.turnPhase.kind === "ready") throw new Error("Roll before ending the turn");
	const currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex,
		turnPhase: { kind: "ready" },
		lastRoll: null,
		lastMove: null,
	};
}

function readDice(rng: () => number): DiceResult {
	return makeDice(readDie(rng), readDie(rng));
}

function validateSeed(seed: number): void {
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
		throw new RangeError("RNG seed must be an unsigned 32-bit integer");
	}
}

function readSeededDice(seed: number): { dice: DiceResult; nextState: number } {
	validateSeed(seed);
	let nextState = seed;
	const readSeededDie = (): number => {
		nextState = (Math.imul(nextState, 1664525) + 1013904223) >>> 0;
		return Math.floor((nextState / 0x100000000) * 6) + 1;
	};
	return { dice: makeDice(readSeededDie(), readSeededDie()), nextState };
}

function readDie(rng: () => number): number {
	const value = rng();
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError("RNG values must be finite numbers in [0, 1)");
	}
	return Math.floor(value * 6) + 1;
}

function makeDice(first: number, second: number): DiceResult {
	return { first, second, total: first + second, doubles: first === second };
}

function validateDice(dice: DiceResult): void {
	if (
		!Number.isInteger(dice.first) ||
		!Number.isInteger(dice.second) ||
		dice.first < 1 ||
		dice.first > 6 ||
		dice.second < 1 ||
		dice.second > 6 ||
		dice.total !== dice.first + dice.second ||
		dice.doubles !== (dice.first === dice.second)
	) {
		throw new RangeError("Invalid dice result");
	}
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Invalid current player");
	getSpace(player.position);
	return player;
}

function assertReady(state: GameState): void {
	if (state.turnPhase.kind !== "ready") throw new Error("The turn is already resolving");
}

function replacePlayer(state: GameState, player: Player): Player[] {
	const players = [...state.players];
	players[state.currentPlayerIndex] = player;
	return players;
}

function movePlayer(
	player: Player,
	total: number,
	escapeKind: MoveRecord["escape"],
): MovementResult {
	const normalPath = getMovementPath(player.position, total);
	const landingIndex = normalPath[normalPath.length - 1] ?? player.position;
	let position = landingIndex;
	let credits = player.credits;
	let status = player.status;
	let warpPath: number[] = [];
	let warp: { from: number; to: number } | null = null;
	let captured = false;

	if (normalPath.includes(0)) credits += EARTH_GRANT;
	if (landingIndex === BLACK_HOLE_INDEX) {
		status = { kind: "black-hole", failedRolls: 0 };
		captured = true;
	} else if (landingIndex === WORMHOLE_ALPHA_INDEX || landingIndex === WORMHOLE_BETA_INDEX) {
		const to = landingIndex === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		warpPath = getMovementPath(landingIndex, 14);
		position = to;
		warp = { from: landingIndex, to };
		if (warpPath.includes(0) && !normalPath.includes(0)) credits += EARTH_GRANT;
	}

	return {
		player: { ...player, position, credits, status },
		normalPath,
		warpPath,
		landingIndex,
		finalPosition: position,
		earthGranted: normalPath.includes(0) || warpPath.includes(0),
		warp,
		captured,
		escape: escapeKind,
	} satisfies MovementResult;
}

function settleMovement(
	state: GameState,
	movement: MovementResult,
	dice: DiceResult,
	escapeKind: MoveRecord["escape"],
): GameState {
	const turnPhase: TurnPhase = movement.captured
		? { kind: "black-hole", outcome: "trapped" }
		: { kind: "awaiting-end" };
	const record: MoveRecord = {
		playerId: movement.player.id,
		dice,
		normalPath: movement.normalPath,
		warpPath: movement.warpPath,
		landingIndex: movement.landingIndex,
		finalPosition: movement.finalPosition,
		earthGranted: movement.earthGranted,
		warp: movement.warp,
		captured: movement.captured,
		escape: escapeKind,
	};
	return {
		...state,
		players: replacePlayer(state, movement.player),
		turnPhase,
		lastRoll: dice,
		lastMove: record,
	};
}

function emptyMove(player: Player, dice: DiceResult): MoveRecord {
	return {
		playerId: player.id,
		dice,
		normalPath: [],
		warpPath: [],
		landingIndex: player.position,
		finalPosition: player.position,
		earthGranted: false,
		warp: null,
		// A failed trapped roll is still a Black Hole outcome, not a new
		// acquisition. The empty path prevents a second capture animation.
		captured: true,
		escape: "none",
	};
}
