import { auctionMinimumBid } from "$lib/engine/auction-rules";
import { cardById } from "$lib/engine/cards";
import { spaceAt, wouldInvalidateUpgrade } from "$lib/engine/economy";
import {
	acceptTrade,
	bidAuction,
	buildUpgrade,
	buyProperty,
	buyTakeover,
	cancelUpgrade,
	canDeclareBankruptcy,
	declareBankruptcy,
	declineTrade,
	dropAuction,
	endTurn,
	mortgageProperty,
	passPurchase,
	passTakeover,
	payDebt,
	payFuelAndEscape,
	resolveCard,
	rollDiceAndMove,
	sellUpgrade,
	skipUpgrade,
	useEscapeThrusters,
} from "$lib/engine/game";
import { BLACK_HOLE_MAX_TURNS, FUEL_COST } from "$lib/engine/rules";
import type { CardId, CardKind, Dice, GameState } from "$lib/engine/types";

export interface SavedCardQueueSession {
	readonly dice?: { readonly queue: readonly Dice[]; readonly strict: boolean };
	readonly cards?: readonly CardId[];
}

type ReplayResult = "valid" | "invalid" | "deferred";

// Liquidation actions are permutations of the same asset mutations.  Keep the
// search deterministic, but do not let that permutation space grow without
// bound when a malformed save contains a large number of owned assets.
const REPLAY_MAX_DEPTH = 32;
const REPLAY_MAX_BRANCHES = 256;
const REPLAY_MAX_STEPS = 256;

interface ReplayContext {
	readonly memo: Map<string, ReplayResult>;
	readonly visiting: Set<string>;
	steps: number;
	branches: number;
	depth: number;
}

function activePlayer(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	return player;
}

function combine(results: readonly ReplayResult[]): ReplayResult {
	if (results.length === 0) return "deferred";
	if (results.includes("invalid")) return "invalid";
	if (results.includes("deferred")) return "deferred";
	return "valid";
}

function beginBranch(context: ReplayContext): boolean {
	if (
		context.branches >= REPLAY_MAX_BRANCHES ||
		context.steps >= REPLAY_MAX_STEPS ||
		context.depth >= REPLAY_MAX_DEPTH
	) {
		return false;
	}
	context.branches += 1;
	return true;
}

function preferredCardError(error: unknown): boolean {
	return (
		error instanceof RangeError && error.message.includes("Preferred card is not in the draw pile")
	);
}

function follow(
	actions: readonly (() => GameState)[],
	dice: readonly Dice[],
	cards: readonly CardId[],
	draw: boolean,
	context: ReplayContext,
): ReplayResult {
	if (actions.length === 0) return "deferred";
	const results: ReplayResult[] = [];
	for (const action of actions) {
		if (!beginBranch(context)) {
			results.push("deferred");
			break;
		}
		try {
			const next = action();
			const remaining = draw && next.phase.status === "card" ? cards.slice(1) : cards;
			results.push(replay(next, dice, remaining, context));
		} catch (error) {
			results.push(preferredCardError(error) ? "invalid" : "deferred");
		}
	}
	return combine(results);
}

function followDraw(
	state: GameState,
	actions: readonly ((preferred: CardId | undefined) => GameState)[],
	dice: readonly Dice[],
	cards: readonly CardId[],
	returnHeld: boolean,
	context: ReplayContext,
): ReplayResult {
	const preferred = cards[0];
	const held =
		preferred !== undefined && state.players.some((player) => player.heldCards.includes(preferred));
	const usePreference = returnHeld || !held;
	const results: ReplayResult[] = [];
	for (const action of actions) {
		if (!beginBranch(context)) {
			results.push("deferred");
			break;
		}
		try {
			const next = action(usePreference ? preferred : undefined);
			const remaining = next.phase.status === "card" && usePreference ? cards.slice(1) : cards;
			results.push(replay(next, dice, remaining, context));
		} catch (error) {
			results.push(preferredCardError(error) ? "invalid" : "deferred");
		}
	}
	return combine(results);
}

function replayPhase(
	state: GameState,
	dice: readonly Dice[],
	cards: readonly CardId[],
	context: ReplayContext,
): ReplayResult {
	const phase = state.phase;
	switch (phase.status) {
		case "awaiting-roll": {
			const nextDice = dice[0];
			if (!nextDice) return "valid";
			return followDraw(
				state,
				[(preferred) => rollDiceAndMove(state, nextDice, () => 0, preferred)],
				dice.slice(1),
				cards,
				false,
				context,
			);
		}
		case "awaiting-end":
			if (dice.length === 0) return "valid";
			return follow([() => endTurn(state)], dice, cards, false, context);
		case "black-hole-payment": {
			const player = activePlayer(state);
			const paymentActions: Array<(preferred: CardId | undefined) => GameState> = [];
			const thrusterActions: Array<(preferred: CardId | undefined) => GameState> = [];
			if (player.credits >= FUEL_COST) {
				paymentActions.push((preferred) => payFuelAndEscape(state, () => 0, preferred));
			}
			if (player.heldCards.includes("escape-thrusters")) {
				thrusterActions.push((preferred) => useEscapeThrusters(state, () => 0, preferred));
			}
			const results: ReplayResult[] = [];
			if (paymentActions.length > 0) {
				results.push(followDraw(state, paymentActions, dice, cards, false, context));
			}
			if (thrusterActions.length > 0) {
				results.push(followDraw(state, thrusterActions, dice, cards, true, context));
			}
			if (player.blackHoleTurns < BLACK_HOLE_MAX_TURNS) {
				results.push(follow([() => endTurn(state)], dice, cards, false, context));
			}
			return results.length > 0 ? combine(results) : "deferred";
		}
		case "card": {
			const actions: Array<() => GameState> = [() => resolveCard(state, false, () => 0)];
			if (cardById(phase.cardId).keepable) {
				actions.push(() => resolveCard(state, true, () => 0));
			}
			return follow(actions, dice, cards, false, context);
		}
		case "auction":
			return follow(
				[() => dropAuction(state), () => bidAuction(state, auctionMinimumBid(state))],
				dice,
				cards,
				false,
				context,
			);
		case "trade":
			return follow(
				[() => acceptTrade(state), () => declineTrade(state)],
				dice,
				cards,
				false,
				context,
			);
		case "purchase": {
			const actions: Array<() => GameState> = [() => passPurchase(state)];
			if (activePlayer(state).credits >= spaceAt(phase.spaceIndex).basePrice) {
				actions.push(() => buyProperty(state));
			}
			return follow(actions, dice, cards, false, context);
		}
		case "upgrade":
			return follow(
				[() => buildUpgrade(state), () => skipUpgrade(state)],
				dice,
				cards,
				false,
				context,
			);
		case "takeover": {
			const actions: Array<() => GameState> = [() => passTakeover(state)];
			if (activePlayer(state).credits >= phase.price) actions.push(() => buyTakeover(state));
			return follow(actions, dice, cards, false, context);
		}
		case "liquidation": {
			const player = activePlayer(state);
			const actions: Array<() => GameState> = [];
			if (player.credits >= phase.debt) actions.push(() => payDebt(state));
			if (canDeclareBankruptcy(state)) actions.push(() => declareBankruptcy(state));
			if (phase.continuation.kind === "upgrade" && !phase.mutated) {
				actions.push(() => cancelUpgrade(state));
			}
			for (const asset of state.assets) {
				if (asset.ownerId !== player.id || wouldInvalidateUpgrade(state, asset.spaceIndex))
					continue;
				if (asset.tier > 0) actions.push(() => sellUpgrade(state, asset.spaceIndex));
				else if (!asset.mortgaged) actions.push(() => mortgageProperty(state, asset.spaceIndex));
			}
			return follow(actions, dice, cards, false, context);
		}
		case "victory":
			return "valid";
		default: {
			const _exhaustive: never = phase;
			throw new RangeError(`Unknown turn phase: ${String(_exhaustive)}`);
		}
	}
}

function replayKey(state: GameState, dice: readonly Dice[], cards: readonly CardId[]): string {
	const phase = state.phase;
	if (phase.status !== "liquidation" || phase.continuation.kind !== "card") {
		return JSON.stringify([state, dice, cards]);
	}
	const provenance = state.cardDebtProvenance;
	if (!provenance) return JSON.stringify([state, dice, cards]);
	const mutations = [...(provenance.mutations ?? [])].sort((first, second) => {
		const a = JSON.stringify(first);
		const b = JSON.stringify(second);
		return a < b ? -1 : a > b ? 1 : 0;
	});
	const canonicalState: GameState = {
		...state,
		cardDebtProvenance: { ...provenance, mutations },
		phase: {
			...phase,
			continuation: { ...phase.continuation, provenanceHash: undefined },
		},
	};
	return JSON.stringify([canonicalState, dice, cards]);
}

function replay(
	state: GameState,
	dice: readonly Dice[],
	cards: readonly CardId[],
	context: ReplayContext,
): ReplayResult {
	if (cards.length === 0) return "valid";
	if (context.depth >= REPLAY_MAX_DEPTH || context.steps >= REPLAY_MAX_STEPS) {
		return "deferred";
	}
	context.steps += 1;
	const key = replayKey(state, dice, cards);
	const cached = context.memo.get(key);
	if (cached) return cached;
	if (context.visiting.has(key)) return "deferred";
	context.visiting.add(key);
	context.depth += 1;
	let result: ReplayResult;
	try {
		result = replayPhase(state, dice, cards, context);
	} finally {
		context.depth -= 1;
		context.visiting.delete(key);
	}
	context.memo.set(key, result);
	return result;
}

function assertDrawableQueue(state: GameState, queue: readonly CardId[]): void {
	const draws: Record<CardKind, CardId[]> = {
		"cosmic-anomaly": [...state.decks["cosmic-anomaly"].draw],
		"subspace-transmission": [...state.decks["subspace-transmission"].draw],
	};
	const discards: Record<CardKind, CardId[]> = {
		"cosmic-anomaly": [...state.decks["cosmic-anomaly"].discard],
		"subspace-transmission": [...state.decks["subspace-transmission"].discard],
	};
	const held = new Set(state.players.flatMap((player) => player.heldCards));
	for (const preferred of queue) {
		if (held.has(preferred)) continue;
		const kind = cardById(preferred).kind;
		let draw = draws[kind];
		let discard = discards[kind];
		if (draw.length === 0 && discard.length > 0) {
			draw = [...discard];
			discard = [];
		}
		const index = draw.indexOf(preferred);
		if (index < 0) throw new RangeError("Saved card queue is not drawable from the saved decks");
		draw = [...draw.slice(0, index), ...draw.slice(index + 1)];
		discard = [...discard, preferred];
		draws[kind] = draw;
		discards[kind] = discard;
	}
}

export function assertSavedCardQueue(state: GameState, session: SavedCardQueueSession): void {
	const queue = session.cards;
	if (!queue?.length) return;
	if (session.dice?.strict) {
		const context: ReplayContext = {
			memo: new Map(),
			visiting: new Set(),
			steps: 0,
			branches: 0,
			depth: 0,
		};
		const result = replay(state, session.dice.queue, queue, context);
		if (result !== "valid") {
			throw new RangeError("Saved card queue is not drawable from the saved decks");
		}
		if (
			session.dice.queue.length === 0 &&
			(state.phase.status === "awaiting-roll" || state.phase.status === "awaiting-end")
		) {
			assertDrawableQueue(state, queue);
		}
		return;
	}
	assertDrawableQueue(state, queue);
}
