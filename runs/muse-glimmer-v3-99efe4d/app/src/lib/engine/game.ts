import { SPACES } from "./board";
import { createDecks, landOnBlackHole } from "./cards";
import { computeLanding, turnLimitWinner, winnerId } from "./economy";
import { nextNonBankruptIndex, withPlayer } from "./players";
import type { GameOptions } from "./setup";
import { normalizeModifiers, normalizePlayerConfigs } from "./setup";
import type { DiceRoller, GameState, Player, RollResult } from "./types";
import {
	BLACK_HOLE_AUTO_PAY_TURN,
	BOARD_SIZE,
	EARTH_PAYOUT,
	FUEL_ESCAPE_COST,
	STARTING_CREDITS,
	WORMHOLE_OFFSET,
} from "./types";

export type PlayerCount = 2 | 3 | 4;

const BLACK_HOLE_INDEX = 14;
const WORMHOLE_INDICES = new Set([7, 21]);

function defaultRoller(): [number, number] {
	return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
}

function validateRoll(dice: unknown): asserts dice is [number, number] {
	if (
		!Array.isArray(dice) ||
		dice.length !== 2 ||
		!dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)
	) {
		throw new RangeError(`invalid dice roll: ${JSON.stringify(dice)}`);
	}
}

function resolveStartingCredits(
	playerCount: number,
	startingCredits?: number | number[],
): number[] {
	if (startingCredits === undefined) {
		return Array.from({ length: playerCount }, () => STARTING_CREDITS);
	}
	if (typeof startingCredits === "number") {
		if (!Number.isInteger(startingCredits) || startingCredits < 0) {
			throw new RangeError(
				`startingCredits must be a non-negative integer; got ${startingCredits}`,
			);
		}
		return Array.from({ length: playerCount }, () => startingCredits);
	}
	if (startingCredits.length !== playerCount) {
		throw new RangeError(
			`startingCredits array length ${startingCredits.length} does not match playerCount ${playerCount}`,
		);
	}
	for (const amount of startingCredits) {
		if (!Number.isInteger(amount) || amount < 0) {
			throw new RangeError(`startingCredits entries must be non-negative integers; got ${amount}`);
		}
	}
	return [...startingCredits];
}

export function createGame(
	playerCount: PlayerCount,
	startingCredits?: number | number[],
	options?: GameOptions,
): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	const credits = resolveStartingCredits(playerCount, startingCredits);
	const rng = options?.rng ?? Math.random;
	const configs = normalizePlayerConfigs(options?.players, playerCount);
	const modifiers = normalizeModifiers(options?.modifiers);
	const players: Player[] = configs.map((config, id) => ({
		id,
		name: config.name,
		color: config.color,
		icon: config.icon,
		controller: config.controller,
		aiProfile: config.aiProfile,
		position: 0,
		credits: credits[id] ?? STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
		bankrupt: false,
		heldCards: [],
	}));
	const properties: GameState["properties"] = {};
	if (modifiers.quickStart) {
		// Shuffle all priced spaces (planets + Galaxies); deal the first 2
		// unowned per player, in player order, free of charge.
		const priced = SPACES.filter((s) => s.kind === "property" || s.kind === "galaxy");
		const shuffled = [...priced];
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			const a = shuffled[i];
			const b = shuffled[j];
			if (a && b) {
				shuffled[i] = b;
				shuffled[j] = a;
			}
		}
		let cursor = 0;
		for (let id = 0; id < playerCount; id++) {
			let dealt = 0;
			while (dealt < 2 && cursor < shuffled.length) {
				const space = shuffled[cursor++];
				if (space && !properties[space.index]) {
					properties[space.index] = { ownerId: id, tier: 0, mortgaged: false };
					dealt += 1;
				}
			}
		}
	}
	return {
		players,
		currentPlayerIndex: 0,
		dice: null,
		properties,
		decks: createDecks(rng),
		modifiers,
		round: 1,
	};
}

/** Move `player` along the ring by `roll`, applying Earth payout, warps, and traps. */
function movePlayer(
	player: Player,
	roll: number,
): {
	player: Player;
	path: number[];
	passedEarth: boolean;
	earthPayout: number;
	warpedFrom?: number;
	warpedTo?: number;
	trapped: boolean;
} {
	const from = player.position;
	const raw = from + roll;
	const passedEarth = raw >= BOARD_SIZE;
	const landed = raw % BOARD_SIZE;
	const path: number[] = [];
	for (let step = 1; step <= roll; step++) path.push((from + step) % BOARD_SIZE);

	let position = landed;
	let payout = passedEarth ? EARTH_PAYOUT : 0;
	let warpedFrom: number | undefined;
	let warpedTo: number | undefined;
	const trapped = false;

	if (WORMHOLE_INDICES.has(landed)) {
		warpedFrom = landed;
		warpedTo = (landed + WORMHOLE_OFFSET) % BOARD_SIZE;
		position = warpedTo;
		// Beta warp (21 → 7) passes Earth; Alpha warp (7 → 21) does not.
		if (warpedFrom === 21) payout += EARTH_PAYOUT;
	} else if (landed === BLACK_HOLE_INDEX) {
		const landedPlayer = landOnBlackHole(player);
		return {
			player: { ...landedPlayer, credits: player.credits + payout },
			path,
			passedEarth,
			earthPayout: payout,
			warpedFrom,
			warpedTo,
			trapped: landedPlayer.inBlackHole,
		};
	}

	return {
		player: {
			...player,
			position,
			credits: player.credits + payout,
			inBlackHole: trapped,
			blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
		},
		path,
		passedEarth,
		earthPayout: payout,
		warpedFrom,
		warpedTo,
		trapped,
	};
}

export function rollDiceAndMove(
	state: GameState,
	roller: DiceRoller = defaultRoller,
): { state: GameState; result: RollResult } {
	const active = state.players[state.currentPlayerIndex];
	if (!active) throw new RangeError("no active player");
	if (active.bankrupt) throw new RangeError("active player is bankrupt");
	const dice = roller();
	validateRoll(dice);
	const roll = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];
	const from = active.position;

	// Trapped in the Black Hole.
	if (active.inBlackHole) {
		if (isDoubles) {
			const moved = movePlayer(active, roll);
			const players = withPlayer(state.players, active.id, {
				...moved.player,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			return {
				state: { ...state, players, dice },
				result: {
					playerId: active.id,
					dice,
					from,
					path: moved.path,
					passedEarth: moved.passedEarth,
					earthPayout: moved.earthPayout,
					warpedFrom: moved.warpedFrom,
					warpedTo: moved.warpedTo,
					trapped: moved.trapped,
					escaped: true,
					finalPosition: moved.player.position,
					landing: computeLanding({ ...state, players, dice }, active.id),
				},
			};
		}
		const turns = active.blackHoleTurns + 1;
		const canAutoPay = turns >= BLACK_HOLE_AUTO_PAY_TURN && active.credits >= FUEL_ESCAPE_COST;
		if (canAutoPay) {
			const players = withPlayer(state.players, active.id, {
				credits: active.credits - FUEL_ESCAPE_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			return {
				state: { ...state, players, dice },
				result: {
					playerId: active.id,
					dice,
					from,
					path: [],
					passedEarth: false,
					earthPayout: 0,
					trapped: false,
					escaped: true,
					autoPaid: true,
					finalPosition: from,
					landing: { kind: "none" },
				},
			};
		}
		const players = withPlayer(state.players, active.id, { blackHoleTurns: turns });
		return {
			state: { ...state, players, dice },
			result: {
				playerId: active.id,
				dice,
				from,
				path: [],
				passedEarth: false,
				earthPayout: 0,
				trapped: true,
				escaped: false,
				finalPosition: from,
				landing: { kind: "none" },
			},
		};
	}

	const moved = movePlayer(active, roll);
	const players = withPlayer(state.players, active.id, moved.player);
	return {
		state: { ...state, players, dice },
		result: {
			playerId: active.id,
			dice,
			from,
			path: moved.path,
			passedEarth: moved.passedEarth,
			earthPayout: moved.earthPayout,
			warpedFrom: moved.warpedFrom,
			warpedTo: moved.warpedTo,
			trapped: moved.trapped,
			escaped: false,
			finalPosition: moved.player.position,
			landing: computeLanding({ ...state, players, dice }, active.id),
		},
	};
}

/**
 * Advance to the next non-bankrupt player. Clears the last dice. No-op
 * once a winner exists (last-standing or Turn Limit). Increments `round`
 * when the turn wraps past the ring boundary (next index below the
 * current one), even when player 0 is bankrupt and skipped.
 */
export function endTurn(state: GameState): GameState {
	if (winnerId(state) !== null || turnLimitWinner(state) !== null) {
		return { ...state, dice: null };
	}
	const next = nextNonBankruptIndex(state, state.currentPlayerIndex);
	if (next === null) return { ...state, dice: null };
	const wrapped = next !== state.currentPlayerIndex && next < state.currentPlayerIndex;
	return {
		...state,
		currentPlayerIndex: next,
		dice: null,
		round: wrapped ? state.round + 1 : state.round,
	};
}

/**
 * Explicit fuel escape for a trapped player. No-op (paid=false, state
 * unchanged) when the player is not trapped or cannot afford the fuel.
 * A successful pay frees the player and resets the turn counter; the
 * player may then roll normally on the same turn.
 */
export function payBlackHoleEscape(state: GameState): { state: GameState; paid: boolean } {
	const active = state.players[state.currentPlayerIndex];
	if (!active || active.bankrupt || !active.inBlackHole || active.credits < FUEL_ESCAPE_COST) {
		return { state, paid: false };
	}
	const players = withPlayer(state.players, active.id, {
		credits: active.credits - FUEL_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
	return { state: { ...state, players }, paid: true };
}
