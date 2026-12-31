import type {
	Dice,
	DiceInput,
	DieFace,
	GameEvent,
	GameState,
	HullId,
	LiveryId,
	MovementResult,
	Player,
} from "./types";
import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	FUEL_COST,
	STARTING_CREDITS,
	WARP_DISTANCE,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

const HULLS: readonly { hull: HullId; livery: LiveryId; name: string }[] = [
	{ hull: "vanguard", livery: "ion", name: "Vanguard-1" },
	{ hull: "cassini", livery: "amber", name: "Cassini-2" },
	{ hull: "helios", livery: "violet", name: "Helios-3" },
	{ hull: "aegis", livery: "mint", name: "Aegis-4" },
];

function isDieFace(value: number): value is DieFace {
	return Number.isInteger(value) && value >= 1 && value <= 6;
}

export function makeDice(first: number, second: number): Dice {
	if (!isDieFace(first) || !isDieFace(second)) {
		throw new RangeError(`Dice faces must be integers from 1 to 6: ${first}, ${second}`);
	}
	return {
		first,
		second,
		total: first + second,
		doubles: first === second,
	};
}

function normalizeDice(input: DiceInput): Dice {
	return makeDice(input.first, input.second);
}

function createPlayer(index: number): Player {
	const identity = HULLS[index];
	if (!identity) throw new RangeError(`Invalid fleet seat: ${index}`);
	return {
		id: `player-${index + 1}`,
		name: identity.name,
		hull: identity.hull,
		livery: identity.livery,
		credits: STARTING_CREDITS,
		position: 0,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
}

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError("A mission requires 2, 3, or 4 players");
	}
	return {
		players: Array.from({ length: playerCount }, (_, index) => createPlayer(index)),
		currentPlayerIndex: 0,
		round: 1,
		phase: "awaitingRoll",
		pendingRoll: null,
		log: [`Mission launch · ${playerCount} fleet seats configured`],
	};
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Game state has no active player");
	return player;
}

function appendLog(state: GameState, entries: readonly string[]): readonly string[] {
	return [...state.log, ...entries].slice(-40);
}

function advance(position: number, steps: number): { position: number; path: number[] } {
	if (!Number.isInteger(steps) || steps < 0) throw new RangeError("Invalid movement distance");
	return {
		position: (position + steps) % BOARD_SIZE,
		path: Array.from({ length: steps }, (_, index) => (position + index + 1) % BOARD_SIZE),
	};
}

function earthEvents(player: Player, path: readonly number[]): GameEvent[] {
	return path
		.filter((position) => position === 0)
		.map(() => ({ type: "earth-grant", playerId: player.id, amount: EARTH_GRANT }));
}

interface MovementCalculation {
	player: Player;
	path: readonly number[];
	warpPath: readonly number[];
	events: readonly GameEvent[];
}

/**
 * Resolve one ordinary movement and at most one wormhole. Passing a corner never
 * triggers it: only the ordinary landing sector can open a wormhole or capture.
 */
function calculateMovement(
	player: Player,
	steps: number,
	escapeMethod?: "doubles" | "fuel",
): MovementCalculation {
	let working: Player = player;
	const events: GameEvent[] = [];
	if (escapeMethod) {
		working = { ...working, inBlackHole: false, blackHoleTurns: 0 };
		events.push({ type: "black-hole-escape", playerId: player.id, method: escapeMethod });
	}

	const ordinary = advance(working.position, steps);
	working = { ...working, position: ordinary.position };
	const ordinaryGrants = earthEvents(working, ordinary.path);
	events.push(...ordinaryGrants);
	working = {
		...working,
		credits: working.credits + ordinaryGrants.length * EARTH_GRANT,
	};
	let warpPath: readonly number[] = [];

	if (ordinary.position === WORMHOLE_ALPHA_INDEX || ordinary.position === WORMHOLE_BETA_INDEX) {
		const from = ordinary.position;
		const to = from === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		const warp = advance(from, WARP_DISTANCE);
		warpPath = warp.path;
		working = { ...working, position: to };
		events.push({ type: "wormhole-warp", playerId: player.id, from, to });
		const warpGrants = earthEvents(working, warpPath);
		events.push(...warpGrants);
		working = {
			...working,
			credits: working.credits + warpGrants.length * EARTH_GRANT,
		};
	}

	if (!escapeMethod && ordinary.position === BLACK_HOLE_INDEX) {
		working = { ...working, position: BLACK_HOLE_INDEX, inBlackHole: true, blackHoleTurns: 0 };
		events.push({ type: "black-hole-capture", playerId: player.id, position: BLACK_HOLE_INDEX });
	}

	return { player: working, path: ordinary.path, warpPath, events };
}

function eventMessage(player: Player, event: GameEvent): string {
	switch (event.type) {
		case "earth-grant":
			return `Earth Flyby: +${event.amount} CR Mission Grant credited`;
		case "wormhole-warp":
			return `${player.name} warped via ${event.from === WORMHOLE_ALPHA_INDEX ? "Alpha" : "Beta"} → Sector ${event.to}`;
		case "black-hole-capture":
			return `Event Horizon lock — roll doubles or burn ${FUEL_COST} CR thruster fuel`;
		case "black-hole-escape":
			return event.method === "doubles"
				? `${player.name} escaped on doubles`
				: `${player.name} burned thruster fuel to escape`;
		case "fuel-payment":
			return `${player.name} paid ${event.amount} CR thruster fuel`;
		case "fuel-unavailable":
			return `${player.name} lacks ${FUEL_COST} CR fuel; remains in Event Horizon`;
	}
}

function movementResult(
	state: GameState,
	calculation: MovementCalculation,
	dice: Dice,
	leadingEvents: readonly GameEvent[] = [],
	leadingLog: readonly string[] = [],
): MovementResult {
	const player = calculation.player;
	const events = [...leadingEvents, ...calculation.events];
	const players = state.players.map((candidate) =>
		candidate.id === player.id ? player : candidate,
	);
	return {
		state: {
			...state,
			players,
			phase: "awaitingEndTurn",
			pendingRoll: dice,
			log: appendLog(state, [...leadingLog, ...events.map((event) => eventMessage(player, event))]),
		},
		dice,
		path: calculation.path,
		warpPath: calculation.warpPath,
		events,
	};
}

function rollMessage(player: Player, dice: Dice): string {
	return `${player.name} rolled ${dice.total} (${dice.first}+${dice.second})`;
}

/**
 * Pure transition over an injected 2d6 result. The view owns randomness and
 * choreography; this function never reads a clock, random source, or DOM API.
 */
export function rollDiceAndMove(state: GameState, input: DiceInput): MovementResult {
	if (state.phase !== "awaitingRoll") {
		throw new Error(`Cannot roll during ${state.phase}`);
	}
	const player = activePlayer(state);
	const dice = normalizeDice(input);
	const rollLog = rollMessage(player, dice);

	if (player.inBlackHole) {
		if (player.position !== BLACK_HOLE_INDEX) {
			throw new Error(`Trapped player must be at sector ${BLACK_HOLE_INDEX}`);
		}
		if (dice.doubles) {
			return movementResult(
				state,
				calculateMovement(player, dice.total, "doubles"),
				dice,
				[],
				[rollLog],
			);
		}

		if (player.blackHoleTurns < 2) {
			const turns = player.blackHoleTurns === 0 ? 1 : 2;
			const trapped: Player = { ...player, blackHoleTurns: turns };
			return {
				state: {
					...state,
					players: state.players.map((candidate) =>
						candidate.id === player.id ? trapped : candidate,
					),
					phase: "awaitingEscape",
					pendingRoll: dice,
					log: appendLog(state, [rollLog, `Non-doubles · fuel decision ${turns}/3`]),
				},
				dice,
				path: [],
				warpPath: [],
				events: [],
			};
		}

		// The third non-double automatically attempts a fuel burn. Doubles
		// above always take precedence, even when the player cannot afford fuel.
		if (player.credits < FUEL_COST) {
			const stillTrapped: Player = { ...player, blackHoleTurns: 0 };
			const event: GameEvent = { type: "fuel-unavailable", playerId: player.id };
			return {
				state: {
					...state,
					players: state.players.map((candidate) =>
						candidate.id === player.id ? stillTrapped : candidate,
					),
					phase: "awaitingEndTurn",
					pendingRoll: dice,
					log: appendLog(state, [rollLog, eventMessage(player, event)]),
				},
				dice,
				path: [],
				warpPath: [],
				events: [event],
			};
		}

		const paid: Player = { ...player, credits: player.credits - FUEL_COST };
		const payment: GameEvent = { type: "fuel-payment", playerId: player.id, amount: FUEL_COST };
		return movementResult(
			state,
			calculateMovement(paid, dice.total, "fuel"),
			dice,
			[payment],
			[rollLog, "Third trapped roll · automatic fuel burn"],
		);
	}

	return movementResult(state, calculateMovement(player, dice.total), dice, [], [rollLog]);
}

/** Pay the pending non-double fuel cost and move using that same roll. */
export function payFuelAndEscape(state: GameState): MovementResult {
	if (state.phase !== "awaitingEscape") {
		throw new Error(`Cannot pay fuel during ${state.phase}`);
	}
	const player = activePlayer(state);
	if (!player.inBlackHole || state.pendingRoll.doubles) {
		throw new Error("Fuel escape requires a trapped non-double roll");
	}
	if (player.credits < FUEL_COST) throw new Error("Insufficient credits for thruster fuel");
	const paid: Player = { ...player, credits: player.credits - FUEL_COST };
	const payment: GameEvent = { type: "fuel-payment", playerId: player.id, amount: FUEL_COST };
	return movementResult(
		state,
		calculateMovement(paid, state.pendingRoll.total, "fuel"),
		state.pendingRoll,
		[payment],
		[`${player.name} chose thruster fuel`],
	);
}

/**
 * End the current turn. From awaitingEscape this is an explicit decline: the
 * trapped ship stays at 14 and the already-incremented escape count is retained.
 */
export function endTurn(state: GameState): GameState {
	if (state.phase === "awaitingRoll") throw new Error("Roll dice before ending the turn");
	const player = activePlayer(state);
	const declining = state.phase === "awaitingEscape";
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	const nextRound = state.round + (nextIndex === 0 ? 1 : 0);
	return {
		players: state.players,
		currentPlayerIndex: nextIndex,
		round: nextRound,
		phase: "awaitingRoll",
		pendingRoll: null,
		log: appendLog(state, [
			...(declining ? [`${player.name} declined fuel; remains in Event Horizon`] : []),
			`${player.name} · turn complete`,
		]),
	};
}
