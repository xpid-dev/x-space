import {
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	EARTH_GRANT,
	FUEL_COST,
	getSpace,
	isSpaceIndex,
	WARP_DISTANCE,
} from "./board";
import {
	type DiceRoll,
	type DieValue,
	type GameState,
	HULLS,
	type MoveEvent,
	type MoveResult,
	PLAYER_COUNTS,
	type Player,
	type PlayerCount,
	type SpaceIndex,
	type WarpMovement,
} from "./types";

export const STARTING_CREDITS = 1500;

type EscapeMethod = "doubles" | "fuel" | "auto-fuel";

interface MovementOutcome {
	readonly players: readonly Player[];
	readonly path: readonly SpaceIndex[];
	readonly warp: WarpMovement | null;
	readonly landing: SpaceIndex;
	readonly finalPosition: SpaceIndex;
	readonly captured: boolean;
	readonly escaped: boolean;
	readonly fuelPaid: boolean;
	readonly events: readonly MoveEvent[];
}

export function createGame(playerCount: PlayerCount): GameState {
	if (!PLAYER_COUNTS.includes(playerCount)) {
		throw new Error("Player count must be 2, 3, or 4");
	}
	const players = Array.from({ length: playerCount }, (_, id): Player => {
		const hull = HULLS[id];
		if (!hull) throw new Error(`Missing hull for player ${id + 1}`);
		return {
			id,
			name: `${hull.toUpperCase()}-${id + 1}`,
			hull,
			credits: STARTING_CREDITS,
			position: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
	});
	return {
		players,
		currentPlayerIndex: 0,
		round: 1,
		turn: 1,
		phase: "awaiting-roll",
		pendingRoll: null,
	};
}

export function isDieValue(value: unknown): value is DieValue {
	return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

export function isDiceRoll(value: unknown): value is DiceRoll {
	if (typeof value !== "object" || value === null || !("first" in value) || !("second" in value)) {
		return false;
	}
	return isDieValue(value.first) && isDieValue(value.second);
}

function rollDie(rng: () => number): DieValue {
	const sample = rng();
	if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
		throw new Error("Dice RNG must return a value in [0, 1)");
	}
	const value = Math.floor(sample * 6) + 1;
	if (!isDieValue(value)) throw new Error("Dice RNG produced an invalid value");
	return value;
}

function resolveDice(
	injectedDice: DiceRoll | undefined,
	rng: (() => number) | undefined,
): DiceRoll {
	if (injectedDice !== undefined) {
		if (!isDiceRoll(injectedDice)) throw new Error("Invalid dice roll");
		return injectedDice;
	}
	if (!rng) throw new Error("An RNG is required when dice are not injected");
	return { first: rollDie(rng), second: rollDie(rng) };
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Active player does not exist");
	return player;
}

function freePlayer(player: Player, position: SpaceIndex, credits: number): Player {
	return { ...player, position, credits, inBlackHole: false, blackHoleTurns: 0 };
}

function trappedPlayer(player: Player, credits: number, turns: number): Player {
	return { ...player, position: 14, credits, inBlackHole: true, blackHoleTurns: turns };
}

function movementPath(start: SpaceIndex, steps: number): SpaceIndex[] {
	const path: SpaceIndex[] = [];
	for (let step = 1; step <= steps; step += 1) {
		const index = (start + step) % BOARD_SIZE;
		if (!isSpaceIndex(index)) throw new Error("Movement produced an invalid board index");
		path.push(index);
	}
	return path;
}

function earthGrants(path: readonly SpaceIndex[]): number {
	return path.filter((index) => index === 0).length * EARTH_GRANT;
}

function movementOutcome(
	state: GameState,
	playerIndex: number,
	dice: DiceRoll,
	escapeMethod: EscapeMethod | null,
): MovementOutcome {
	const players = [...state.players];
	const original = players[playerIndex];
	if (!original) throw new Error("Active player does not exist");
	const start = original.position;
	let credits = original.credits;
	const events: MoveEvent[] = [];
	let escaped = false;
	let fuelPaid = false;

	if (escapeMethod !== null) {
		escaped = true;
		events.push({ type: "escape", playerId: playerIndex, method: escapeMethod });
		if (escapeMethod !== "doubles") {
			if (credits < FUEL_COST) throw new Error("Insufficient credits for fuel");
			credits -= FUEL_COST;
			fuelPaid = true;
		}
	}

	const total = dice.first + dice.second;
	const path = movementPath(start, total);
	const landing = path[path.length - 1] ?? start;
	const flightGrant = earthGrants(path);
	if (flightGrant > 0) {
		credits += flightGrant;
		events.push({ type: "earth", playerId: playerIndex, amount: flightGrant, source: "flight" });
	}

	let finalPosition = landing;
	let warp: WarpMovement | null = null;
	const landingSpace = getSpace(landing);
	if (
		landingSpace.kind === "corner" &&
		landingSpace.corner === "wormhole" &&
		landingSpace.pairedIndex !== null
	) {
		const to = landingSpace.pairedIndex;
		const warpPath = movementPath(landing, WARP_DISTANCE);
		if (warpPath[warpPath.length - 1] !== to) throw new Error("Wormhole pairing is inconsistent");
		const warpGrant = earthGrants(warpPath);
		if (warpGrant > 0) {
			credits += warpGrant;
			events.push({ type: "earth", playerId: playerIndex, amount: warpGrant, source: "warp" });
		}
		warp = { from: landing, to, path: warpPath };
		finalPosition = to;
		events.push({ type: "warp", playerId: playerIndex, from: landing, to });
	}

	const captured = finalPosition === 14;
	const player = captured
		? trappedPlayer(original, credits, 0)
		: freePlayer(original, finalPosition, credits);
	players[playerIndex] = player;
	if (captured) events.push({ type: "capture", playerId: playerIndex, position: 14 });

	return {
		players,
		path,
		warp,
		landing,
		finalPosition,
		captured,
		escaped,
		fuelPaid,
		events,
	};
}

function resultFromMovement(
	state: GameState,
	dice: DiceRoll,
	outcome: MovementOutcome,
): MoveResult {
	const nextState: GameState = {
		...state,
		players: outcome.players,
		phase: "awaiting-end-turn",
		pendingRoll: dice,
	};
	return {
		state: nextState,
		dice,
		path: outcome.path,
		warp: outcome.warp,
		landing: outcome.landing,
		finalPosition: outcome.finalPosition,
		captured: outcome.captured,
		escaped: outcome.escaped,
		fuelPaid: outcome.fuelPaid,
		events: outcome.events,
	};
}

function holdInBlackHole(state: GameState, dice: DiceRoll, turns: number): MoveResult {
	const playerIndex = state.currentPlayerIndex;
	const player = activePlayer(state);
	const players = [...state.players];
	players[playerIndex] = trappedPlayer(player, player.credits, turns);
	const phase = turns >= BLACK_HOLE_MAX_TURNS ? "awaiting-end-turn" : "black-hole-choice";
	const nextState: GameState = { ...state, players, phase, pendingRoll: dice };
	return {
		state: nextState,
		dice,
		path: [],
		warp: null,
		landing: 14,
		finalPosition: 14,
		captured: false,
		escaped: false,
		fuelPaid: false,
		events: [{ type: "hold", playerId: playerIndex, position: 14, turns }],
	};
}

export function rollDiceAndMove(
	state: GameState,
	injectedDice?: DiceRoll,
	rng?: () => number,
): MoveResult {
	if (state.phase !== "awaiting-roll")
		throw new Error("Dice can only be rolled while awaiting a roll");
	const dice = resolveDice(injectedDice, rng);
	const playerIndex = state.currentPlayerIndex;
	const player = activePlayer(state);

	if (!player.inBlackHole) {
		return resultFromMovement(state, dice, movementOutcome(state, playerIndex, dice, null));
	}

	if (dice.first === dice.second) {
		return resultFromMovement(state, dice, movementOutcome(state, playerIndex, dice, "doubles"));
	}

	const turns = Math.min(BLACK_HOLE_MAX_TURNS, player.blackHoleTurns + 1);
	if (turns >= BLACK_HOLE_MAX_TURNS && player.credits >= FUEL_COST) {
		return resultFromMovement(state, dice, movementOutcome(state, playerIndex, dice, "auto-fuel"));
	}
	return holdInBlackHole(state, dice, turns);
}

export function payFuelToEscape(state: GameState): MoveResult {
	if (state.phase !== "black-hole-choice") throw new Error("Fuel escape is not available");
	const player = activePlayer(state);
	if (!player.inBlackHole) throw new Error("Active player is not trapped");
	if (player.credits < FUEL_COST) throw new Error("Insufficient credits for fuel");
	return resultFromMovement(
		state,
		state.pendingRoll,
		movementOutcome(state, state.currentPlayerIndex, state.pendingRoll, "fuel"),
	);
}

export function endTurn(state: GameState): GameState {
	if (state.phase === "awaiting-roll") throw new Error("Roll dice before ending the turn");
	const nextPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextPlayerIndex,
		round: nextPlayerIndex === 0 ? state.round + 1 : state.round,
		turn: state.turn + 1,
		phase: "awaiting-roll",
		pendingRoll: null,
	};
}
