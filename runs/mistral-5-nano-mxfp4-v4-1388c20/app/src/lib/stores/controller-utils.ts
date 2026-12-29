import { BOARD } from "$lib/engine/board";
import { useEscapeThrusters } from "$lib/engine/card-actions";
import { cardById } from "$lib/engine/cards";
import { calculateRent } from "$lib/engine/economy";
import { payFuelAndEscape, rollDiceAndMove } from "$lib/engine/game";
import { FUEL_COST, PLAYER_COUNTS, upgradeCost } from "$lib/engine/rules";
import type {
	AssetTier,
	CardId,
	Dice,
	GameState,
	Player,
	PlayerCount,
	RandomSource,
} from "$lib/engine/types";
import type { DiceSource } from "./dice";
import type { ControllerSession } from "./save-types";

export function countFrom(value: number): PlayerCount {
	const count = PLAYER_COUNTS.find((candidate) => candidate === value);
	if (!count) throw new RangeError(`Player count must be one of ${PLAYER_COUNTS.join(", ")}`);
	return count;
}

export function copyDice(queue: readonly Dice[]): Dice[] {
	return queue.map((roll) => [...roll]);
}

export function takeDice(
	queue: readonly Dice[],
	strict: boolean,
	source: DiceSource,
	requested?: Dice,
): { dice: Dice; queue: Dice[] } | null {
	if (!strict) return { dice: requested ?? source(), queue: [...queue] };
	const dice = queue[0];
	if (!dice) return null;
	return { dice, queue: queue.slice(1) };
}

export function consumeCard(next: GameState, cardQueue: readonly CardId[]): CardId[] {
	if (next.phase.status !== "card") return [...cardQueue];
	const preferred = cardQueue[0];
	if (!preferred || next.players.some((player) => player.heldCards.includes(preferred))) {
		return [...cardQueue];
	}
	if (next.phase.cardId !== preferred) {
		throw new Error(`Expected card ${preferred}, drew ${next.phase.cardId}.`);
	}
	return cardQueue.slice(1);
}

export function landingMessages(previous: GameState, next: GameState): string[] {
	const player = activePlayer(previous);
	const messages: string[] = [];
	logLanding(player, next, (...landing) => messages.push(...landing));
	return messages;
}

export function makeSession(
	activity: readonly string[],
	queue: readonly Dice[],
	strict: boolean,
	cardsActive: boolean,
	cardQueue: readonly CardId[],
): ControllerSession {
	return {
		activity: [...activity],
		dice: { queue: copyDice(queue), strict },
		...(cardsActive ? { cards: [...cardQueue] } : {}),
	};
}

export interface DiceTransition {
	next: GameState;
	remainingCards: CardId[];
	messages: string[];
}

export function rollTransition(
	state: GameState,
	dice: Dice,
	random: RandomSource,
	preferredCard?: CardId,
	cardQueue: readonly CardId[] = [],
): DiceTransition {
	const previous = activePlayer(state);
	const next = rollDiceAndMove(state, dice, random, preferredCard);
	const destination = BOARD[activePlayer(next).position]?.name ?? "an unknown space";
	return {
		next,
		remainingCards: consumeCard(next, cardQueue),
		messages: [
			`${previous.name} rolled ${dice.join(" + ")} → ${destination}.`,
			...landingMessages(state, next),
		],
	};
}

export function payFuelTransition(
	state: GameState,
	random: RandomSource,
	preferredCard?: CardId,
	cardQueue: readonly CardId[] = [],
): DiceTransition {
	const previous = activePlayer(state);
	const next = payFuelAndEscape(state, random, preferredCard);
	return {
		next,
		remainingCards: consumeCard(next, cardQueue),
		messages: [
			`${previous.name} paid ${FUEL_COST} CR fuel and escaped.`,
			...landingMessages(state, next),
		],
	};
}

export function useThrustersTransition(
	state: GameState,
	random: RandomSource,
	preferredCard?: CardId,
	cardQueue: readonly CardId[] = [],
): DiceTransition {
	const previous = activePlayer(state);
	const next = useEscapeThrusters(state, random, preferredCard);
	return {
		next,
		remainingCards: consumeCard(next, cardQueue),
		messages: [
			`${previous.name} used Escape Thrusters and escaped without fuel.`,
			...landingMessages(state, next),
		],
	};
}

export function canRoll(
	state: GameState | null,
	error: string | null,
	humanLocked: boolean,
	strict: boolean,
	queueLength: number,
): boolean {
	return Boolean(
		!humanLocked &&
			state?.phase.status === "awaiting-roll" &&
			error === null &&
			(!strict || queueLength > 0),
	);
}

export function diceExhausted(
	state: GameState | null,
	error: string | null,
	strict: boolean,
	queueLength: number,
): boolean {
	return Boolean(
		strict && queueLength === 0 && error === null && state?.phase.status === "awaiting-roll",
	);
}

export function canPay(state: GameState | null, error: string | null, locked: boolean): boolean {
	return Boolean(
		!locked &&
			state?.phase.status === "black-hole-payment" &&
			error === null &&
			state.players[state.currentPlayerIndex].credits >= FUEL_COST,
	);
}

export function canUseThrusters(
	state: GameState | null,
	error: string | null,
	locked: boolean,
): boolean {
	return Boolean(
		!locked &&
			state?.phase.status === "black-hole-payment" &&
			error === null &&
			state.players[state.currentPlayerIndex].heldCards.includes("escape-thrusters"),
	);
}

export function canBuy(state: GameState | null, error: string | null, locked: boolean): boolean {
	if (locked || state?.phase.status !== "purchase" || error !== null) return false;
	return state.players[state.currentPlayerIndex].credits >= BOARD[state.phase.spaceIndex].basePrice;
}

export function canBuyTakeover(
	state: GameState | null,
	error: string | null,
	locked: boolean,
): boolean {
	if (locked || state?.phase.status !== "takeover" || error !== null) return false;
	return state.players[state.currentPlayerIndex].credits >= state.phase.price;
}

export function canBuild(state: GameState | null, error: string | null, locked: boolean): boolean {
	return Boolean(!locked && state?.phase.status === "upgrade" && error === null);
}

export function canAffordBuild(state: GameState | null, locked: boolean): boolean {
	if (locked || state?.phase.status !== "upgrade") return false;
	const space = BOARD[state.phase.spaceIndex];
	return state.players[state.currentPlayerIndex].credits >= upgradeCost(space.basePrice);
}

export function canPayDebt(
	state: GameState | null,
	error: string | null,
	locked: boolean,
): boolean {
	if (locked || state?.phase.status !== "liquidation" || error !== null) return false;
	return state.players[state.currentPlayerIndex].credits >= state.phase.debt;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Current player is unavailable");
	return player;
}

export function tierName(tier: AssetTier): string {
	if (tier === 4) return "Starbase";
	return `${tier} Outpost${tier === 1 ? "" : "s"}`;
}

export function logLanding(
	previous: Player,
	next: GameState,
	record: (...messages: string[]) => void,
): void {
	const player = activePlayer(next);
	const space = BOARD[player.position];
	const asset = next.assets.find((candidate) => candidate.spaceIndex === space.index);
	const owner =
		asset?.ownerId === null || asset?.ownerId === undefined
			? null
			: (next.players.find((candidate) => candidate.id === asset.ownerId) ?? null);
	if (next.phase.status === "card") {
		record(`${previous.name} drew ${cardById(next.phase.cardId).name}.`);
		return;
	}
	if (next.phase.status === "takeover") {
		record(`${previous.name} can take over ${space.name} for ${next.phase.price} CR.`);
		return;
	}
	if (next.phase.status === "purchase") {
		record(`${previous.name} landed on ${space.name}; Buy or Pass.`);
		return;
	}
	if (next.phase.status === "upgrade") {
		record(`${previous.name} landed on ${space.name}; an upgrade is available.`);
		return;
	}
	if (next.phase.status === "liquidation" && next.phase.continuation.kind === "end-turn") {
		const creditorId = next.phase.creditorId;
		const creditor =
			creditorId === null ? null : next.players.find((candidate) => candidate.id === creditorId);
		record(
			`${previous.name} landed on ${space.name}; ${next.phase.debt} CR rent is due${creditor ? ` to ${creditor.name}` : ""}.`,
		);
		return;
	}
	if (owner && owner.id !== previous.id && asset && !asset.mortgaged) {
		const rent = calculateRent(next, space.index);
		if (rent > 0)
			record(`${previous.name} landed on ${space.name}, paid ${rent} CR to ${owner.name}.`);
	}
}
