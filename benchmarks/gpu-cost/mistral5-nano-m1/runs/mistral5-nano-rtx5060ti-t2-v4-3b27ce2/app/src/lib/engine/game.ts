import { randomDieValue } from "../random";
import { spaceAt } from "./board";
import type {
	DiceInput,
	DiceRoll,
	EscapeMethod,
	GameState,
	HullClass,
	MovementReceipt,
	MovementStep,
	Player,
	SpaceIndex,
	WarpReceipt,
} from "./types";
import { BLACK_HOLE_FUEL, BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS } from "./types";

export { BLACK_HOLE_FUEL, BOARD_SIZE, EARTH_GRANT, STARTING_CREDITS };

export const HULLS: readonly HullClass[] = ["vanguard", "cassini", "helios", "aegis"];
export const PLAYER_COLORS = ["#4be1ff", "#ffb84d", "#8f7bff", "#4fe3a5"] as const;

function required<T>(value: T | undefined, message: string): T {
	if (value === undefined) throw new Error(message);
	return value;
}

function assertState(state: GameState): void {
	if (!Array.isArray(state.players) || state.players.length < 2 || state.players.length > 4) {
		throw new Error("A game requires two to four players");
	}
	if (
		!Number.isInteger(state.currentPlayerIndex) ||
		state.currentPlayerIndex < 0 ||
		state.currentPlayerIndex >= state.players.length
	) {
		throw new Error("Invalid current player");
	}
	const phase: string = state.phase;
	if (phase !== "ready" && phase !== "awaiting-end" && phase !== "awaiting-escape") {
		throw new Error("Invalid turn phase");
	}
	if (state.phase === "awaiting-escape" && !state.pendingRoll) {
		throw new Error("A trapped turn requires a pending roll");
	}
	const ids = new Set<number>();
	for (const player of state.players) {
		if (!Number.isInteger(player.id) || ids.has(player.id)) throw new Error("Invalid player id");
		ids.add(player.id);
		if (
			!Number.isInteger(player.position) ||
			player.position < 0 ||
			player.position >= BOARD_SIZE
		) {
			throw new Error(`Invalid player position: ${player.position}`);
		}
		if (!Number.isFinite(player.credits) || player.credits < 0) {
			throw new Error("Credits cannot be negative");
		}
		if (!Number.isInteger(player.blackHoleTurns) || player.blackHoleTurns < 0) {
			throw new Error("Invalid Black Hole counter");
		}
	}
}

function clonePlayers(players: readonly Player[]): Player[] {
	return players.map((player) => ({ ...player }));
}

function isDiceTuple(input: DiceInput): input is readonly [number, number] {
	return Array.isArray(input);
}

function rollDie(rng: () => number): number {
	const value = rng();
	if (!Number.isFinite(value) || value < 0 || value >= 1) {
		throw new Error("The dice RNG must return a value in [0, 1)");
	}
	return Math.floor(value * 6) + 1;
}

function validateDie(value: number): number {
	if (!Number.isInteger(value) || value < 1 || value > 6) {
		throw new Error(`Invalid die value: ${value}`);
	}
	return value;
}

function normalizeDice(input: DiceInput | undefined, rng: () => number): DiceRoll {
	let first: number;
	let second: number;
	if (!input) {
		first = rollDie(rng);
		second = rollDie(rng);
	} else if (isDiceTuple(input)) {
		[first, second] = input;
	} else {
		first = input.first;
		second = input.second;
	}
	first = validateDie(first);
	second = validateDie(second);
	return { first, second, total: first + second, doubles: first === second };
}

function emptyReceipt(
	player: Player,
	roll: DiceRoll,
	escapeMethod: EscapeMethod | "none",
): MovementReceipt {
	return {
		playerId: player.id,
		dice: { ...roll },
		start: player.position,
		end: player.position,
		path: [],
		steps: [],
		events: [],
		warp: null,
		capture: false,
		escapeMethod,
	};
}

interface MoveResult {
	players: Player[];
	receipt: MovementReceipt;
}

function movePlayer(
	players: Player[],
	playerIndex: number,
	roll: DiceRoll,
	escapeMethod: EscapeMethod | "none",
): MoveResult {
	const original = required(players[playerIndex], "Missing active player");
	const start = original.position;
	let position = start;
	let credits = original.credits;
	const receipt = emptyReceipt(original, roll, escapeMethod);
	receipt.events = [];

	for (let stepIndex = 0; stepIndex < roll.total; stepIndex += 1) {
		const from = position;
		position = (position + 1) % BOARD_SIZE;
		const step: MovementStep = { from, to: position };
		receipt.steps.push(step);
		receipt.path.push(position);
		receipt.events.push({ type: "step", from, to: position, stepIndex });
		if (position === 0) {
			credits += EARTH_GRANT;
			receipt.events.push({ type: "earth", amount: EARTH_GRANT, stepIndex, duringWarp: false });
		}
	}

	const landing = spaceAt(position);
	let warp: (WarpReceipt & { credits: number }) | null = null;
	let capture = false;
	if (landing.kind === "corner" && landing.mechanic === "wormhole-alpha") {
		warp = makeWarp(position, 21, () => credits);
		credits = warp.credits;
	} else if (landing.kind === "corner" && landing.mechanic === "wormhole-beta") {
		warp = makeWarp(position, 7, () => credits);
		credits = warp.credits;
	} else if (landing.kind === "corner" && landing.mechanic === "black-hole") {
		capture = true;
		receipt.events.push({ type: "black-hole", position });
	}

	if (warp) {
		receipt.warp = {
			from: warp.from,
			to: warp.to,
			path: warp.path,
			earthCrossed: warp.earthCrossed,
		};
		receipt.events.push({ type: "warp", from: warp.from, to: warp.to });
		if (warp.earthCrossed) {
			receipt.events.push({
				type: "earth",
				amount: EARTH_GRANT,
				stepIndex: receipt.path.length,
				duringWarp: true,
			});
		}
		position = warp.to;
	}

	if (escapeMethod !== "none") {
		receipt.events.unshift({ type: "escape", method: escapeMethod, from: start, to: position });
	}
	receipt.end = position;
	receipt.capture = capture;
	players[playerIndex] = {
		...original,
		position,
		credits,
		inBlackHole: capture,
		blackHoleTurns: 0,
	};
	return { players, receipt };
}

/** Build the fourteen-step traversal used only for warp payouts and receipt telemetry. */
function makeWarp(
	from: SpaceIndex,
	to: SpaceIndex,
	getCredits: () => number,
): WarpReceipt & { credits: number } {
	const path: SpaceIndex[] = [];
	let position = from;
	let earthCrossed = false;
	let credits = getCredits();
	for (let step = 0; step < 14; step += 1) {
		position = (position + 1) % BOARD_SIZE;
		path.push(position);
		if (position === 0) {
			earthCrossed = true;
			credits += EARTH_GRANT;
		}
	}
	if (position !== to) throw new Error("Wormhole destination invariant failed");
	return { from, to, path, earthCrossed, credits };
}

function awaitingEnd(state: GameState, result: MoveResult, roll: DiceRoll): GameState {
	return {
		...state,
		players: result.players,
		phase: "awaiting-end",
		pendingRoll: null,
		lastRoll: { ...roll },
		receipt: result.receipt,
	};
}

export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error("Player count must be 2, 3, or 4");
	}
	const players = Array.from(
		{ length: playerCount },
		(_, index): Player => ({
			id: index + 1,
			name: `Player ${index + 1}`,
			hull: required(HULLS[index], "Missing hull class"),
			color: required(PLAYER_COLORS[index], "Missing player color"),
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
	);
	return {
		players,
		currentPlayerIndex: 0,
		phase: "ready",
		pendingRoll: null,
		lastRoll: null,
		receipt: null,
	};
}

export function rollDiceAndMove(
	state: GameState,
	dice?: DiceInput,
	rng: () => number = randomDieValue,
): GameState {
	assertState(state);
	if (state.phase !== "ready") throw new Error("Finish the current turn before rolling again");
	const roll = normalizeDice(dice, rng);
	const players = clonePlayers(state.players);
	const playerIndex = state.currentPlayerIndex;
	const player = required(players[playerIndex], "Missing active player");

	if (player.inBlackHole) {
		if (roll.doubles) {
			players[playerIndex] = { ...player, inBlackHole: false, blackHoleTurns: 0 };
			return awaitingEnd(state, movePlayer(players, playerIndex, roll, "doubles"), roll);
		}

		const turns = player.blackHoleTurns + 1;
		const trapped = { ...player, blackHoleTurns: turns };
		players[playerIndex] = trapped;
		if (turns >= 3 && trapped.credits >= BLACK_HOLE_FUEL) {
			players[playerIndex] = {
				...trapped,
				credits: trapped.credits - BLACK_HOLE_FUEL,
				inBlackHole: false,
				blackHoleTurns: 0,
			};
			return awaitingEnd(state, movePlayer(players, playerIndex, roll, "auto-fuel"), roll);
		}

		const receipt = emptyReceipt(trapped, roll, "none");
		receipt.events.push({ type: "hold", position: trapped.position, turns });
		return {
			...state,
			players,
			phase: "awaiting-escape",
			pendingRoll: { ...roll },
			lastRoll: { ...roll },
			receipt,
		};
	}

	return awaitingEnd(state, movePlayer(players, playerIndex, roll, "none"), roll);
}

export function payBlackHoleEscape(state: GameState): GameState {
	assertState(state);
	if (state.phase !== "awaiting-escape" || !state.pendingRoll) {
		throw new Error("Roll a trapped turn before paying escape fuel");
	}
	const playerIndex = state.currentPlayerIndex;
	const player = required(state.players[playerIndex], "Missing trapped player");
	if (!player.inBlackHole) throw new Error("Player is not trapped");
	if (player.credits < BLACK_HOLE_FUEL) throw new Error("Insufficient credits for escape fuel");
	const roll = state.pendingRoll;
	const players = clonePlayers(state.players);
	players[playerIndex] = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return awaitingEnd(state, movePlayer(players, playerIndex, roll, "fuel"), roll);
}

export function endTurn(state: GameState): GameState {
	assertState(state);
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		phase: "ready",
		pendingRoll: null,
	};
}
