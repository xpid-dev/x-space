import { spaceAt } from "./board";
import { ESCAPE_THRUSTER_ID } from "./card-data";
import { findPlayer, transferCredits, withPlayer } from "./players";
import type {
	CardId,
	GameState,
	MoveEvent,
	Ownership,
	TradeOffer,
	TransitionResult,
} from "./types";

/**
 * Direct Asset Trading (docs/8-milestone-trading-auctions.md §2, M7
 * requirement reversal): credits + un-upgraded Planets/Galaxies + Escape
 * Thrusters move between any two solvent players in one atomic transition.
 *
 * Documented defaults (two-way-door choices, see ENGINEERING.md §1):
 * - Only UN-UPGRADED estates trade: outposts === 0 && starbase === false.
 *   Mortgaged worlds ARE tradable — the mortgage flag travels with the
 *   estate (the new owner inherits the debt obligation, as in the bank's
 *   rules); the UI explains this.
 * - System Bonuses, Starbase eligibility and net worth are derived from
 *   `ownership`, so the atomic ownership flip updates them for free — no
 *   separate bonus bookkeeping exists to desync.
 * - Escape Thrusters are keepable cards (all the same id): moving N of them
 *   removes/inserts N copies of ESCAPE_THRUSTER_ID in `heldCards`.
 * - executeTrade refuses any offer evaluateTrade rejects (throw = bug in the
 *   caller, never a gameplay path: the view layer validates first).
 *
 * Dependency direction: imports only board.ts / card-data.ts / players.ts /
 * types.ts — acyclic with economy/auction/debt.
 */

/** Why an offer is illegal — the view layer maps each to explanatory copy. */
export type TradeRejection =
	| "game-over"
	| "auction-open"
	| "debt-open"
	| "self-trade"
	| "unknown-player"
	| "insolvent"
	| "insufficient-credits"
	| "insufficient-thrusters"
	| "not-owner"
	| "upgraded-space"
	| "duplicate-space"
	| "empty-offer";

function thrustersHeld(state: GameState, playerId: string): number {
	const player = state.players.find((p) => p.id === playerId);
	return player ? player.heldCards.filter((c) => c === ESCAPE_THRUSTER_ID).length : 0;
}

function hasDuplicates(indices: readonly number[]): boolean {
	return new Set(indices).size !== indices.length;
}

/**
 * Validate a trade offer against the live state. Returns null when legal,
 * otherwise the first rejection reason (stable order — the UI copy and tests
 * pin it). Never throws.
 */
export function evaluateTrade(state: GameState, offer: TradeOffer): TradeRejection | null {
	if (state.winnerId !== null) return "game-over";
	if (state.auction !== null) return "auction-open";
	if (state.pendingDebt !== null) return "debt-open";
	if (offer.fromId === offer.toId) return "self-trade";
	const from = state.players.find((p) => p.id === offer.fromId);
	const to = state.players.find((p) => p.id === offer.toId);
	if (!from || !to) return "unknown-player";
	if (from.bankrupt || to.bankrupt) return "insolvent";
	// Malformed numerics (negative or fractional) are rejected as shortfalls:
	// an offer can never mint credits or thrusters out of thin air.
	if (
		!Number.isInteger(offer.creditsFrom) ||
		offer.creditsFrom < 0 ||
		!Number.isInteger(offer.creditsTo) ||
		offer.creditsTo < 0
	)
		return "insufficient-credits";
	if (
		!Number.isInteger(offer.thrustersFrom) ||
		offer.thrustersFrom < 0 ||
		!Number.isInteger(offer.thrustersTo) ||
		offer.thrustersTo < 0
	)
		return "insufficient-thrusters";
	if (offer.creditsFrom > from.credits) return "insufficient-credits";
	if (offer.creditsTo > to.credits) return "insufficient-credits";
	if (offer.thrustersFrom > thrustersHeld(state, offer.fromId)) return "insufficient-thrusters";
	if (offer.thrustersTo > thrustersHeld(state, offer.toId)) return "insufficient-thrusters";
	// Estates: upgraded worlds are explained apart from mere ownership misses.
	const sides: readonly (readonly [readonly number[], string])[] = [
		[offer.spacesFrom, offer.fromId],
		[offer.spacesTo, offer.toId],
	];
	for (const [indices, ownerId] of sides) {
		for (const index of indices) {
			const space = spaceAt(index);
			if (space.kind !== "property" && space.kind !== "galaxy") return "not-owner";
			const own = state.ownership[index];
			if (own !== undefined && (own.outposts > 0 || own.starbase)) return "upgraded-space";
			if (!own || own.ownerId !== ownerId) return "not-owner";
		}
	}
	if (hasDuplicates(offer.spacesFrom) || hasDuplicates(offer.spacesTo)) return "duplicate-space";
	const overlap = offer.spacesFrom.some((index) => offer.spacesTo.includes(index));
	if (overlap) return "duplicate-space";
	const empty =
		offer.creditsFrom === 0 &&
		offer.creditsTo === 0 &&
		offer.spacesFrom.length === 0 &&
		offer.spacesTo.length === 0 &&
		offer.thrustersFrom === 0 &&
		offer.thrustersTo === 0;
	return empty ? "empty-offer" : null;
}

function moveThrusters(
	cards: readonly CardId[],
	count: number,
	direction: "remove" | "add",
): CardId[] {
	const held = [...cards];
	for (let i = 0; i < count; i += 1) {
		if (direction === "remove") {
			const at = held.indexOf(ESCAPE_THRUSTER_ID);
			if (at >= 0) held.splice(at, 1);
		} else {
			held.push(ESCAPE_THRUSTER_ID);
		}
	}
	return held;
}

/** One side's hand after trading: give `given` thrusters, receive `received`. */
function handAfterTrade(held: readonly CardId[], given: number, received: number): CardId[] {
	return moveThrusters(moveThrusters(held, given, "remove"), received, "add");
}

/**
 * Execute an accepted offer in ONE atomic transition: credit transfers,
 * ownership flips (mortgage flags travel), Escape Thruster cards move, and a
 * single `trade-executed` event records the whole deal for the activity log.
 * System Bonuses / Starbase eligibility / net worth derive from ownership —
 * nothing else to update.
 */
export function executeTrade(state: GameState, offer: TradeOffer): TransitionResult {
	const rejection = evaluateTrade(state, offer);
	if (rejection) throw new Error(`illegal trade offer: ${rejection}`);

	const events: MoveEvent[] = [{ type: "trade-executed", ...offer }];
	// Credits: from → to first, then to → from (transferCredits maps the array).
	let players = transferCredits(state, offer.fromId, offer.toId, offer.creditsFrom);
	players = transferCredits({ ...state, players }, offer.toId, offer.fromId, offer.creditsTo);
	// Escape Thrusters leave/enter the hands as keepable card copies: the
	// proposer gives `thrustersFrom` and receives `thrustersTo`; the mirror.
	const from = findPlayer({ ...state, players }, offer.fromId);
	const to = findPlayer({ ...state, players }, offer.toId);
	players = withPlayer({ ...state, players }, offer.fromId, {
		heldCards: handAfterTrade(from.heldCards, offer.thrustersFrom, offer.thrustersTo),
	});
	players = withPlayer({ ...state, players }, offer.toId, {
		heldCards: handAfterTrade(to.heldCards, offer.thrustersTo, offer.thrustersFrom),
	});
	// Ownership flips: the estate record travels whole (mortgaged included).
	const ownership: Record<number, Ownership> = { ...state.ownership };
	for (const index of offer.spacesFrom) {
		const own = ownership[index];
		if (own) ownership[index] = { ...own, ownerId: offer.toId };
	}
	for (const index of offer.spacesTo) {
		const own = ownership[index];
		if (own) ownership[index] = { ...own, ownerId: offer.fromId };
	}
	return {
		state: { ...state, players, ownership },
		events,
	};
}
