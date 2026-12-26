/**
 * Deterministic AI Pilots — the pure decision layer for Space Monopoly.
 * Zero Svelte, DOM, Math.random or localStorage: every decision is a pure
 * function of the match state plus the AI's memory. The engine is the single
 * source of truth for rules; this module only chooses WHICH existing
 * transition to apply next (Buy/Pass, upgrades, Black Hole escape, hostile
 * takeover and liquidation). Two deterministic profiles: conservative
 * (waits for a safe buffer, pair/galaxy opportunities, single-gap mortgages)
 * and aggressive (afford anything, mortgage repeatedly).
 * Memory freshness is the CALLER's concern: `isAnchored` reports whether
 * the memory still belongs to the current move / player.
 */

import { BOARD, BOARD_INDEX_MAP } from "./board";
import { useEscapeThrusters } from "./cards";
import {
	buyPrice,
	buyProperty,
	declareBankruptcy,
	isBuyable,
	mortgageProperty,
	mortgageValue,
	outpostRefund,
	rentFor,
	sellAllUpgrades,
	starbaseRefund,
	takeoverProperty,
	upgradeAvailability,
	upgradeProperty,
} from "./economy";
import { AUTO_PAUSE_TURN, endTurn, FUEL_COST, payBlackHoleFuel } from "./game";
import { decideLanding, settleRent } from "./landing";
import type { GameState, MoveRecord } from "./types";

/* ── Public types ── */

export type AiProfileId = "conservative" | "aggressive";

/** Minimal seat shape — view-layer meta only, never engine state. */
export type SeatConfig = { kind: "human" } | { kind: "ai"; profile: AiProfileId };

export const DEFAULT_AI_PROFILE: AiProfileId = "aggressive";

export const AI_PROFILE_IDS: readonly AiProfileId[] = ["conservative", "aggressive"] as const;

export function isAiProfileId(value: unknown): value is AiProfileId {
	return value === "conservative" || value === "aggressive";
}

export function humanSeat(): SeatConfig {
	return { kind: "human" };
}

/** Every seat config is well-formed for a match of `count` seats. */
export function isValidSeats(value: unknown, count: number): value is SeatConfig[] {
	if (!Array.isArray(value) || value.length !== count || count < 2 || count > 4) return false;
	return value.every((seat) => isValidSeat(seat));
}

function isValidSeat(value: unknown): value is SeatConfig {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const keys = Object.keys(value as Record<string, unknown>).sort();
	if (keys.join("|") === "kind") {
		return (value as SeatConfig & { kind: string }).kind === "human";
	}
	if (keys.join("|") === "kind|profile") {
		const seat = value as { kind: string; profile: unknown };
		return seat.kind === "ai" && isAiProfileId(seat.profile);
	}
	return false;
}

/**
 * Normalise a seat list against an expected player count: yields exactly
 * `count` valid seats, falling back to Human seats for anything missing or
 * malformed. Pure — the Setup screen is responsible for the full UI path.
 */
export function resolveSeats(value: unknown, count: number): SeatConfig[] {
	const seats = Array.isArray(value) ? value : [];
	return Array.from({ length: count }, (_, i) => {
		const seat = seats[i];
		return isValidSeat(seat) ? (seat as SeatConfig) : humanSeat();
	});
}

/** Discriminated union — one action per AI decision step. */
export type AiAction =
	| { type: "roll" }
	| { type: "dismissCard" }
	| { type: "settle" }
	| { type: "endTurn" }
	| { type: "buy" }
	| { type: "skipBuy" }
	| { type: "upgrade" }
	| { type: "skipUpgrade" }
	| { type: "takeover" }
	| { type: "skipTakeover" }
	| { type: "thrusters" }
	| { type: "payFuel" }
	| { type: "sellUpgrades"; index: number }
	| { type: "mortgage"; index: number }
	| { type: "bankrupt" };

/**
 * Per-turn decision memory — caller-owned, reset on fresh turns. Declines
 * are recorded per move so the same landing can never re-open the same
 * dialog in a loop (buyDeclined / upgradeSkipped / takeoverDeclined), and
 * `rentPaid` guards against a double rent settlement.
 */
export interface AiMemory {
	/** The move this memory is anchored to (null while truly fresh). */
	move: MoveRecord | null;
	/** The active player this memory was anchored to. */
	player: number;
	buyDeclined: boolean;
	upgradeSkipped: boolean;
	takeoverDeclined: boolean;
	rentPaid: boolean;
}

export function freshAiMemory(): AiMemory {
	return {
		move: null,
		player: -1,
		buyDeclined: false,
		upgradeSkipped: false,
		takeoverDeclined: false,
		rentPaid: false,
	};
}

export function anchorAiMemory(state: GameState): AiMemory {
	return {
		move: state.lastMove,
		player: state.currentPlayerIndex,
		buyDeclined: false,
		upgradeSkipped: false,
		takeoverDeclined: false,
		rentPaid: false,
	};
}

/** True while the memory belongs to the current turn (same move, same player). */
export function isAnchored(state: GameState, memory: AiMemory): boolean {
	return (
		memory.move !== null &&
		memory.player === state.currentPlayerIndex &&
		memory.move === state.lastMove
	);
}

/** Conservative cash buffer — policy constant, never engine pricing. */
export const AI_BUFFER_CREDITS = 300;

/* ── Decision helpers (pure) ── */

/**
 * The landed/taken property would complete the AI's color pair — either the
 * AI already owns the other property in the pair.
 */
function wouldCompletePair(state: GameState, index: number, playerId: number): boolean {
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return false;
	const pair = BOARD.filter((s) => s.type === "property" && s.group === space.group);
	if (pair.length < 2) return false;
	const other = pair.find((s) => s.index !== index);
	return !!other && state.ownership[other.index]?.ownerId === playerId;
}

/** Highest-refund owned property (any upgrade). Null when nothing sells. */
function bestUpgradeRefundSpace(
	state: GameState,
	playerId: number,
): { index: number; refund: number } | null {
	let best: { index: number; refund: number } | null = null;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const ownership = state.ownership[index];
		if (ownership.ownerId !== playerId) continue;
		const space = BOARD_INDEX_MAP.get(index);
		if (space?.type !== "property") continue;
		const refund =
			(ownership.outposts ?? 0) * outpostRefund(space) +
			(ownership.starbase ? starbaseRefund(space) : 0);
		if (refund > 0 && (!best || refund > best.refund)) best = { index, refund };
	}
	return best;
}

/** Highest-value owned buyable space (mortgage candidate). Null when empty. */
function bestMortgageSpace(
	state: GameState,
	playerId: number,
): { index: number; value: number } | null {
	let best: { index: number; value: number } | null = null;
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		const ownership = state.ownership[index];
		if (ownership.ownerId !== playerId) continue;
		const space = BOARD_INDEX_MAP.get(index);
		if (!space || !isBuyable(space)) continue;
		const value = mortgageValue(space);
		if (value > 0 && (!best || value > best.value)) best = { index, value };
	}
	return best;
}

/* ── The decision tree ── */

/**
 * Decide the next AI action for the current turn.
 *
 * The `seat` argument is the seat config of the CURRENTLY ACTIVE player
 * (the caller resolves it from the match meta). Returns null when there is
 * nothing to do — the turn is complete or the seat is a human.
 *
 * Order: transcript card → fresh-turn roll → engine trapped rules → shared
 * landing resolution (buy / upgrade / hostile / paid / unaffordable).
 * Every decline is recorded in `memory` by the caller so the same landing
 * can never be re-decided identically in a loop.
 */
export function decideAiAction(
	state: GameState,
	seat: SeatConfig,
	memory: AiMemory,
): AiAction | null {
	if (state.winnerIndex !== null) return null;
	if (seat.kind !== "ai") return null;
	const activeIdx = state.currentPlayerIndex;
	const active = state.players[activeIdx];
	if (!active || active.bankrupt) return null;
	const profile = seat.profile;

	// Fresh turn — the first action is the roll. The caller anchors the
	// memory to the new move after the roll commits.
	if (!isAnchored(state, memory)) {
		return { type: "roll" };
	}

	// A pending card dialog is dismissed before any landing resolution.
	if (state.lastCard) return { type: "dismissCard" };

	const move = state.lastMove;
	// Fuel-escape moves (roll 0) settle instantly — no dialog, straight to end turn.
	if (!move) return { type: "endTurn" };
	if (move.roll === 0) return { type: "endTurn" };

	// Black Hole — the player is still trapped (single source of truth).
	if (active.inBlackHole) {
		if (active.escapeThrusters > 0) return { type: "thrusters" };
		if (active.blackHoleTurns >= AUTO_PAUSE_TURN) {
			// 3rd+ trapped turn: the engine auto-pays fuel if affordable — rolling
			// is the right call there. An unaffordable player is never auto-freed,
			// so each roll can only gamble on doubles (1 in 6 — unbounded spin from
			// an uncapped controller); ending the turn is the human's bail-out.
			if (active.credits < FUEL_COST) return { type: "endTurn" };
			return { type: "roll" };
		}
		// Conservative bails out early with fuel; aggressive keeps rolling for doubles.
		if (profile === "conservative" && active.credits >= FUEL_COST) return { type: "payFuel" };
		return { type: "roll" };
	}

	const decision = decideLanding(state, !memory.takeoverDeclined);

	switch (decision.outcome) {
		case "buy": {
			const space = BOARD_INDEX_MAP.get(move.to);
			if (!space || !isBuyable(space)) return { type: "endTurn" };
			if (memory.buyDeclined) return { type: "endTurn" };
			const price = buyPrice(space);
			if (active.credits < price) return { type: "skipBuy" };
			if (profile === "aggressive") return { type: "buy" };
			// Conservative: pair-completing / galaxy always, else safe buffer required.
			const postBuy = active.credits - price;
			const isGalaxy = space.type === "galaxy";
			const pairCompleting =
				space.type === "property" && wouldCompletePair(state, space.index, activeIdx);
			if (pairCompleting || isGalaxy || postBuy >= AI_BUFFER_CREDITS) return { type: "buy" };
			return { type: "skipBuy" };
		}
		case "upgrade": {
			const space = BOARD_INDEX_MAP.get(move.to);
			if (space?.type !== "property") return { type: "endTurn" };
			if (memory.upgradeSkipped) return { type: "endTurn" };
			const availability = upgradeAvailability(state, space.index, activeIdx);
			const cost = availability.canStarbase
				? availability.starbaseCost
				: availability.canOutpost
					? availability.outpostCost
					: null;
			if (cost === null || cost === undefined) return { type: "endTurn" };
			if (active.credits < cost) return { type: "skipUpgrade" };
			const postSpend = active.credits - cost;
			if (profile === "aggressive") return { type: "upgrade" };
			if (postSpend >= AI_BUFFER_CREDITS) return { type: "upgrade" };
			return { type: "skipUpgrade" };
		}
		case "hostile": {
			const space = BOARD_INDEX_MAP.get(move.to);
			if (!space) return { type: "endTurn" };
			if (profile === "aggressive") return { type: "takeover" };
			// Conservative takes over only to complete a color pair.
			if (wouldCompletePair(state, space.index, activeIdx)) return { type: "takeover" };
			return { type: "skipTakeover" };
		}
		case "paid": {
			if (memory.rentPaid) return { type: "endTurn" };
			return { type: "settle" };
		}
		case "unaffordable": {
			// Liquidation policy — sell the most expensive upgrades first.
			const upgrade = bestUpgradeRefundSpace(state, activeIdx);
			if (upgrade) return { type: "sellUpgrades", index: upgrade.index };
			const mortgage = bestMortgageSpace(state, activeIdx);
			if (!mortgage) return { type: "bankrupt" };
			if (profile === "conservative") {
				// Conservative mortgages only when a single mortgage closes the gap.
				const rent = rentFor(state, move.to);
				if (active.credits + mortgage.value >= rent) {
					return { type: "mortgage", index: mortgage.index };
				}
				return { type: "bankrupt" };
			}
			// Aggressive keeps mortgaging until the rent is covered.
			return { type: "mortgage", index: mortgage.index };
		}
		default:
			// "none" — nothing owed; the turn is over.
			return { type: "endTurn" };
	}
}

/* ── Applying a decision (pure) ── */

export interface AiApplyResult {
	state: GameState;
	/** For "settle" only — true when rent was actually paid. */
	paid?: boolean;
}

/**
 * Apply a decision to the current state using the canonical engine
 * transitions. `rollFn` is the caller's dice roll (store/sim); every other
 * action is a pure engine transition. Skip actions are memory-only — they
 * return the unchanged state (the caller records the decline).
 */
export function applyAiAction(
	state: GameState,
	action: AiAction,
	rollFn: (state: GameState) => GameState,
): AiApplyResult {
	switch (action.type) {
		case "roll":
			return { state: rollFn(state) };
		case "dismissCard":
			return { state: { ...state, lastCard: null } };
		case "settle": {
			const result = settleRent(state);
			return { state: result.state, paid: result.paid };
		}
		case "endTurn":
			return { state: endTurn(state) };
		case "buy": {
			const to = state.lastMove?.to ?? -1;
			return { state: buyProperty(state, to, state.currentPlayerIndex) };
		}
		case "upgrade": {
			const to = state.lastMove?.to ?? -1;
			return { state: upgradeProperty(state, to, "auto", state.currentPlayerIndex) };
		}
		case "takeover": {
			const to = state.lastMove?.to ?? -1;
			return { state: takeoverProperty(state, to, state.currentPlayerIndex) };
		}
		case "thrusters":
			return { state: useEscapeThrusters(state, state.currentPlayerIndex) };
		case "payFuel":
			return { state: payBlackHoleFuel(state) };
		case "sellUpgrades":
			return { state: sellAllUpgrades(state, action.index, state.currentPlayerIndex) };
		case "mortgage":
			return { state: mortgageProperty(state, action.index, state.currentPlayerIndex) };
		case "bankrupt":
			return { state: declareBankruptcy(state, state.currentPlayerIndex) };
		default:
			// skip* — memory-only declines; no engine transition.
			return { state };
	}
}

/**
 * Run the AI's turn to completion (or the diagnostic guard). The caller owns
 * the RNG streams; every transition is canonical. `rollFn` mirrors the
 * sim/store roll (dice + cards streams).
 *
 * Terminal actions: "endTurn" (the outer loop drives the next player),
 * "bankrupt" (the engine already advanced past the bankrupt player — see
 * the sim's REV-1 guard) and a set winner. The 64-iteration guard is
 * diagnostic; hitting it marks the turn as stalled.
 */
export interface AiTurnResult {
	state: GameState;
	/** Total rolls performed during this turn. */
	rolls: number;
	/** True when the diagnostic guard fired — a finding, not a pass. */
	guardTripped: boolean;
}

export function settleAiTurn(
	state: GameState,
	seat: SeatConfig,
	rollFn: (state: GameState) => GameState,
	maxIterations = 64,
): AiTurnResult {
	let memory = freshAiMemory();
	let rolls = 0;
	let state2 = state;
	for (let i = 0; i < maxIterations; i++) {
		if (state2.winnerIndex !== null) return { state: state2, rolls, guardTripped: false };
		if (!isAnchored(state2, memory)) memory = freshAiMemory();
		const action = decideAiAction(state2, seat, memory);
		if (!action) return { state: state2, rolls, guardTripped: false };
		if (action.type === "roll") rolls++;
		const result = applyAiAction(state2, action, rollFn);
		state2 = result.state;
		switch (action.type) {
			case "roll":
				memory = anchorAiMemory(state2);
				break;
			case "settle":
				memory.rentPaid = result.paid === true;
				break;
			case "skipBuy":
				memory.buyDeclined = true;
				break;
			case "skipUpgrade":
				memory.upgradeSkipped = true;
				break;
			case "skipTakeover":
				memory.takeoverDeclined = true;
				break;
			case "endTurn":
			case "bankrupt":
				return { state: state2, rolls, guardTripped: false };
			default:
				break;
		}
	}
	return { state: state2, rolls, guardTripped: true };
}
