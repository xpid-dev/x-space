import { BOARD, spaceAt } from "./board";
import { canMortgageAt, canSellAt } from "./economy";
import type { AiProfileId, GameState, PlayerState } from "./types";

/**
 * AI profile dials and pure evaluation helpers (extracted from ai.ts in M8
 * so the decision module stays lean): every risk dial of the Conservative
 * and Aggressive strategy profiles, plus the leaf evaluations the decision
 * logic in ai.ts builds on (pair/galaxy synergy, reserve thresholds,
 * liquidation ordering).
 *
 * Profile contract (docs/7-milestone-ai-opponents.md §2):
 * - **Conservative** is the extracted M4/M5 balance-bot policy VERBATIM — the
 *   pinned balance simulations replay through this path with identical RNG
 *   consumption (reserves 100/150/250/200, BOARD-order liquidation, ride-out
 *   Black Hole traps). Do not "improve" it without re-pinning those sims.
 * - **Aggressive** diverges on every dial: thinner reserves, pair-completion
 *   and fleet-synergy buy bonuses, low takeover threshold, paid Black Hole
 *   escapes, lowest-impact-first liquidation, tighter redeem slack.
 *
 * Determinism: every helper here is a pure function of (state, profile); the
 * injected `rng` is used ONLY for documented Aggressive tie-breaks
 * (equal-impact liquidation candidates), so seeded runs replay identically.
 *
 * Dependency direction: one-way — ai.ts (the decision engine) imports this
 * module, never the reverse. Engine purity (zero Svelte/DOM/localStorage
 * imports) is pinned by the ai.test.ts source scan across both files.
 */

/** Injected RNG — seeded (mulberry32) in tests and simulations. */
export type AiRng = () => number;

/* ── Conservative dials (the extracted balance bot, verbatim) ──────────── */
const CONSERVATIVE_BUY_RESERVE = 100;
const CONSERVATIVE_BUILD_RESERVE = 150;
const CONSERVATIVE_STARBASE_RESERVE = 250;
const CONSERVATIVE_REDEEM_RESERVE = 200;
/** Conservative pilots only seize a planet when drowning in credits. */
const CONSERVATIVE_TAKEOVER_SLACK = 600;

/* ── Aggressive dials ───────────────────────────────────────────────────── */
const AGGRESSIVE_BUY_RESERVE = 40;
/** Pair completion is worth spending down to zero reserve for. */
const AGGRESSIVE_BUILD_RESERVE = 50;
const AGGRESSIVE_STARBASE_RESERVE = 100;
const AGGRESSIVE_REDEEM_RESERVE = 50;
const AGGRESSIVE_TAKEOVER_SLACK = 50;
/** Aggressive pilots buy their way out of the Black Hole above this buffer. */
export const AGGRESSIVE_FUEL_BUFFER = 200;

/* ── Orbital auction dials (M7 — new behavior for BOTH profiles; the frozen
 * landing/debt/escape policies above stay verbatim). ──────────────────── */
/** Conservative pilots keep this cushion while bidding. */
const CONSERVATIVE_AUCTION_RESERVE = 50;
/** Aggressive pilots bid down to a thin buffer. */
const AGGRESSIVE_AUCTION_RESERVE = 10;
/** Escape Thrusters are worth this much per card in trade valuation. */
export const THRUSTER_TRADE_VALUE = 60;
/** A galaxy joins/leaves the fleet rent table for this much (per profile). */
const GALAXY_TRADE_VALUE_CONSERVATIVE = 25;
const GALAXY_TRADE_VALUE_AGGRESSIVE = 40;

/** True when owning `spaceIndex` would complete the buyer's color pair. */
export function completesPair(state: GameState, playerId: string, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	return BOARD.some((mate) => {
		if (mate.kind !== "property" || mate.index === spaceIndex) return false;
		if (mate.colorGroup !== space.colorGroup) return false;
		const own = state.ownership[mate.index];
		return own?.ownerId === playerId && !own.mortgaged;
	});
}

/** True when mortgaging `spaceIndex` would break an intact color pair. */
export function breaksPair(state: GameState, playerId: string, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	return BOARD.some((mate) => {
		if (mate.kind !== "property" || mate.index === spaceIndex) return false;
		if (mate.colorGroup !== space.colorGroup) return false;
		const own = state.ownership[mate.index];
		return own?.ownerId === playerId && !own.mortgaged;
	});
}

export function galaxiesOwned(state: GameState, playerId: string): number {
	let count = 0;
	for (const space of BOARD) {
		if (space.kind !== "galaxy") continue;
		if (state.ownership[space.index]?.ownerId === playerId) count += 1;
	}
	return count;
}

export function buyReserveFor(
	profile: AiProfileId,
	state: GameState,
	active: PlayerState,
	spaceIndex: number,
): number {
	if (profile === "conservative") return CONSERVATIVE_BUY_RESERVE;
	const space = spaceAt(spaceIndex);
	if (space.kind === "galaxy") {
		// Fleet synergy: each owned warp gate raises the rent tier, so later
		// gates are worth paying slightly more for (bounded at −20 cr).
		return AGGRESSIVE_BUY_RESERVE - 10 * Math.min(galaxiesOwned(state, active.id), 2);
	}
	return completesPair(state, active.id, spaceIndex) ? 0 : AGGRESSIVE_BUY_RESERVE;
}

export function buildReserveFor(profile: AiProfileId): number {
	return profile === "conservative" ? CONSERVATIVE_BUILD_RESERVE : AGGRESSIVE_BUILD_RESERVE;
}

export function starbaseReserveFor(profile: AiProfileId): number {
	return profile === "conservative" ? CONSERVATIVE_STARBASE_RESERVE : AGGRESSIVE_STARBASE_RESERVE;
}

export function redeemReserveFor(profile: AiProfileId): number {
	return profile === "conservative" ? CONSERVATIVE_REDEEM_RESERVE : AGGRESSIVE_REDEEM_RESERVE;
}

/** The takeover slack for a profile: conservative only seizes when drowning. */
export function takeoverSlackFor(profile: AiProfileId): number {
	return profile === "conservative" ? CONSERVATIVE_TAKEOVER_SLACK : AGGRESSIVE_TAKEOVER_SLACK;
}

/** The auction reserve for a profile (both profiles bid; cushions differ). */
export function auctionReserveFor(profile: AiProfileId): number {
	return profile === "conservative" ? CONSERVATIVE_AUCTION_RESERVE : AGGRESSIVE_AUCTION_RESERVE;
}

/** Deterministic pick among equal-impact candidates (the only rng use). */
export function pickTied(candidates: readonly number[], rng: AiRng): number {
	if (candidates.length <= 1) return candidates[0] ?? -1;
	const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
	return candidates[index] ?? -1;
}

/** Buyable spaces the active player holds structures on (sell candidates). */
export function sellCandidates(state: GameState, active: PlayerState): number[] {
	const out: number[] = [];
	for (const space of BOARD) {
		if (space.kind !== "property") continue; // galaxies carry no structures
		if (canSellAt(state, space.index) && state.ownership[space.index]?.ownerId === active.id) {
			out.push(space.index);
		}
	}
	return out;
}

/** Unencumbered, structure-free estates the active player could mortgage. */
export function mortgageCandidates(state: GameState, active: PlayerState): number[] {
	const out: number[] = [];
	for (const space of BOARD) {
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		if (canMortgageAt(state, space.index) && state.ownership[space.index]?.ownerId === active.id) {
			out.push(space.index);
		}
	}
	return out;
}

export function priceOf(index: number): number {
	const space = spaceAt(index);
	return space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
}

/**
 * Liquidation ordering. Conservative sells/mortgages in BOARD order (the
 * pinned bot's exact semantics). Aggressive liquidates lowest-impact assets
 * first: cheapest planet's structures before dearer ones, and mortgages that
 * don't break an intact color pair before those that do; equal-impact ties
 * break through the injected rng.
 */
export function liquidationOrder(
	profile: AiProfileId,
	candidates: readonly number[],
	impactOf: (index: number) => number,
	rng: AiRng,
): number {
	if (profile === "conservative") return candidates[0] ?? -1;
	let best = candidates[0] ?? -1;
	let bestImpact = impactOf(best);
	const tied: number[] = [best];
	for (const index of candidates.slice(1)) {
		const impact = impactOf(index);
		if (impact < bestImpact) {
			best = index;
			bestImpact = impact;
			tied.length = 0;
			tied.push(index);
		} else if (impact === bestImpact) {
			tied.push(index);
		}
	}
	return tied.length > 1 ? pickTied(tied, rng) : best;
}

/** Per-profile galaxy trade value (fleet rent table joins/leaves). */
export function galaxyTradeValue(profile: AiProfileId): number {
	return profile === "aggressive" ? GALAXY_TRADE_VALUE_AGGRESSIVE : GALAXY_TRADE_VALUE_CONSERVATIVE;
}
