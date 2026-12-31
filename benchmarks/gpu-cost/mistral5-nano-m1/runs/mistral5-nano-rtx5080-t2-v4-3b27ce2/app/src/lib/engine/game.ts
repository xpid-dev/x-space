import { BLACK_HOLE_FUEL_COST, BOARD_SIZE, EARTH_GRANT, isWormhole, WORMHOLE_JUMP } from "./board";
import type {
	Dice,
	EscapeReason,
	GameEvent,
	GameState,
	HullClass,
	Player,
	PlayerCount,
	RollResult,
} from "./types";

export const STARTING_CREDITS = 1500;

const HULLS: readonly HullClass[] = ["vanguard", "cassini", "helios", "aegis"];
const LIVERIES = ["#4be1ff", "#ffb84d", "#8f7bff", "#4fe3a5"];

export function createGame(playerCount: PlayerCount): GameState {
	const validCounts: readonly number[] = [2, 3, 4];
	if (!validCounts.includes(playerCount)) {
		throw new RangeError("A mission requires 2, 3, or 4 players");
	}
	const names = ["Vanguard-1", "Cassini-2", "Helios-3", "Aegis-4"];
	return {
		players: Array.from({ length: playerCount }, (_, id) => ({
			id,
			name: names[id] ?? `Pilot-${id + 1}`,
			hull: HULLS[id] ?? "vanguard",
			livery: LIVERIES[id] ?? "#4be1ff",
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		phase: "awaitingRoll",
		pendingDice: null,
	};
}

export function getActivePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Game state has no active player");
	return player;
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((player) => ({ ...player })),
		currentPlayerIndex: state.currentPlayerIndex,
		phase: state.phase,
		pendingDice: state.pendingDice ? { ...state.pendingDice } : null,
	};
}

function rollDie(rng: () => number): number {
	const value = rng();
	if (!Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError("Dice RNG must return a value in [0, 1)");
	}
	return Math.floor(value * 6) + 1;
}

function rollDice(rng: () => number): Dice {
	const first = rollDie(rng);
	const second = rollDie(rng);
	return { first, second, total: first + second, doubles: first === second };
}

function normalPath(start: number, distance: number): number[] {
	return Array.from({ length: distance }, (_, index) => (start + index + 1) % BOARD_SIZE);
}

interface MovementResult {
	path: number[];
	events: GameEvent[];
}

/** Resolve one normal or escape movement. Warp destinations are never re-resolved. */
function resolveMovement(
	state: GameState,
	dice: Dice,
	escapeReason?: EscapeReason,
): MovementResult {
	const player = getActivePlayer(state);
	const start = player.position;
	const path = normalPath(start, dice.total);
	const events: GameEvent[] = [];
	let earthGranted = false;

	const grantEarth = () => {
		if (earthGranted) return;
		player.credits += EARTH_GRANT;
		earthGranted = true;
		events.push({ type: "earth", position: 0, amount: EARTH_GRANT });
	};

	for (const position of path) {
		if (position === 0) grantEarth();
	}

	const landing = path[path.length - 1] ?? start;
	player.position = landing;

	if (isWormhole(landing)) {
		const from = landing;
		const to = from === 7 ? 21 : 7;
		const warpPath = normalPath(from, WORMHOLE_JUMP);
		const passesEarth = warpPath.includes(0);
		if (passesEarth) grantEarth();
		player.position = to;
		events.push({ type: "warp", from, to, passesEarth });
	} else if (landing === 14) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "trap", position: 14 });
	}

	if (escapeReason) {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		events.push({ type: "escape", reason: escapeReason, from: 14, to: player.position });
	}

	return { path, events };
}

function trappedRoll(state: GameState, dice: Dice): RollResult {
	const player = getActivePlayer(state);
	if (dice.doubles) {
		const movement = resolveMovement(state, dice, "doubles");
		state.phase = "awaitingEndTurn";
		state.pendingDice = null;
		return { state, dice, ...movement };
	}

	const turns = player.blackHoleTurns + 1;
	player.blackHoleTurns = turns;
	if (turns < 3) {
		state.phase = "awaitingFuelOrEnd";
		state.pendingDice = dice;
		return {
			state,
			dice,
			path: [],
			events: [{ type: "hold", turns, autoPayFailed: false }],
		};
	}

	// The third failed roll is mandatory auto-pay, not an optional manual
	// purchase. A negative balance is handled by bankruptcy in M2.
	player.credits -= BLACK_HOLE_FUEL_COST;
	const movement = resolveMovement(state, dice, "auto-fuel");
	state.phase = "awaitingEndTurn";
	state.pendingDice = null;
	return { state, dice, ...movement };
}

export function rollDiceAndMove(state: GameState, rng: () => number): RollResult {
	if (state.phase !== "awaitingRoll") {
		throw new Error(`Cannot roll during ${state.phase}`);
	}
	const dice = rollDice(rng);
	const next = cloneState(state);
	next.pendingDice = null;
	if (getActivePlayer(next).inBlackHole) {
		return trappedRoll(next, dice);
	}
	const movement = resolveMovement(next, dice);
	next.phase = "awaitingEndTurn";
	return { state: next, dice, ...movement };
}

export function payFuel(state: GameState): RollResult {
	if (state.phase !== "awaitingFuelOrEnd" || !state.pendingDice) {
		throw new Error("Fuel can only be paid after a failed trapped roll");
	}
	const player = getActivePlayer(state);
	if (!player.inBlackHole) throw new Error("Active player is not trapped");
	if (player.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error("Insufficient credits for thruster fuel");
	}
	const dice = state.pendingDice;
	const next = cloneState(state);
	getActivePlayer(next).credits -= BLACK_HOLE_FUEL_COST;
	const movement = resolveMovement(next, dice, "fuel");
	next.phase = "awaitingEndTurn";
	next.pendingDice = null;
	return { state: next, dice, ...movement };
}

export function endTurn(state: GameState): GameState {
	if (state.phase === "awaitingRoll") {
		throw new Error("Roll dice before ending the turn");
	}
	const next = cloneState(state);
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	next.phase = "awaitingRoll";
	next.pendingDice = null;
	return next;
}
