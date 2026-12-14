import {
	BLACK_HOLE_AUTO_ESCAPE_TURN,
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	getSpace,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { applyCardDraw, createDecks, shuffleDeck } from "./cards";
import { applyLanding, createHoldings, playerNetWorth } from "./economy";
import {
	type DiceRoll,
	type GameModifiers,
	type GameState,
	type MoveSummary,
	type Player,
	type PlayerSetup,
	SHIP_ICON_IDS,
	type ShipIconId,
	type WarpKind,
} from "./types";

export const DEFAULT_PLAYER_NAMES = ["Player 1", "Player 2", "Player 3", "Player 4"] as const;
export const PLAYER_COLOR_COUNT = 4;
export const TURN_LIMIT_ROUNDS = 20;

export interface CreateGameOptions {
	/** Optional per-pilot identity overrides (names, colors, ship icons). */
	readonly players?: readonly PlayerSetup[];
	/** Optional Fast-Pace Modifiers. Every modifier defaults to OFF. */
	readonly modifiers?: Partial<GameModifiers>;
	/** Injectable RNG used for deck shuffling and Quick Start deals. */
	readonly rng?: () => number;
}

export interface RollOptions {
	/** Deterministic dice values for tests and the E2E test seam. */
	readonly dice?: DiceRoll;
	/** Injectable RNG returning [0, 1); used for dice and deck reshuffles. */
	readonly rng?: () => number;
}

function toDice(value: number): 1 | 2 | 3 | 4 | 5 | 6 {
	const rounded = Math.floor(value);
	if (rounded < 1 || rounded > 6) {
		throw new RangeError(`Die value must be between 1 and 6, received ${value}.`);
	}
	return rounded as 1 | 2 | 3 | 4 | 5 | 6;
}

export function rollDice(rng: () => number = Math.random): DiceRoll {
	return [toDice(rng() * 6 + 1), toDice(rng() * 6 + 1)];
}

function resolveDice(options?: RollOptions): DiceRoll {
	if (options?.dice) {
		return [toDice(options.dice[0]), toDice(options.dice[1])];
	}
	return rollDice(options?.rng);
}

function isShipIconId(value: unknown): value is ShipIconId {
	return typeof value === "string" && (SHIP_ICON_IDS as readonly string[]).includes(value);
}

function normalizeModifiers(modifiers?: Partial<GameModifiers>): GameModifiers {
	return {
		quickStart: modifiers?.quickStart === true,
		turnLimit: modifiers?.turnLimit === true,
		hostileTakeover: modifiers?.hostileTakeover === true,
	};
}

function resolvePlayerSetup(id: number, setup?: PlayerSetup): PlayerSetup {
	const rawName = typeof setup?.name === "string" ? setup.name.trim() : "";
	const name = rawName.length > 0 ? rawName : (DEFAULT_PLAYER_NAMES[id] ?? `Player ${id + 1}`);
	const rawColor = setup?.colorIndex;
	const colorIndex =
		typeof rawColor === "number" &&
		Number.isInteger(rawColor) &&
		rawColor >= 0 &&
		rawColor < PLAYER_COLOR_COUNT
			? rawColor
			: id % PLAYER_COLOR_COUNT;
	const shipIcon = isShipIconId(setup?.shipIcon)
		? setup.shipIcon
		: (SHIP_ICON_IDS[id % SHIP_ICON_IDS.length] ?? "rocket");
	return { name, colorIndex, shipIcon };
}

export function createGame(playerCount: 2 | 3 | 4, options?: CreateGameOptions): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4 — received ${playerCount}.`);
	}
	const rng = options?.rng ?? Math.random;
	const modifiers = normalizeModifiers(options?.modifiers);
	const players: Player[] = Array.from({ length: playerCount }, (_, id) => {
		const identity = resolvePlayerSetup(id, options?.players?.[id]);
		return {
			id,
			name: identity.name,
			colorIndex: identity.colorIndex,
			shipIcon: identity.shipIcon,
			credits: STARTING_CREDITS,
			position: EARTH_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
			keptCards: [],
			bankrupt: false,
		};
	});

	let holdings = createHoldings();
	if (modifiers.quickStart) {
		const propertyIndices = BOARD.filter((space) => space.kind === "property").map(
			(space) => space.index,
		);
		const pool = shuffleDeck(propertyIndices, rng);
		let cursor = 0;
		for (let playerId = 0; playerId < playerCount; playerId++) {
			for (let dealt = 0; dealt < 2; dealt++) {
				const spaceIndex = pool[cursor++];
				if (spaceIndex === undefined) continue;
				const holding = holdings[spaceIndex];
				if (!holding) continue;
				holdings = holdings.map((current, index) =>
					index === spaceIndex ? { ownerId: playerId, upgrades: 0, mortgaged: false } : current,
				);
			}
		}
	}

	return {
		players,
		holdings,
		currentPlayerIndex: 0,
		turnPhase: "roll",
		round: 1,
		lastRoll: null,
		lastMove: null,
		moveCounter: 0,
		pending: null,
		winnerId: null,
		victoryReason: null,
		modifiers,
		decks: createDecks(rng),
		pendingCard: null,
		cardCounter: 0,
	};
}

function replacePlayer(players: readonly Player[], index: number, next: Player): Player[] {
	return players.map((player, i) => (i === index ? next : player));
}

/**
 * Rolls 2d6 for the active player and resolves movement:
 * - Earth grant when passing or landing on Space 0 (+200 CR).
 * - Wormhole Alpha/Beta 14-space forward warps (Beta crosses Earth for +200 CR).
 * - Black Hole trap on landing; trapped turns escape on doubles, by paying fuel,
 *   or auto-pay on the third failed trapped turn.
 *
 * The returned state is fully settled and immutable; the view layer animates
 * toward `lastMove`.
 */
export function rollDiceAndMove(state: GameState, options?: RollOptions): GameState {
	if (
		state.winnerId !== null ||
		state.pending !== null ||
		state.pendingCard !== null ||
		state.turnPhase !== "roll"
	) {
		return state;
	}
	const playerIndex = state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player || player.bankrupt) return state;

	const dice = resolveDice(options);
	const total = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];
	const serial = state.moveCounter + 1;

	let credits = player.credits;
	const position = player.position;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;
	let escaped = false;
	let stayedTrapped = false;
	let fuelPaid = 0;
	let autoFuel = false;

	if (inBlackHole) {
		if (isDoubles) {
			escaped = true;
			inBlackHole = false;
			blackHoleTurns = 0;
		} else {
			blackHoleTurns += 1;
			if (blackHoleTurns >= BLACK_HOLE_AUTO_ESCAPE_TURN && credits >= BLACK_HOLE_FUEL_COST) {
				credits -= BLACK_HOLE_FUEL_COST;
				fuelPaid = BLACK_HOLE_FUEL_COST;
				autoFuel = true;
				escaped = true;
				inBlackHole = false;
				blackHoleTurns = 0;
			} else {
				stayedTrapped = true;
				const trappedMove: MoveSummary = {
					serial,
					playerIndex,
					from: position,
					to: position,
					dice,
					total,
					path: [],
					warp: null,
					earthGrant: 0,
					enteredBlackHole: false,
					escaped: false,
					stayedTrapped: true,
					fuelPaid: 0,
					autoFuel: false,
					rent: null,
				};
				const nextPlayer: Player = {
					...player,
					credits,
					position,
					inBlackHole: true,
					blackHoleTurns,
				};
				return {
					...state,
					players: replacePlayer(state.players, playerIndex, nextPlayer),
					turnPhase: "end",
					lastRoll: dice,
					lastMove: trappedMove,
					moveCounter: serial,
				};
			}
		}
	}

	const from = position;
	const rawDestination = from + total;
	let earthGrant = 0;
	if (rawDestination >= BOARD_SIZE) earthGrant += EARTH_GRANT;

	let destination = rawDestination % BOARD_SIZE;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) {
		path.push((from + step) % BOARD_SIZE);
	}

	let warp: WarpKind | null = null;
	if (destination === WORMHOLE_ALPHA_INDEX) {
		warp = "alpha";
		destination = WORMHOLE_BETA_INDEX;
		path.push(WORMHOLE_BETA_INDEX);
	} else if (destination === WORMHOLE_BETA_INDEX) {
		warp = "beta";
		destination = WORMHOLE_ALPHA_INDEX;
		earthGrant += EARTH_GRANT;
		path.push(WORMHOLE_ALPHA_INDEX);
	}

	let enteredBlackHole = false;
	if (destination === BLACK_HOLE_INDEX) {
		enteredBlackHole = true;
		inBlackHole = true;
		blackHoleTurns = 0;
	}

	credits += earthGrant;
	const nextPlayer: Player = {
		...player,
		credits,
		position: destination,
		inBlackHole,
		blackHoleTurns,
	};

	const baseMove: MoveSummary = {
		serial,
		playerIndex,
		from,
		to: destination,
		dice,
		total,
		path,
		warp,
		earthGrant,
		enteredBlackHole,
		escaped,
		stayedTrapped,
		fuelPaid,
		autoFuel,
		rent: null,
	};

	const afterMove: GameState = {
		...state,
		players: replacePlayer(state.players, playerIndex, nextPlayer),
		turnPhase: "end",
		lastRoll: dice,
		lastMove: baseMove,
		moveCounter: serial,
	};
	const landedSpace = getSpace(destination);
	if (landedSpace.kind === "card") {
		const cardResult = applyCardDraw(afterMove, playerIndex, landedSpace.deck, options?.rng);
		const draw = cardResult.draw;
		const movement = draw.movement;
		const cardPath = movement ? (movement.mode === "advance" ? movement.path : [movement.to]) : [];
		const combinedPath = [...baseMove.path, ...cardPath].filter(
			(space, index, path) => index === 0 || space !== path[index - 1],
		);
		const extraEarthGrant =
			movement && combinedPath.includes(EARTH_INDEX) && !baseMove.path.includes(EARTH_INDEX)
				? EARTH_GRANT
				: movement?.path.includes(EARTH_INDEX)
					? EARTH_GRANT
					: 0;
		const finalTo = movement?.to ?? destination;
		const cardMove: MoveSummary = {
			...baseMove,
			to: finalTo,
			path: combinedPath,
			earthGrant: earthGrant + extraEarthGrant,
			enteredBlackHole: enteredBlackHole || finalTo === BLACK_HOLE_INDEX,
			rent: null,
		};
		return {
			...cardResult.state,
			turnPhase: "end",
			lastRoll: dice,
			lastMove: cardMove,
			moveCounter: serial,
		};
	}

	const { state: landed, rent } = applyLanding(afterMove, playerIndex, destination);

	return {
		...landed,
		turnPhase: "end",
		lastRoll: dice,
		lastMove: rent ? { ...baseMove, rent } : baseMove,
		moveCounter: serial,
	};
}

/**
 * Pays the fuel fee to leave the Event Horizon before rolling. Returns the same
 * state when the active player is not trapped or cannot afford the fee.
 */
export function payBlackHoleEscape(state: GameState): GameState {
	if (state.winnerId !== null) return state;
	const playerIndex = state.currentPlayerIndex;
	const player = state.players[playerIndex];
	if (!player?.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) {
		return state;
	}
	const freed: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return {
		...state,
		players: replacePlayer(state.players, playerIndex, freed),
		lastMove: null,
	};
}

/** Advances to the next active (non-bankrupt) player and starts a fresh turn. */
export function endTurn(state: GameState): GameState {
	if (state.winnerId !== null) return state;
	const count = state.players.length;
	if (count === 0) return state;

	let nextIndex = state.currentPlayerIndex;
	let passedStart = false;
	for (let step = 0; step < count; step++) {
		nextIndex = (nextIndex + 1) % count;
		if (nextIndex <= state.currentPlayerIndex) passedStart = true;
		if (!state.players[nextIndex]?.bankrupt) break;
	}

	const nextRound = passedStart ? state.round + 1 : state.round;
	if (state.modifiers.turnLimit && nextRound > TURN_LIMIT_ROUNDS) {
		return finalizeTurnLimit(state);
	}
	return {
		...state,
		currentPlayerIndex: nextIndex,
		turnPhase: "roll",
		round: nextRound,
		lastRoll: null,
		lastMove: null,
		pending: null,
		pendingCard: null,
	};
}

function finalizeTurnLimit(state: GameState): GameState {
	const contenders = state.players.filter((player) => !player.bankrupt);
	let winner: Player | null = null;
	let bestNetWorth = -1;
	for (const player of contenders) {
		const netWorth = playerNetWorth(state, player.id);
		const winnerCredits = winner?.credits ?? -1;
		if (netWorth > bestNetWorth || (netWorth === bestNetWorth && player.credits > winnerCredits)) {
			winner = player;
			bestNetWorth = netWorth;
		}
	}
	if (!winner) {
		return {
			...state,
			turnPhase: "end",
			round: TURN_LIMIT_ROUNDS,
			lastRoll: null,
			lastMove: null,
			pending: null,
			pendingCard: null,
		};
	}
	return {
		...state,
		players: state.players,
		currentPlayerIndex: winner.id,
		winnerId: winner.id,
		victoryReason: "turn-limit",
		turnPhase: "end",
		round: TURN_LIMIT_ROUNDS,
		lastRoll: null,
		lastMove: null,
		pending: null,
		pendingCard: null,
	};
}

export function getActivePlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex] ?? state.players[0];
}
