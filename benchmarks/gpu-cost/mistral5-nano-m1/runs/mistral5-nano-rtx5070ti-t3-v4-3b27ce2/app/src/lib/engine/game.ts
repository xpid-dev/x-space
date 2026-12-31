import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	getSpace,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./board";
import {
	type Dice,
	FLEET_BLUEPRINTS,
	type GameState,
	type MovementReceipt,
	type Player,
	type PlayerCount,
	type WarpReceipt,
} from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
export const BLACK_HOLE_AUTO_PAY_TURN = 3;

export type DiceSource = Dice | (() => Dice);
type CompletedEscape = "none" | "doubles" | "paid" | "auto-paid";

interface MovementOptions {
	readonly escape: CompletedEscape;
	readonly trappedRoll?: boolean;
}

export function isValidDice(value: unknown): value is Dice {
	if (!Array.isArray(value) || value.length !== 2) return false;
	const first: unknown = value[0];
	const second: unknown = value[1];
	return (
		typeof first === "number" &&
		typeof second === "number" &&
		Number.isInteger(first) &&
		Number.isInteger(second) &&
		first >= 1 &&
		first <= 6 &&
		second >= 1 &&
		second <= 6
	);
}

function randomDie(): number {
	const buffer = new Uint32Array(1);
	globalThis.crypto.getRandomValues(buffer);
	const value: number | undefined = buffer[0];
	if (value === undefined) throw new Error("Secure random source returned no value.");
	return Math.floor((value / 0x100000000) * 6) + 1;
}

function defaultDice(): Dice {
	return [randomDie(), randomDie()];
}

function resolveDice(source: DiceSource): Dice {
	const candidate: unknown = typeof source === "function" ? source() : source;
	if (!isValidDice(candidate)) {
		throw new RangeError("Dice must contain two integers from 1 to 6.");
	}
	return [candidate[0], candidate[1]];
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("The active player is not configured.");
	return player;
}

function replacePlayer(state: GameState, playerIndex: number, player: Player): readonly Player[] {
	return state.players.map((candidate, index) => (index === playerIndex ? player : candidate));
}

function stepPath(from: number, steps: number): readonly number[] {
	getSpace(from);
	if (!Number.isInteger(steps) || steps < 0)
		throw new RangeError("Movement steps must be non-negative.");
	return Array.from({ length: steps }, (_, index) => (from + index + 1) % BOARD_SIZE);
}

function pathEnd(path: readonly number[], fallback: number): number {
	return path[path.length - 1] ?? fallback;
}

function warpAt(index: number): { from: number; to: number } | null {
	if (index === WORMHOLE_ALPHA_INDEX) {
		return { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX };
	}
	if (index === WORMHOLE_BETA_INDEX) {
		return { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX };
	}
	return null;
}

function resolveMovement(
	state: GameState,
	playerIndex: number,
	dice: Dice,
	options: MovementOptions,
): GameState {
	const player = activePlayer(state);
	const total = dice[0] + dice[1];
	const from = player.position;
	const path = stepPath(from, total);
	const landing = pathEnd(path, from);
	const warpAtLanding = warpAt(landing);
	const warpPath = warpAtLanding ? stepPath(warpAtLanding.from, WORMHOLE_DISTANCE) : [];
	const warp: WarpReceipt | null = warpAtLanding ? { ...warpAtLanding, path: warpPath } : null;
	const destination = warp ? warp.to : landing;
	const crossesEarth = path.includes(EARTH_INDEX) || warpPath.includes(EARTH_INDEX);
	const earthGrant = crossesEarth ? EARTH_GRANT : 0;
	const fuelSpent = options.escape === "paid" || options.escape === "auto-paid" ? FUEL_COST : 0;
	const credits = player.credits + earthGrant - fuelSpent;
	if (credits < 0) throw new RangeError("Movement cannot create negative credits.");
	const captured = warp === null && landing === BLACK_HOLE_INDEX;
	const receipt: MovementReceipt = {
		playerId: player.id,
		from,
		to: destination,
		dice,
		path,
		warp,
		earthGrant,
		fuelSpent,
		captured,
		blackHoleRoll: options.trappedRoll === true,
		escape: options.escape,
	};
	const nextPlayer: Player = {
		...player,
		position: destination,
		credits,
		inBlackHole: captured,
		blackHoleTurns: 0,
	};
	return {
		...state,
		players: replacePlayer(state, playerIndex, nextPlayer),
		phase: "awaiting-end-turn",
		lastRoll: dice,
		pendingRoll: null,
		lastMovement: receipt,
	};
}

function rollTrapped(state: GameState, playerIndex: number, dice: Dice): GameState {
	const player = activePlayer(state);
	if (!player.inBlackHole || player.position !== BLACK_HOLE_INDEX) {
		throw new Error("A trapped player must be at the Black Hole.");
	}
	if (dice[0] === dice[1]) {
		return resolveMovement(state, playerIndex, dice, { escape: "doubles", trappedRoll: true });
	}
	const blackHoleTurns = player.blackHoleTurns + 1;
	const canPay = player.credits >= FUEL_COST;
	if (blackHoleTurns >= BLACK_HOLE_AUTO_PAY_TURN && canPay) {
		return resolveMovement(state, playerIndex, dice, { escape: "auto-paid", trappedRoll: true });
	}
	const canChoosePayment = blackHoleTurns < BLACK_HOLE_AUTO_PAY_TURN && canPay;
	const receipt: MovementReceipt = {
		playerId: player.id,
		from: player.position,
		to: player.position,
		dice,
		path: [],
		warp: null,
		earthGrant: 0,
		fuelSpent: 0,
		captured: false,
		blackHoleRoll: true,
		escape: canChoosePayment ? "pending" : "insufficient",
	};
	const nextPlayer: Player = { ...player, blackHoleTurns };
	return {
		...state,
		players: replacePlayer(state, playerIndex, nextPlayer),
		phase: canChoosePayment ? "black-hole-choice" : "awaiting-end-turn",
		lastRoll: dice,
		pendingRoll: canChoosePayment ? dice : null,
		lastMovement: receipt,
	};
}

export function createGame(playerCount: PlayerCount): GameState {
	const count = Number(playerCount);
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError("A mission requires 2, 3, or 4 players.");
	}
	const players = Array.from({ length: count }, (_, id): Player => {
		const blueprint = FLEET_BLUEPRINTS[id];
		if (!blueprint) throw new RangeError(`Fleet seat ${id} is not configured.`);
		return {
			id,
			callsign: blueprint.callsign,
			hull: blueprint.hull,
			livery: blueprint.livery,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
	});
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		phase: "awaiting-roll",
		lastRoll: null,
		pendingRoll: null,
		lastMovement: null,
	};
}

export function rollDiceAndMove(state: GameState, source: DiceSource = defaultDice): GameState {
	if (state.phase !== "awaiting-roll") {
		throw new Error("Roll is only available while awaiting a roll.");
	}
	const playerIndex = state.currentPlayerIndex;
	const player = activePlayer(state);
	const dice = resolveDice(source);
	return player.inBlackHole
		? rollTrapped(state, playerIndex, dice)
		: resolveMovement(state, playerIndex, dice, { escape: "none" });
}

export function payBlackHoleEscape(state: GameState): GameState {
	if (state.phase !== "black-hole-choice") {
		throw new Error("There is no pending Black Hole fuel payment.");
	}
	const player = activePlayer(state);
	const dice = state.pendingRoll;
	if (!player.inBlackHole || !dice) throw new Error("The Black Hole choice is incomplete.");
	if (player.credits < FUEL_COST) throw new RangeError("Insufficient credits for fuel.");
	return resolveMovement(state, state.currentPlayerIndex, dice, {
		escape: "paid",
		trappedRoll: true,
	});
}

export function endTurn(state: GameState): GameState {
	if (state.phase === "awaiting-roll") {
		throw new Error("Cannot end a turn before rolling.");
	}
	const decliningEscape = state.phase === "black-hole-choice";
	const currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	const lastMovement =
		decliningEscape && state.lastMovement
			? { ...state.lastMovement, escape: "declined" as const }
			: state.lastMovement;
	return {
		...state,
		currentPlayerIndex,
		round: currentPlayerIndex === 0 ? state.round + 1 : state.round,
		phase: "awaiting-roll",
		pendingRoll: null,
		lastMovement,
	};
}
