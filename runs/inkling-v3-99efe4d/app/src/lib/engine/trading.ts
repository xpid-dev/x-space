/**
 * Direct Asset Trading — the pure engine for exchanging credits and
 * un-upgraded spaces (+ Escape Thrusters) between players.
 *
 * Rules (deterministic, deadlock-free, atomic):
 *  - Sender must be the active player, non-bankrupt, before the turn starts
 *    or during turn management; recipient must be another non-bankrupt seat.
 *  - `give` (sender → recipient) and `want` (recipient → sender) must both
 *    transfer at least something with positive value — a zero-value offer is
 *    rejected.
 *  - Credits must be within both wallets; spaces must be owned by the right
 *    side; properties must be un-upgraded (outposts === 0, no starbase);
 *    galaxies are always tradable; thrusters within the holder's count.
 *  - `acceptTrade` re-validates and commits atomically — any invalid offer
 *    is a no-op (the unchanged state reference is returned).
 *
 * Value model (pure, shared with the AI layer):
 *  - Credits: face value.
 *  - Property/Galaxy: buyPrice, ×1.5 if the receiving side would own the full
 *    color pair (pair-completing synergy), galaxies ×1.25 plus a stack bonus
 *    for each additional galaxy the receiver already holds.
 *  - Thrusters: THUSTER_VALUE each.
 *
 * Net worth / System Bonus / Starbase remain derived from ownership — the
 * trade only swaps state; the everything derived from it is recomputed
 * canonically by the existing economic rules. Pure TypeScript: no Svelte,
 * no DOM.
 */

import { BOARD_INDEX_MAP } from "./board";
import { buyPrice, isBuyable, round5 } from "./economy";
import { withLog } from "./log";
import { isBlocked } from "./pending";
import type { GameState, SpaceOwnership, TradeAssets, TradeState } from "./types";

/* ── Constants ── */

/** Value of a single Escape Thrusters card (fair-value anchor). */
export const THUSTER_VALUE = 100;
/** Pair-completing synergy multiplier for a property received. */
export const PAIR_COMPLETING_MULTIPLIER = 1.5;
/** Galaxy synergy: flat 1.25× plus a stack bonus per additional galaxy held. */
export const GALAXY_STACK_BONUS = 0.25;
/** Galaxies always trade at base value × 1.25 (no synergy yet). */
export const GALAXY_BASE_MULTIPLIER = 1.25;

/* ── Value ── */

/** Value of a space received by `recipientId` (side that receives it). */
export function spaceTradeValue(state: GameState, index: number, recipientId: number): number {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return 0;
	const price = buyPrice(space);
	if (space.type === "property") {
		// Pair-completing: if the recipient already owns the other property of
		// the group, the pair becomes complete exactly by receiving this one.
		const group = space.group;
		const sameGroup = [...BOARD_INDEX_MAP.values()].filter(
			(s) => s.type === "property" && s.group === group,
		);
		const other = sameGroup.find((s) => s.index !== index);
		const pairCompleting = other ? state.ownership[other.index]?.ownerId === recipientId : false;
		return pairCompleting ? round5(price * PAIR_COMPLETING_MULTIPLIER) : round5(price);
	}
	// Galaxy — flat premium + stack bonus per additional galaxy the receiver
	// already holds.
	const galaxiesHeld = [...BOARD_INDEX_MAP.values()].filter(
		(s) => s.type === "galaxy" && state.ownership[s.index]?.ownerId === recipientId,
	).length;
	return round5(price * GALAXY_BASE_MULTIPLIER + price * GALAXY_STACK_BONUS * galaxiesHeld);
}

/** Value of a set of assets from the perspective of the side receiving them. */
export function tradeValue(state: GameState, assets: TradeAssets, recipientId: number): number {
	let value = Math.max(0, assets.credits);
	for (const index of assets.spaces) {
		value += spaceTradeValue(state, index, recipientId);
	}
	value += Math.max(0, assets.thrusters) * THUSTER_VALUE;
	return value;
}

/** True when an asset set is empty (neither side transfers anything). */
export function isEmptyAssets(assets: TradeAssets): boolean {
	return assets.credits === 0 && assets.spaces.length === 0 && assets.thrusters === 0;
}

/* ── Validation ── */

export interface TradeValidation {
	ok: boolean;
	reason?: string;
}

function isValidAssetsShape(assets: TradeAssets): boolean {
	if (!Number.isInteger(assets.credits) || assets.credits < 0) return false;
	if (!Number.isInteger(assets.thrusters) || assets.thrusters < 0) return false;
	if (!Array.isArray(assets.spaces)) return false;
	if (assets.spaces.length > 27) return false;
	const seen = new Set<number>();
	for (const i of assets.spaces) {
		if (!Number.isInteger(i) || i < 0 || i > 27) return false;
		if (seen.has(i)) return false;
		seen.add(i);
	}
	return true;
}

function spacesOwnedBy(state: GameState, ownerId: number, spaces: number[]): boolean {
	return spaces.every((i) => state.ownership[i]?.ownerId === ownerId);
}

function isTradeableSpace(state: GameState, index: number): boolean {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return false;
	const ownership = state.ownership[index];
	if (!ownership) return false;
	if (space.type === "galaxy") return true;
	// Properties: un-upgraded only (outposts === 0 and no starbase).
	return ownership.outposts === 0 && !ownership.starbase;
}

/**
 * Validate a trade offer against the current state. Pure — never mutates.
 * Both sides must transfer at least something.
 */
export function validateTradeOffer(
	state: GameState,
	sender: number,
	recipient: number,
	give: TradeAssets,
	want: TradeAssets,
	opts?: { allowPending?: boolean },
): TradeValidation {
	if (!opts?.allowPending && isBlocked(state)) {
		return { ok: false, reason: "match is held by a pending resolution" };
	}
	if (state.winnerIndex !== null) return { ok: false, reason: "match is over" };
	if (sender === recipient) return { ok: false, reason: "cannot trade with yourself" };
	if (sender !== state.currentPlayerIndex)
		return { ok: false, reason: "only the active player can offer a trade" };

	const senderPlayer = state.players[sender];
	const recipientPlayer = state.players[recipient];
	if (!senderPlayer || !recipientPlayer) return { ok: false, reason: "invalid seat" };
	if (senderPlayer.bankrupt || recipientPlayer.bankrupt)
		return { ok: false, reason: "bankrupt players cannot trade" };

	if (!isValidAssetsShape(give) || !isValidAssetsShape(want))
		return { ok: false, reason: "malformed trade assets" };
	if (isEmptyAssets(give) && isEmptyAssets(want)) return { ok: false, reason: "nothing to trade" };
	if (isEmptyAssets(give)) return { ok: false, reason: "you must give something" };
	if (isEmptyAssets(want)) return { ok: false, reason: "you must want something" };

	// Sender side: credits + spaces + thrusters within the sender's wallet.
	if (give.credits > senderPlayer.credits)
		return { ok: false, reason: "you cannot give more credits than you hold" };
	if (give.thrusters > senderPlayer.escapeThrusters)
		return { ok: false, reason: "you cannot give more thrusters than you hold" };
	if (!spacesOwnedBy(state, sender, give.spaces))
		return { ok: false, reason: "you do not own the spaces you give" };
	for (const i of give.spaces) {
		if (!isTradeableSpace(state, i))
			return { ok: false, reason: "traded planets must be un-upgraded" };
	}

	// Recipient side: same checks for the want.
	if (want.credits > recipientPlayer.credits)
		return { ok: false, reason: "the recipient cannot give that many credits" };
	if (want.thrusters > recipientPlayer.escapeThrusters)
		return { ok: false, reason: "the recipient cannot give that many thrusters" };
	if (!spacesOwnedBy(state, recipient, want.spaces))
		return { ok: false, reason: "the recipient does not own the spaces they give" };
	for (const i of want.spaces) {
		if (!isTradeableSpace(state, i))
			return { ok: false, reason: "traded planets must be un-upgraded" };
	}

	return { ok: true };
}

/* ── Transitions ── */

/**
 * Create a pending trade offer (sender = active player). Returns the state
 * unchanged with a reason when the offer is invalid.
 */
export function createTradeOffer(
	state: GameState,
	recipient: number,
	give: TradeAssets,
	want: TradeAssets,
): { state: GameState; ok: boolean; reason?: string } {
	const sender = state.currentPlayerIndex;
	const validation = validateTradeOffer(state, sender, recipient, give, want);
	if (!validation.ok) return { state, ok: false, reason: validation.reason };
	const trade: TradeState = {
		sender,
		recipient,
		give: { ...give, spaces: [...give.spaces] },
		want: { ...want, spaces: [...want.spaces] },
		status: "offered",
	};
	return { state: { ...state, pendingTrade: trade }, ok: true };
}

/**
 * Accept the pending trade. Re-validates (single source of truth), swaps
 * the assets atomically, clears the pending state and logs the exchange.
 */
export function acceptTrade(state: GameState): { state: GameState; ok: boolean } {
	const trade = state.pendingTrade;
	if (!trade) return { state, ok: false };
	const validation = validateTradeOffer(
		state,
		trade.sender,
		trade.recipient,
		trade.give,
		trade.want,
		{ allowPending: true },
	);
	if (!validation.ok) return { state, ok: false };

	const sender = state.players[trade.sender];
	const recipient = state.players[trade.recipient];
	if (!sender || !recipient) return { state, ok: false };

	const nextOwnership: GameState["ownership"] = { ...state.ownership };
	// Move the spaces given/wanted.
	for (const i of trade.give.spaces) {
		const ownership: SpaceOwnership = { ownerId: trade.recipient, outposts: 0, starbase: false };
		nextOwnership[i] = ownership;
	}
	for (const i of trade.want.spaces) {
		nextOwnership[i] = { ownerId: trade.sender, outposts: 0, starbase: false };
	}

	const nextPlayers = state.players.map((p) => {
		if (p.id === trade.sender) {
			return {
				...p,
				credits: p.credits - trade.give.credits + trade.want.credits,
				// Note: p.escapeThrusters decreased by trade.give.thrusters then
				// increased by trade.want.thrusters — clamped >= 0 by validation.
				escapeThrusters: Math.max(
					0,
					p.escapeThrusters - trade.give.thrusters + trade.want.thrusters,
				),
			};
		}
		if (p.id === trade.recipient) {
			return {
				...p,
				credits: p.credits + trade.give.credits - trade.want.credits,
				escapeThrusters: Math.max(
					0,
					p.escapeThrusters + trade.give.thrusters - trade.want.thrusters,
				),
			};
		}
		return { ...p };
	});

	const entry = `${sender.name} traded ${summarizeAssets(trade.give)} with ${recipient.name} for ${summarizeAssets(trade.want)}`;
	const base = { ...state, players: nextPlayers, ownership: nextOwnership, pendingTrade: null };
	return { state: withLog(base, entry), ok: true };
}

/** Decline the pending trade — clears it, logs the decline. */
export function declineTrade(state: GameState): { state: GameState; ok: boolean } {
	const trade = state.pendingTrade;
	if (!trade) return { state, ok: false };
	const sender = state.players[trade.sender];
	const recipient = state.players[trade.recipient];
	if (!sender || !recipient) return { state, ok: false };
	const entry = `${recipient.name} declined the trade offer`;
	const base = { ...state, pendingTrade: null };
	return { state: withLog(base, entry), ok: true };
}

function summarizeAssets(assets: TradeAssets): string {
	const parts: string[] = [];
	if (assets.credits > 0) parts.push(`${assets.credits} CR`);
	for (const i of assets.spaces) {
		const space = BOARD_INDEX_MAP.get(i);
		parts.push(space?.name ?? `space ${i}`);
	}
	if (assets.thrusters > 0) parts.push(`${assets.thrusters} Escape Thrusters`);
	return parts.join(" + ") || "nothing";
}
