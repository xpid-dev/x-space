/**
 * Direct Asset Trading — pure, headless engine. Zero Svelte/DOM imports.
 *
 * Tradable: credits, un-upgraded (tier 0) unmortgaged Planets/Galaxies,
 * and Escape Thrusters. Execution is atomic: re-validated, then credits,
 * ownership, and held cards swap in one immutable transition. System
 * Bonus, Galaxy rent, Starbase eligibility, and net worth are all
 * derived from ownership, so a trade cannot leave a stale flag behind.
 */

import { spaceAt } from "./board";
import { ESCAPE_THRUSTERS_ID } from "./cards";
import { galaxyCount, isPriced, pairPartner } from "./economy";
import { aiProfileById } from "./setup";
import { type ActionResult, BOARD_SIZE, type GameState } from "./types";

export interface TradeBundle {
	credits: number;
	spaces: number[];
	thrusters: number;
}

export interface TradeOffer {
	proposerId: number;
	recipientId: number;
	proposerGives: TradeBundle;
	recipientGives: TradeBundle;
}

export const EMPTY_BUNDLE: TradeBundle = { credits: 0, spaces: [], thrusters: 0 };

function bundleIsEmpty(bundle: TradeBundle): boolean {
	return bundle.credits === 0 && bundle.spaces.length === 0 && bundle.thrusters === 0;
}

function validBundle(bundle: unknown): bundle is TradeBundle {
	if (typeof bundle !== "object" || bundle === null || Array.isArray(bundle)) return false;
	const b = bundle as Record<string, unknown>;
	return (
		typeof b.credits === "number" &&
		Number.isInteger(b.credits) &&
		b.credits >= 0 &&
		Array.isArray(b.spaces) &&
		b.spaces.every((s) => Number.isInteger(s) && s >= 0 && s < BOARD_SIZE) &&
		typeof b.thrusters === "number" &&
		Number.isInteger(b.thrusters) &&
		b.thrusters >= 0
	);
}

function checkBundle(
	state: GameState,
	giverId: number,
	recipientId: number,
	bundle: TradeBundle,
	seen: Set<number>,
): string | null {
	const giver = state.players[giverId];
	if (!giver) return "giver unavailable";
	if (bundle.credits > giver.credits) return "insufficient credits";
	if (bundle.thrusters > 0) {
		if (bundle.thrusters > giver.heldCards.filter((c) => c === ESCAPE_THRUSTERS_ID).length) {
			return "not enough Escape Thrusters";
		}
		const recipient = state.players[recipientId];
		if (recipient?.heldCards.includes(ESCAPE_THRUSTERS_ID)) {
			return "recipient already holds Escape Thrusters";
		}
	}
	for (const index of bundle.spaces) {
		if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
			return "invalid space index";
		}
		if (seen.has(index)) return "duplicate or overlapping space in trade";
		seen.add(index);
		const space = spaceAt(index);
		if (!isPriced(space)) return "space is not tradable";
		const owned = state.properties[index];
		if (!owned || owned.ownerId !== giverId) return "space not owned by giver";
		if (owned.tier > 0) return "upgraded properties cannot be traded";
		if (owned.mortgaged) return "mortgaged properties cannot be traded";
	}
	return null;
}

export function validateTrade(
	state: GameState,
	offer: TradeOffer,
): { ok: boolean; reason?: string } {
	if (!offer || typeof offer !== "object") return { ok: false, reason: "invalid offer" };
	if (offer.proposerId === offer.recipientId)
		return { ok: false, reason: "cannot trade with yourself" };
	if (offer.proposerId !== state.currentPlayerIndex) {
		return { ok: false, reason: "only the current player can propose a trade" };
	}
	const proposer = state.players[offer.proposerId];
	const recipient = state.players[offer.recipientId];
	if (!proposer || !recipient) return { ok: false, reason: "player unavailable" };
	if (proposer.bankrupt || recipient.bankrupt)
		return { ok: false, reason: "bankrupt players cannot trade" };
	if (!validBundle(offer.proposerGives) || !validBundle(offer.recipientGives)) {
		return { ok: false, reason: "invalid trade bundle" };
	}
	if (bundleIsEmpty(offer.proposerGives) && bundleIsEmpty(offer.recipientGives)) {
		return { ok: false, reason: "trade must exchange something" };
	}
	const seen = new Set<number>();
	const giverError =
		checkBundle(state, offer.proposerId, offer.recipientId, offer.proposerGives, seen) ??
		checkBundle(state, offer.recipientId, offer.proposerId, offer.recipientGives, seen);
	if (giverError) return { ok: false, reason: giverError };
	return { ok: true };
}

export function executeTrade(state: GameState, offer: TradeOffer): ActionResult {
	const check = validateTrade(state, offer);
	if (!check.ok) return { state, ok: false, reason: check.reason };
	const players = state.players.map((p) => ({ ...p, heldCards: [...p.heldCards] }));
	const proposer = players[offer.proposerId];
	const recipient = players[offer.recipientId];
	if (!proposer || !recipient) return { state, ok: false, reason: "player unavailable" };
	proposer.credits += offer.recipientGives.credits - offer.proposerGives.credits;
	recipient.credits += offer.proposerGives.credits - offer.recipientGives.credits;
	for (let n = 0; n < offer.proposerGives.thrusters; n++) {
		const at = proposer.heldCards.indexOf(ESCAPE_THRUSTERS_ID);
		if (at >= 0) proposer.heldCards.splice(at, 1);
		recipient.heldCards.push(ESCAPE_THRUSTERS_ID);
	}
	for (let n = 0; n < offer.recipientGives.thrusters; n++) {
		const at = recipient.heldCards.indexOf(ESCAPE_THRUSTERS_ID);
		if (at >= 0) recipient.heldCards.splice(at, 1);
		proposer.heldCards.push(ESCAPE_THRUSTERS_ID);
	}
	const properties = { ...state.properties };
	for (const index of offer.proposerGives.spaces) {
		properties[index] = { ownerId: offer.recipientId, tier: 0, mortgaged: false };
	}
	for (const index of offer.recipientGives.spaces) {
		properties[index] = { ownerId: offer.proposerId, tier: 0, mortgaged: false };
	}
	return { state: { ...state, players, properties }, ok: true };
}

/**
 * Value of `bundle` to `playerId` if they receive it: credits at face,
 * each space at list price plus a bounded synergy bonus (pair-completion
 * +25%, Galaxy collection +10%), Escape Thrusters at ¢150 flat.
 */
export function tradeValue(state: GameState, playerId: number, bundle: TradeBundle): number {
	let total = bundle.credits + bundle.thrusters * 150;
	for (const index of bundle.spaces) {
		if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) continue;
		const space = spaceAt(index);
		if (!isPriced(space)) continue;
		let value = space.price;
		if (space.kind === "property") {
			const partnerIndex = pairPartner(space);
			if (
				partnerIndex !== undefined &&
				state.properties[partnerIndex]?.ownerId === playerId &&
				!state.properties[partnerIndex]?.mortgaged
			) {
				value += Math.round(space.price * 0.25);
			}
		} else if (galaxyCount(state, playerId) >= 1) {
			value += Math.round(space.price * 0.1);
		}
		total += value;
	}
	return total;
}

/** Whether an AI recipient accepts `offer` (proposer is the human). */
export function evaluateAiTrade(state: GameState, offer: TradeOffer): boolean {
	const recipient = state.players[offer.recipientId];
	if (recipient?.controller !== "ai" || recipient.bankrupt) return false;
	const received = tradeValue(state, recipient.id, offer.proposerGives);
	const given = tradeValue(state, recipient.id, offer.recipientGives);
	const postCredits =
		recipient.credits + offer.proposerGives.credits - offer.recipientGives.credits;
	if (postCredits < aiProfileById(recipient.aiProfile).reserveCredits) return false;
	return received - given >= -25;
}
