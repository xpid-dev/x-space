import { BOARD, getSpace } from "./board";
import { shuffleWithRng } from "./rng";
import { nextActivePlayerTurn } from "./turn";
import type { GameEvent, GameModifiers, GameState, Ownership, Player } from "./types";

export const TURN_LIMIT_ROUNDS = 20;
export const QUICK_START_PROPERTIES = 2;
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;

export function mergeModifiers(modifiers?: Partial<GameModifiers>): GameModifiers {
	return {
		quickStart: modifiers?.quickStart === true,
		turnLimit: modifiers?.turnLimit === true,
		hostileTakeover: modifiers?.hostileTakeover === true,
	};
}

/**
 * Deals each commander two distinct unowned planets (never galaxies) for free.
 * Sampling is without replacement across the whole roster so no two players can
 * claim the same world.
 */
export function dealQuickStart(
	ownership: readonly (Ownership | null)[],
	playerCount: number,
	rng: () => number = Math.random,
): readonly (Ownership | null)[] {
	const properties = BOARD.filter((space) => space.kind === "property").map((space) => space.index);
	const shuffled = shuffleWithRng(properties, rng);
	const next = [...ownership];
	let cursor = 0;
	for (let playerId = 0; playerId < playerCount; playerId += 1) {
		for (let draw = 0; draw < QUICK_START_PROPERTIES; draw += 1) {
			const spaceIndex = shuffled[cursor];
			cursor += 1;
			if (spaceIndex !== undefined) {
				next[spaceIndex] = { ownerId: playerId, level: 0, mortgaged: false };
			}
		}
	}
	return next;
}

export function netWorthFor(
	players: readonly Player[],
	ownership: readonly (Ownership | null)[],
	playerId: number,
): number {
	const player = players.find((candidate) => candidate.id === playerId);
	if (!player) {
		return 0;
	}
	let assets = 0;
	ownership.forEach((entry, index) => {
		if (entry?.ownerId !== playerId) return;
		const space = getSpace(index);
		if (space.kind === "property" || space.kind === "galaxy") {
			assets += space.price;
		}
	});
	return player.credits + assets;
}

export function netWorth(state: GameState, playerId: number): number {
	return netWorthFor(state.players, state.ownership, playerId);
}

export function turnLimitWinnerId(
	players: readonly Player[],
	ownership: readonly (Ownership | null)[],
): number {
	const candidates = players.filter((player) => player.active);
	const pool = candidates.length > 0 ? candidates : [...players];
	const ranked = [...pool].sort((a, b) => {
		const worthDiff = netWorthFor(players, ownership, b.id) - netWorthFor(players, ownership, a.id);
		if (worthDiff !== 0) return worthDiff;
		if (b.credits !== a.credits) return b.credits - a.credits;
		return a.id - b.id;
	});
	return ranked[0]?.id ?? 0;
}

function createTurnLimitGameOver(
	state: GameState,
	players: readonly Player[],
	ownership: readonly (Ownership | null)[],
): GameState {
	const winnerId = turnLimitWinnerId(players, ownership);
	const winnerIndex = players.findIndex((player) => player.id === winnerId);
	const event: GameEvent = { type: "time-limit", winnerId, round: state.round };
	return {
		...state,
		players,
		ownership,
		currentPlayerIndex: winnerIndex >= 0 ? winnerIndex : state.currentPlayerIndex,
		phase: "game-over",
		winnerId,
		victoryReason: "turn-limit",
		lastRoll: null,
		pendingRoll: null,
		lastMove: null,
		debt: null,
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		pendingCard: null,
		lastEvent: event,
	};
}

/**
 * Shared turn-advance path for both normal end-turn and bankruptcy hand-offs.
 * Wraps increment the round counter and finalize a Turn Limit match after the
 * configured number of completed rounds.
 */
export function finishTurn(
	state: GameState,
	players: readonly Player[],
	ownership: readonly (Ownership | null)[],
	lastEvent: GameEvent | null,
): GameState {
	const advance = nextActivePlayerTurn(players, state.currentPlayerIndex);
	if (advance.wrapped && state.modifiers.turnLimit && state.round >= TURN_LIMIT_ROUNDS) {
		return createTurnLimitGameOver({ ...state, players, ownership, lastEvent }, players, ownership);
	}
	return {
		...state,
		players,
		ownership,
		currentPlayerIndex: advance.index,
		round: advance.wrapped ? state.round + 1 : state.round,
		phase: "awaiting-roll",
		lastRoll: null,
		pendingRoll: null,
		lastMove: null,
		debt: null,
		pendingPrompt: null,
		pendingAuction: null,
		pendingTrade: null,
		pendingCard: null,
		lastEvent,
	};
}
