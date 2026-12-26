/**
 * Pure AI decision helpers — profile constants, pair completion, upgrade
 * refunds, mortgage candidates. Shared by the live decision tree (ai.ts),
 * the auction/trade evaluators (ai-auction.ts) and the headless simulation
 * policy (simulate.ts) so the three never drift apart.
 *
 * Zero Svelte, DOM, Math.random or localStorage: pure functions of state.
 */

import { BOARD, BOARD_INDEX_MAP } from "./board";
import { isBuyable, mortgageValue, outpostRefund, starbaseRefund } from "./economy";
import type { GameState } from "./types";

/* ── Profile constants (shared) ── */

export type AiProfileId = "conservative" | "aggressive";

export const DEFAULT_AI_PROFILE: AiProfileId = "aggressive";

export const AI_PROFILE_IDS: readonly AiProfileId[] = ["conservative", "aggressive"] as const;

export function isAiProfileId(value: unknown): value is AiProfileId {
	return value === "conservative" || value === "aggressive";
}

/** Conservative cash buffer — policy constant, never engine pricing. */
export const AI_BUFFER_CREDITS = 300;

/* ── Pair completion ── */

/**
 * The landed/taken property would complete the AI's color pair — either the
 * AI already owns the other property in the pair.
 */
export function wouldCompletePair(state: GameState, index: number, playerId: number): boolean {
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return false;
	const pair = BOARD.filter((s) => s.type === "property" && s.group === space.group);
	if (pair.length < 2) return false;
	const other = pair.find((s) => s.index !== index);
	return !!other && state.ownership[other.index]?.ownerId === playerId;
}

/* ── Refund / mortgage candidates ── */

/** Highest-refund owned property (any upgrade). Null when nothing sells. */
export function bestUpgradeRefundSpace(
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
export function bestMortgageSpace(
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
