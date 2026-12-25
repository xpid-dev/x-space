import { getSpace } from "./board";
import { createDecks, takeHeldThruster } from "./cards";
import { createEmptyOwnership, resolveLandingEconomy } from "./economy";
import { dealQuickStart, finishTurn, mergeModifiers } from "./modifiers";
import { applyMovement } from "./movement";
import { defaultPlayerSetup, normalizePlayerName, normalizeSeatMetadata } from "./setup";
import type {
	BlackHoleAction,
	BlackHoleEscape,
	DiceRoll,
	GameModifiers,
	GameState,
	MoveResult,
	Player,
	PlayerSetup,
} from "./types";

export { type CardChoice, resolveCard } from "./cardResolution";
export { EARTH_GRANT } from "./movement";

export const STARTING_CREDITS = 1500;
export const BLACK_HOLE_FUEL_COST = 50;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export interface RollOptions {
	/** Deterministic override for tests and the E2E test seam. */
	dice?: DiceRoll;
	/** Injectable RNG returning [0, 1); used twice when `dice` is omitted. */
	rng?: () => number;
}

export interface GameOptions {
	players?: readonly (Partial<PlayerSetup> | undefined)[];
	modifiers?: Partial<GameModifiers>;
	rng?: () => number;
}

function activePlayers(players: readonly Player[]): Player[] {
	return players.filter((player) => player.active);
}

function generateRoll(options: RollOptions): DiceRoll {
	if (options.dice) {
		return options.dice;
	}
	const rng = options.rng ?? Math.random;
	const first = Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
	const second = Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
	return [first, second];
}

function rollSum(roll: DiceRoll): number {
	return roll[0] + roll[1];
}

function replacePlayer(state: GameState, player: Player): readonly Player[] {
	return state.players.map((candidate) => (candidate.id === player.id ? player : candidate));
}

/** Routes an unaffordable Black Hole fuel fee into the liquidation protocol. */
function enterFuelLiquidation(
	state: GameState,
	player: Player,
	dice: DiceRoll,
	escapeMode: BlackHoleEscape,
): GameState {
	return {
		...state,
		phase: "liquidation",
		lastRoll: dice,
		pendingRoll: dice,
		lastMove: null,
		debt: {
			amount: BLACK_HOLE_FUEL_COST,
			creditorId: null,
			reason: "fuel",
			escape: escapeMode,
		},
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		lastEvent: {
			type: "debt",
			playerId: player.id,
			amount: BLACK_HOLE_FUEL_COST,
			reason: "fuel",
			creditorId: null,
		},
	};
}

/**
 * Resumes a Black Hole launch after a fuel debt has been settled: moves by the
 * pending roll with the original escape mode and resolves landing effects.
 */
export function continueFuelDebtRelease(
	state: GameState,
	debtor: Player,
	escapeMode: BlackHoleEscape,
	rng?: () => number,
): GameState {
	const dice = state.pendingRoll;
	if (!dice) {
		return state;
	}
	const { player: released, move } = applyMovement(debtor, rollSum(dice), escapeMode);
	return settleMove(state, released, move, dice, rng);
}

/**
 * Commits a settled movement snapshot, then resolves the destination's economic
 * effect (rent, purchase prompt, upgrade prompt, card draw, or liquidation).
 */
function settleMove(
	state: GameState,
	moved: Player,
	move: MoveResult,
	dice: DiceRoll,
	rng?: () => number,
): GameState {
	const withMove: GameState = {
		...state,
		players: replacePlayer(state, moved),
		phase: "awaiting-end-turn",
		lastRoll: dice,
		pendingRoll: null,
		lastMove: move,
		debt: null,
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		pendingCard: null,
		lastEvent: null,
	};
	return resolveLandingEconomy(withMove, moved.id, move.to, { rng });
}

function createPlayers(playerCount: number, setups: GameOptions["players"]): Player[] {
	return Array.from({ length: playerCount }, (_, id) => {
		const fallback = defaultPlayerSetup(id);
		const setup = setups?.[id];
		const seat = normalizeSeatMetadata(setup?.controller, setup?.aiProfile);
		return {
			id,
			name: normalizePlayerName(setup?.name, `Player ${id + 1}`),
			credits: STARTING_CREDITS,
			position: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
			active: true,
			bankrupt: false,
			color: setup?.color ?? fallback.color,
			icon: setup?.icon ?? fallback.icon,
			controller: seat.controller,
			aiProfile: seat.aiProfile,
			heldThrusters: [],
		};
	});
}

export function createGame(playerCount: 2 | 3 | 4, options: GameOptions = {}): GameState {
	if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
		throw new RangeError(
			`Player count must be ${MIN_PLAYERS}–${MAX_PLAYERS}, received ${playerCount}`,
		);
	}
	const modifiers = mergeModifiers(options.modifiers);
	const players = createPlayers(playerCount, options.players);
	const ownership = modifiers.quickStart
		? dealQuickStart(createEmptyOwnership(), playerCount, options.rng)
		: createEmptyOwnership();
	return {
		players,
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		lastRoll: null,
		pendingRoll: null,
		lastMove: null,
		ownership,
		debt: null,
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		winnerId: null,
		victoryReason: null,
		modifiers,
		round: 1,
		decks: createDecks(options.rng),
		pendingCard: null,
		lastCard: null,
		lastEvent: null,
	};
}

export function getCurrentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new RangeError(`Invalid current player index: ${state.currentPlayerIndex}`);
	}
	return player;
}

/**
 * Rolls 2d6 and settles movement immediately.
 *
 * Phase contract:
 * - Normal moves settle the destination's economy: buy/upgrade prompt, rent,
 *   card draw, liquidation on unpaid rent/card fee, or `awaiting-end-turn`.
 * - First and second trapped non-double → `black-hole-choice`, roll stored in
 *   `pendingRoll`, `lastMove` null, no movement.
 * - Doubles release free; a held Escape Thruster auto-launches free on the
 *   third trapped attempt before the 50 CR auto-fuel fee is charged.
 */
export function rollDiceAndMove(state: GameState, options: RollOptions = {}): GameState {
	if (state.phase !== "awaiting-roll") {
		return state;
	}
	const dice = generateRoll(options);
	const sum = rollSum(dice);
	const player = getCurrentPlayer(state);
	const isDoubles = dice[0] === dice[1];

	if (player.inBlackHole) {
		if (isDoubles) {
			const { player: released, move } = applyMovement(player, sum, "doubles");
			return settleMove(state, released, move, dice, options.rng);
		}
		if (player.blackHoleTurns >= 2) {
			const thrusterUse = takeHeldThruster(player, state.decks);
			if (thrusterUse) {
				const { player: released, move } = applyMovement(thrusterUse.player, sum, "thruster");
				return settleMove(
					{ ...state, decks: thrusterUse.decks },
					released,
					move,
					dice,
					options.rng,
				);
			}
			if (player.credits < BLACK_HOLE_FUEL_COST) {
				return enterFuelLiquidation(state, player, dice, "auto-fuel");
			}
			const fined: Player = { ...player, credits: player.credits - BLACK_HOLE_FUEL_COST };
			const { player: released, move } = applyMovement(fined, sum, "auto-fuel");
			return settleMove(state, released, move, dice, options.rng);
		}
		const waiting: Player = {
			...player,
			blackHoleTurns: player.blackHoleTurns + 1,
		};
		return {
			...state,
			players: replacePlayer(state, waiting),
			phase: "black-hole-choice",
			lastRoll: dice,
			pendingRoll: dice,
			lastMove: null,
			debt: null,
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: null,
		};
	}

	const { player: moved, move } = applyMovement(player, sum);
	return settleMove(state, moved, move, dice, options.rng);
}

/**
 * Resolves a pending Black Hole choice (`black-hole-choice` only).
 * - `pay`: deducts fuel (or enters liquidation for the full fee), then launches.
 * - `thruster`: spends a held Escape Thruster to launch free, returning it to
 *   the Subspace Transmission discard pile.
 * - `stay`: keeps the ship at the Black Hole, ends the turn; no movement.
 */
export function resolveBlackHole(
	state: GameState,
	action: BlackHoleAction,
	rng?: () => number,
): GameState {
	if (state.phase !== "black-hole-choice" || !state.pendingRoll) {
		return state;
	}
	const dice = state.pendingRoll;
	const player = getCurrentPlayer(state);
	if (action === "stay") {
		return {
			...state,
			phase: "awaiting-end-turn",
			pendingRoll: null,
			lastMove: null,
			pendingPrompt: null,
			debt: null,
			pendingAuction: null,
			pendingTrade: null,
			lastEvent: null,
		};
	}
	if (action === "thruster") {
		const thrusterUse = takeHeldThruster(player, state.decks);
		if (!thrusterUse) {
			return state;
		}
		const { player: released, move } = applyMovement(thrusterUse.player, rollSum(dice), "thruster");
		return settleMove({ ...state, decks: thrusterUse.decks }, released, move, dice, rng);
	}

	if (player.credits < BLACK_HOLE_FUEL_COST) {
		return enterFuelLiquidation(state, player, dice, "fuel");
	}
	const paid: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
	};
	const { player: released, move } = applyMovement(paid, rollSum(dice), "fuel");
	return settleMove(state, released, move, dice, rng);
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") {
		return state;
	}
	if (activePlayers(state.players).length === 0) {
		return state;
	}
	return finishTurn(state, state.players, state.ownership, null);
}

export function getSpaceName(index: number): string {
	return getSpace(index).name;
}
