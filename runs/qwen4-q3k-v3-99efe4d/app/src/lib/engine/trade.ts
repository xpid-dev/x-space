import { getSpace } from "./board";
import { CARDS } from "./cards";
import type { GameEvent, TransitionResult } from "./events";
import {
	BOARD_SIZE,
	type GameState,
	type Player,
	type PropertyRecord,
	type TradeProposal,
} from "./types";

/**
 * Milestone 7 — Direct Asset Trading, pure and headless. The earlier "no
 * trading" rule is reversed: solvent pilots may swap credits, un-upgraded
 * Planets/Galaxies, and Escape Thrusters before rolling.
 *
 * `validateTrade` is the single gate — `executeTrade` runs it first, so a
 * proposal can never mutate state unless every term is legal. Execution is
 * one atomic rebuild of ownership + credits + kept cards; System Bonus flags
 * and net worth are derived from `ownership`, so they recalculate for free
 * (and a traded world that completes a color pair doubles its rent the moment
 * the deed lands).
 */

/** The outcome of validating a proposal: a reason string when rejected. */
export interface TradeValidation {
	readonly ok: boolean;
	readonly reason: string | null;
}

function fail(reason: string): TradeValidation {
	return { ok: false, reason };
}

/** True when the space at `index` is a tradable deed for its owner. */
function tradableFor(state: GameState, index: number, ownerId: number): string | null {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) return "Unknown world.";
	const space = getSpace(index);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		return "Only planets and galaxies can be traded.";
	}
	const record = state.ownership[index];
	if (record === undefined || record.ownerId !== ownerId) {
		return `${space.name} is not yours to give.`;
	}
	if (record.upgrades !== 0) {
		return `${space.name} is upgraded — sell the Outposts before trading it.`;
	}
	if (record.mortgaged) {
		return `${space.name} is mortgaged — the deed is frozen until the mortgage is cleared.`;
	}
	return null;
}

/**
 * Validates a trade proposal. Rejects: self-trades, bankrupt pilots, credits
 * beyond a hand's balance, unknown/duplicate/foreign/upgraded/mortgaged
 * worlds, thruster counts beyond the kept hand, and empty offers. The reason
 * is UI-ready copy — the Trade dialog shows it verbatim.
 */
export function validateTrade(state: GameState, proposal: TradeProposal): TradeValidation {
	if (state.phase !== "playing") return fail("The match is not running.");
	const proposer = state.players[proposal.proposerId];
	const recipient = state.players[proposal.recipientId];
	if (proposer === undefined || recipient === undefined) return fail("Unknown pilot.");
	if (proposal.proposerId === proposal.recipientId) {
		return fail("A pilot cannot trade with themselves.");
	}
	if (proposer.bankrupt || recipient.bankrupt) {
		return fail("A bankrupt ship cannot trade.");
	}
	if (!Number.isFinite(proposal.creditsA) || proposal.creditsA < 0) {
		return fail("Credit amounts must be zero or more.");
	}
	if (!Number.isFinite(proposal.creditsB) || proposal.creditsB < 0) {
		return fail("Credit amounts must be zero or more.");
	}
	if (proposal.creditsA > proposer.credits) {
		return fail(`${proposer.name} cannot spare ${proposal.creditsA} CR.`);
	}
	if (proposal.creditsB > recipient.credits) {
		return fail(`${recipient.name} cannot pay ${proposal.creditsB} CR.`);
	}
	if (!Number.isInteger(proposal.thrusters) || proposal.thrusters < 0) {
		return fail("Thruster count is invalid.");
	}
	if (proposal.thrusters > proposer.keptCards.length) {
		return fail("That many Escape Thrusters are not in hand.");
	}
	const seenA = new Set<number>();
	for (const index of proposal.spacesA) {
		const problem = tradableFor(state, index, proposal.proposerId);
		if (problem !== null) return fail(problem);
		if (seenA.has(index)) return fail("A world was offered twice.");
		seenA.add(index);
	}
	const seenB = new Set<number>();
	for (const index of proposal.spacesB) {
		const problem = tradableFor(state, index, proposal.recipientId);
		if (problem !== null) return fail(problem);
		if (seenB.has(index)) return fail("A world was requested twice.");
		seenB.add(index);
	}
	const empty =
		proposal.creditsA === 0 &&
		proposal.creditsB === 0 &&
		proposal.spacesA.length === 0 &&
		proposal.spacesB.length === 0 &&
		proposal.thrusters === 0;
	if (empty) return fail("There is nothing to trade.");
	return { ok: true, reason: null };
}

/**
 * Executes an accepted proposal atomically: ownership transfers, credits move
 * both ways, and up to `thrusters` Escape Thrusters leave the proposer's hand
 * (deterministically — the first kept thruster cards). The pending trade is
 * cleared in the same transition. A proposal that fails validation is a no-op.
 */
export function executeTrade(state: GameState, proposal: TradeProposal): TransitionResult {
	if (validateTrade(state, proposal).ok === false) return { state, events: [] };
	const proposer = state.players[proposal.proposerId] as Player;
	const recipientId = proposal.recipientId;

	// One atomic ownership rebuild — derived System Bonus / net worth follow.
	const ownership: Record<number, PropertyRecord> = { ...state.ownership };
	for (const index of proposal.spacesA) {
		const record = ownership[index];
		if (record !== undefined) ownership[index] = { ...record, ownerId: recipientId };
	}
	for (const index of proposal.spacesB) {
		const record = ownership[index];
		if (record !== undefined) ownership[index] = { ...record, ownerId: proposal.proposerId };
	}

	// Escape Thrusters leave the proposer's hand deterministically (first N).
	const moved: string[] = [];
	const keptCards = proposer.keptCards.filter((id) => {
		if (moved.length >= proposal.thrusters) return true;
		if (CARDS[id]?.effect.kind === "keep") {
			moved.push(id);
			return false;
		}
		return true;
	});

	const players = state.players.map((p) => {
		if (p.id === proposal.proposerId) {
			return {
				...p,
				credits: p.credits - proposal.creditsA + proposal.creditsB,
				keptCards,
			};
		}
		if (p.id === recipientId) {
			return { ...p, credits: p.credits + proposal.creditsA - proposal.creditsB };
		}
		return p;
	});

	return {
		state: { ...state, players, ownership, pendingTrade: null },
		events: [
			{
				kind: "trade-executed",
				proposerId: proposal.proposerId,
				recipientId,
				creditsA: proposal.creditsA,
				creditsB: proposal.creditsB,
				spacesA: [...proposal.spacesA],
				spacesB: [...proposal.spacesB],
				thrusters: proposal.thrusters,
			},
		],
	};
}

/**
 * Ends a pending negotiation without executing it: the recipient declines
 * (both pilots are recorded) or the proposer withdraws. `pendingTrade` is the
 * only lock these transitions release, so the turn can never stall on a dead
 * offer — every path out of `pendingTrade` funnels through here or `executeTrade`.
 */
export function declineTrade(state: GameState, proposal: TradeProposal): TransitionResult {
	const events: GameEvent[] = [
		{
			kind: "trade-declined",
			proposerId: proposal.proposerId,
			recipientId: proposal.recipientId,
		},
	];
	return { state: { ...state, pendingTrade: null }, events };
}

/** The proposer pulls their own offer back before it is resolved. */
export function withdrawTrade(state: GameState, proposal: TradeProposal): TransitionResult {
	const events: GameEvent[] = [{ kind: "trade-withdrawn", proposerId: proposal.proposerId }];
	return { state: { ...state, pendingTrade: null }, events };
}
