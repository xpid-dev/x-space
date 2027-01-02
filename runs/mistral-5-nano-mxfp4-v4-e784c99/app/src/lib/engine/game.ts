import { getSpace } from "./board";
import { createDecks, drawCard } from "./cards";
import { resolveDebt } from "./economy";
import { createHoldings } from "./holdings";
import { BLACK_HOLE_INDEX, FUEL_ESCAPE_COST, movePlayer, resolveMovement } from "./movement";
import { randomUnit, sampleUnit, shuffle } from "./rng";
import { advanceTurn, endState, isActive } from "./turn";
import type {
	DiceRoll,
	DiceValue,
	GameSetup,
	GameState,
	HullClass,
	MovementResult,
	Player,
	PlayerCount,
	PlayerSetup,
	PlayerSetupInput,
	SpeedModifiers,
} from "./types";
import { PURCHASABLE_INDICES } from "./types";

export { BLACK_HOLE_INDEX, EARTH_GRANT, FUEL_ESCAPE_COST, WARP_DISTANCE } from "./movement";
export const STARTING_CREDITS = 1_500;

export const HULL_CLASSES: readonly HullClass[] = ["vanguard", "cassini", "helios", "aegis"];
export const SHIP_LIVERIES = ["#4be1ff", "#ffb84d", "#8f7bff", "#4fe3a5"] as const;
export const DEFAULT_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

function hullForId(id: number): HullClass {
	const hull = HULL_CLASSES[id % HULL_CLASSES.length];
	if (!hull) throw new Error(`No hull available for player ${id}`);
	return hull;
}

function liveryForId(id: number): string {
	const livery = SHIP_LIVERIES[id % SHIP_LIVERIES.length];
	if (!livery) throw new Error(`No livery available for player ${id}`);
	return livery;
}

export function defaultPlayerSetup(id: number): PlayerSetup {
	return {
		name: `${hullForId(id).toUpperCase()}-${id + 1}`,
		hull: hullForId(id),
		livery: liveryForId(id),
		controller: { type: "human" },
	};
}

function validatePlayerSetup(setup: PlayerSetupInput, id: number): PlayerSetup {
	const name = setup.name.trim();
	if (!name || name.length > 32)
		throw new Error(`Player ${id + 1} needs a name of 1–32 characters`);
	if (!HULL_CLASSES.includes(setup.hull)) throw new Error(`Invalid hull for player ${id + 1}`);
	if (!/^#[0-9a-f]{6}$/i.test(setup.livery)) throw new Error(`Invalid livery for player ${id + 1}`);
	const controller = setup.controller ?? { type: "human" as const };
	return {
		name,
		hull: setup.hull,
		livery: setup.livery,
		controller:
			controller.type === "ai" ? { type: "ai", profile: controller.profile } : { type: "human" },
	};
}

function dealQuickStart(state: GameState, rng: () => number): GameState {
	const properties = PURCHASABLE_INDICES.filter((index) => getSpace(index).kind === "property");
	const dealt = shuffle(properties, rng);
	let cursor = 0;
	let holdings = state.holdings;
	for (const player of state.players) {
		for (let count = 0; count < 2; count += 1) {
			const index = dealt[cursor];
			cursor += 1;
			if (index === undefined) throw new Error("Quick Start property list is exhausted");
			holdings = {
				...holdings,
				[index]: {
					status: "owned",
					ownerId: player.id,
					kind: "property",
					tier: 0,
					mortgaged: false,
				},
			};
		}
	}
	return { ...state, holdings };
}

export function createGame(
	playerCount: PlayerCount,
	setup?: GameSetup,
	rng: () => number = randomUnit,
): GameState {
	const validCounts: readonly number[] = [2, 3, 4];
	if (!validCounts.includes(playerCount)) throw new Error("A mission requires 2, 3, or 4 players");
	const source =
		setup?.players ?? Array.from({ length: playerCount }, (_, id) => defaultPlayerSetup(id));
	if (source.length !== playerCount)
		throw new Error("Setup seat count must match the player count");
	const players: Player[] = source.map((candidate, id) => ({
		...validatePlayerSetup(candidate, id),
		id,
		credits: STARTING_CREDITS,
		position: 0,
		inBlackHole: false,
		blackHoleTurns: 0,
		escapeThrusters: [],
		active: true,
		bankrupt: false,
	}));
	const modifiers = setup?.modifiers ?? DEFAULT_MODIFIERS;
	let state: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: "roll",
		resolution: null,
		holdings: createHoldings(),
		modifiers: { ...modifiers },
		round: 1,
		decks: createDecks(rng),
	};
	if (modifiers.quickStart) state = dealQuickStart(state, rng);
	return state;
}

function isDiceValue(value: unknown): value is DiceValue {
	return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

export function isDiceRoll(value: unknown): value is DiceRoll {
	return (
		Array.isArray(value) && value.length === 2 && isDiceValue(value[0]) && isDiceValue(value[1])
	);
}

function validateDice(dice: DiceRoll): void {
	if (!isDiceRoll(dice)) throw new Error("Dice must be two integers from 1 to 6");
}

function rollDie(rng: () => number): DiceValue {
	const value = Math.floor(sampleUnit(rng) * 6) + 1;
	if (!isDiceValue(value)) throw new Error("Randomness source produced an invalid die");
	return value;
}

function normalizeDice(dice: DiceRoll | undefined, rng: () => number): DiceRoll {
	if (dice !== undefined) {
		validateDice(dice);
		return dice;
	}
	return [rollDie(rng), rollDie(rng)];
}

function requireRollPlayer(state: GameState): Player {
	if (state.phase !== "roll") throw new Error(`Cannot roll during ${state.phase}`);
	const player = state.players[state.currentPlayerIndex];
	if (!player || !isActive(player)) throw new Error("Current player is not active");
	return player;
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((candidate) => (candidate.id === player.id ? player : candidate)),
	};
}

function finishRoll(
	state: GameState,
	player: Player,
	dice: DiceRoll,
	outcome: ReturnType<typeof movePlayer>,
	rng: () => number,
): MovementResult {
	const flight = resolveMovement(state, player, outcome);
	const landed = flight.state.players.find((candidate) => candidate.id === player.id);
	const space = landed ? getSpace(landed.position) : null;
	if (flight.state.phase === "end-turn" && space?.kind === "card") {
		return { ...flight, dice, state: drawCard(flight.state, space.deck, rng) };
	}
	return { ...flight, dice };
}

function resolveTrappedTurn(
	state: GameState,
	player: Player,
	dice: DiceRoll,
	rng: () => number,
): MovementResult {
	if (dice[0] === dice[1]) {
		const outcome = movePlayer(player, dice[0] + dice[1], [
			{
				type: "black-hole-escape",
				playerId: player.id,
				method: "doubles",
				position: player.position,
			},
		]);
		return finishRoll(state, player, dice, outcome, rng);
	}
	const turns = player.blackHoleTurns + 1;
	if (turns < 3) {
		const updated: Player = { ...player, inBlackHole: true, blackHoleTurns: turns };
		return {
			state: endState(withPlayer(state, updated)),
			dice,
			playerId: player.id,
			segments: [],
			events: [{ type: "black-hole-trapped", playerId: player.id, turns, reason: "non-double" }],
			economyEvents: [],
		};
	}
	if (player.credits < FUEL_ESCAPE_COST) {
		const updated: Player = { ...player, inBlackHole: true, blackHoleTurns: turns };
		const debt = resolveDebt(
			withPlayer(state, updated),
			player.id,
			null,
			BLACK_HOLE_INDEX,
			FUEL_ESCAPE_COST,
			"fee",
		);
		return {
			state: debt.state,
			dice,
			playerId: player.id,
			segments: [],
			events: [{ type: "black-hole-trapped", playerId: player.id, turns, reason: "non-double" }],
			economyEvents: debt.events,
		};
	}
	const updated: Player = {
		...player,
		credits: player.credits - FUEL_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return {
		state: endState(withPlayer(state, updated)),
		dice,
		playerId: player.id,
		segments: [],
		events: [
			{ type: "fuel-paid", playerId: player.id, amount: FUEL_ESCAPE_COST },
			{ type: "black-hole-escape", playerId: player.id, method: "fuel", position: player.position },
		],
		economyEvents: [],
	};
}

export function rollDiceAndMove(
	state: GameState,
	dice?: DiceRoll,
	rng: () => number = randomUnit,
): MovementResult {
	const player = requireRollPlayer(state);
	const roll = normalizeDice(dice, rng);
	if (player.inBlackHole) return resolveTrappedTurn(state, player, roll, rng);
	return finishRoll(state, player, roll, movePlayer(player, roll[0] + roll[1]), rng);
}

export function payFuelEscape(state: GameState): GameState {
	const player = requireRollPlayer(state);
	if (!player.inBlackHole || player.position !== BLACK_HOLE_INDEX) {
		throw new Error("Fuel escape is only available while trapped at the Black Hole");
	}
	if (player.credits < FUEL_ESCAPE_COST) throw new Error("Insufficient credits for fuel escape");
	const updated: Player = {
		...player,
		credits: player.credits - FUEL_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return endState(withPlayer(state, updated));
}

export function endTurn(state: GameState): GameState {
	return advanceTurn(state);
}
