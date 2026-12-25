import { getSpace } from "./board";
import { releaseHeldThrusters } from "./cards";
import { isOwnableSpace, mortgageValue, upgradeSellValue } from "./economy";
import { continueFuelDebtRelease } from "./game";
import { finishTurn } from "./modifiers";
import type { GameEvent, GameState, Player, UpgradeLevel } from "./types";

function currentPlayerOf(state: GameState): Player | null {
	return state.players[state.currentPlayerIndex] ?? null;
}

function replacePlayer(state: GameState, playerId: number, update: (player: Player) => Player) {
	return state.players.map((candidate) =>
		candidate.id === playerId ? update(candidate) : candidate,
	);
}

/**
 * Transfers the full debt amount from the current player to the creditor (or
 * sinks it when `creditorId` is null), clearing debt and ending liquidation.
 */
function settleDebt(
	state: GameState,
	debtor: Player,
	event: GameEvent,
	rng?: () => number,
): GameState {
	const debt = state.debt;
	if (!debt) {
		return state;
	}
	const creditorId = debt.creditorId === debtor.id ? null : debt.creditorId;
	const players = state.players.map((candidate) => {
		if (candidate.id === debtor.id) {
			return { ...candidate, credits: candidate.credits - debt.amount };
		}
		if (creditorId !== null && candidate.id === creditorId) {
			return { ...candidate, credits: candidate.credits + debt.amount };
		}
		return candidate;
	});
	const settled: GameState = { ...state, players };
	if (debt.reason === "fuel" && state.pendingRoll) {
		const updatedDebtor = players.find((candidate) => candidate.id === debtor.id);
		if (updatedDebtor) {
			const launched = continueFuelDebtRelease(settled, updatedDebtor, debt.escape ?? "fuel", rng);
			if (launched !== settled) {
				return launched.lastEvent ? launched : { ...launched, lastEvent: event };
			}
		}
	}
	return {
		...settled,
		phase: "awaiting-end-turn",
		debt: null,
		pendingPrompt: null,
		lastEvent: event,
	};
}

/**
 * Settles the pending debt automatically once the debtor's credits cover the
 * full amount; leaves the state untouched otherwise.
 */
export function settleDebtIfCovered(state: GameState, rng?: () => number): GameState {
	if (state.phase !== "liquidation" || !state.debt) {
		return state;
	}
	const debtor = currentPlayerOf(state);
	if (!debtor || debtor.credits < state.debt.amount) {
		return state;
	}
	return settleDebt(
		state,
		debtor,
		{
			type: "debt-settled",
			playerId: debtor.id,
			amount: state.debt.amount,
			creditorId: state.debt.creditorId,
		},
		rng,
	);
}

/**
 * Sells one upgrade level back to the bank for 50% of its build cost. Only the
 * current debtor may sell during `liquidation`; auto-settles if debt is covered.
 */
export function sellUpgrade(state: GameState, index: number, rng?: () => number): GameState {
	if (state.phase !== "liquidation" || !state.debt) {
		return state;
	}
	const debtor = currentPlayerOf(state);
	if (!debtor) {
		return state;
	}
	const space = getSpace(index);
	const entry = state.ownership[index];
	if (
		space.kind !== "property" ||
		!entry ||
		entry.ownerId !== debtor.id ||
		entry.mortgaged ||
		entry.level < 1
	) {
		return state;
	}
	const amount = upgradeSellValue(space);
	const soldLevel = entry.level;
	const nextLevel = (entry.level - 1) as UpgradeLevel;
	const ownership = state.ownership.map((candidate, spaceIndex) =>
		spaceIndex === index ? { ...entry, level: nextLevel } : candidate,
	);
	const players = replacePlayer(state, debtor.id, (player) => ({
		...player,
		credits: player.credits + amount,
	}));
	const event: GameEvent = {
		type: "sell-upgrade",
		playerId: debtor.id,
		spaceIndex: index,
		soldLevel,
		amount,
	};
	const updated: GameState = { ...state, players, ownership, lastEvent: event };
	return settleDebtIfCoveredWithEvent(updated, event, rng);
}

function settleDebtIfCoveredWithEvent(
	state: GameState,
	event: GameEvent,
	rng?: () => number,
): GameState {
	if (!state.debt) {
		return state;
	}
	const debtor = currentPlayerOf(state);
	if (!debtor || debtor.credits < state.debt.amount) {
		return state;
	}
	return settleDebt(state, debtor, event, rng);
}

/**
 * Mortgages an owned property/galaxy for 50% of its price. Upgrades must be
 * sold before a property can be mortgaged; auto-settles if debt is covered.
 */
export function mortgageProperty(state: GameState, index: number, rng?: () => number): GameState {
	if (state.phase !== "liquidation" || !state.debt) {
		return state;
	}
	const debtor = currentPlayerOf(state);
	if (!debtor) {
		return state;
	}
	const space = getSpace(index);
	const entry = state.ownership[index];
	if (
		!isOwnableSpace(space) ||
		!entry ||
		entry.ownerId !== debtor.id ||
		entry.mortgaged ||
		(space.kind === "property" && entry.level > 0)
	) {
		return state;
	}
	const amount = mortgageValue(space);
	const ownership = state.ownership.map((candidate, spaceIndex) =>
		spaceIndex === index ? { ...entry, mortgaged: true } : candidate,
	);
	const players = replacePlayer(state, debtor.id, (player) => ({
		...player,
		credits: player.credits + amount,
	}));
	const event: GameEvent = {
		type: "mortgage",
		playerId: debtor.id,
		spaceIndex: index,
		amount,
	};
	const updated: GameState = { ...state, players, ownership, lastEvent: event };
	return settleDebtIfCoveredWithEvent(updated, event, rng);
}

/**
 * Eliminates the current debtor: transfers remaining credits to the creditor,
 * releases all owned spaces, and either advances to the next active player or
 * declares the sole remaining commander the winner (`game-over`).
 */
export function declareBankruptcy(state: GameState): GameState {
	if (state.phase !== "liquidation" || !state.debt) {
		return state;
	}
	const debtor = currentPlayerOf(state);
	if (!debtor) {
		return state;
	}
	const creditorId = state.debt.creditorId === debtor.id ? null : state.debt.creditorId;
	const transferred = debtor.credits;
	const isCreditor = (candidate: Player) => creditorId !== null && candidate.id === creditorId;
	const released = releaseHeldThrusters(debtor, state.decks);
	const decks = released.decks;

	const players = state.players.map((candidate) => {
		if (candidate.id === debtor.id) {
			return {
				...released.player,
				credits: 0,
				active: false,
				bankrupt: true,
				inBlackHole: false,
				blackHoleTurns: 0,
			};
		}
		if (isCreditor(candidate)) {
			return { ...candidate, credits: candidate.credits + transferred };
		}
		return candidate;
	});
	const ownership = state.ownership.map((entry) => (entry?.ownerId === debtor.id ? null : entry));
	const remaining = players.filter((player) => player.active);
	const winner = remaining.length <= 1 ? (remaining[0] ?? null) : null;
	const baseEvent = {
		type: "bankrupt" as const,
		playerId: debtor.id,
		creditorId,
		transferred,
		winnerId: winner?.id ?? null,
	};

	if (remaining.length <= 1) {
		const winnerIndex = winner
			? players.findIndex((player) => player.id === winner.id)
			: state.currentPlayerIndex;
		return {
			...state,
			players,
			ownership,
			decks,
			currentPlayerIndex: winnerIndex >= 0 ? winnerIndex : state.currentPlayerIndex,
			phase: "game-over",
			winnerId: winner?.id ?? null,
			victoryReason: "elimination",
			lastRoll: null,
			pendingRoll: null,
			lastMove: null,
			debt: null,
			pendingPrompt: null,
			pendingAuction: null,
			pendingTrade: null,
			pendingCard: null,
			lastEvent: baseEvent,
		};
	}

	return finishTurn({ ...state, decks }, players, ownership, baseEvent);
}
