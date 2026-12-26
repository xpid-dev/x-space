/**
 * Core economy rules for Space Monopoly — buying, rent, upgrades, liquidation,
 * bankruptcy and victory. Pure TypeScript: no Svelte, no DOM, no Math.random.
 *
 * All functions are immutable: they return a new GameState (or the unchanged
 * input state reference) and never mutate their input. Invalid transitions
 * are no-ops — they return the input state untouched (never partial writes).
 */

import { BOARD, BOARD_INDEX_MAP } from "./board";
import { withLog } from "./log";
import { isBlocked } from "./pending";
import { nextActiveIndex, resolveWinner } from "./turn-order";
import type { GalaxySpace, GameState, PropertySpace, Space, SpaceOwnership } from "./types";

/* ── Constants (single source of truth for pricing, rent and refunds) ── */

/** Outpost cost ratio of the base price (rounded to the nearest 5 credits). */
export const OUTPOST_COST_RATIO = 0.35;
/** Starbase cost ratio of the base price (rounded to the nearest 5 credits). */
export const STARBASE_COST_RATIO = 1.6;
/** Starbase rent scaling: round(rentTiers[2] * STARBASE_RENT_RATIO). */
export const STARBASE_RENT_RATIO = 1.6;
/** System Bonus: full color-pair doubles the final rent at any upgrade level. */
export const SYSTEM_BONUS_MULTIPLIER = 2;
/** Refund when selling an outpost/starbase back: 50% of the cost. */
export const RESELL_RATIO = 0.5;
/** Mortgage payout: 50% of the base price (rounded to the nearest 5). */
export const MORTGAGE_RATIO = 0.5;
/** Galaxies pay rent scaled by the owner's total galaxy count: [0, 25, 50, 100, 200]. */
export const GALAXY_RENT_TIERS = [0, 25, 50, 100, 200] as const;
/** Buy price for a galaxy (galaxies are top-tier win assets). */
export const GALAXY_BASE_PRICE = 300;
/** Max Outposts on a single property (1–3). */
export const MAX_OUTPOSTS = 3;

/** Round to the nearest 5 credits (min 5). Documented rounding mode. */
export function round5(credits: number): number {
	return Math.max(5, Math.round(credits / 5) * 5);
}

/* ── Pricing / rent ── */

export function isBuyable(space: Space): space is PropertySpace | GalaxySpace {
	return space.type === "property" || space.type === "galaxy";
}

export function buyPrice(space: PropertySpace | GalaxySpace): number {
	return space.type === "property" ? space.basePrice : GALAXY_BASE_PRICE;
}

export function outpostCost(space: PropertySpace): number {
	return round5(space.basePrice * OUTPOST_COST_RATIO);
}

export function starbaseCost(space: PropertySpace): number {
	return round5(space.basePrice * STARBASE_COST_RATIO);
}

export function outpostRefund(space: PropertySpace): number {
	return round5(outpostCost(space) * RESELL_RATIO);
}

export function starbaseRefund(space: PropertySpace): number {
	return round5(starbaseCost(space) * RESELL_RATIO);
}

export function mortgageValue(space: PropertySpace | GalaxySpace): number {
	return round5(buyPrice(space) * MORTGAGE_RATIO);
}

/** Base rent for an unbuilt property: round(rentTiers[0] / 2). */
export function baseRent(space: PropertySpace): number {
	return Math.round(space.rentTiers[0] / 2);
}

/** Full color pair owned by the same owner? (both properties in the group). */
export function systemPairComplete(state: GameState, space: PropertySpace): boolean {
	const ownership = state.ownership[space.index];
	if (!ownership) return false;
	const pair = BOARD.filter((s) => s.type === "property" && s.group === space.group);
	return (
		pair.length > 0 && pair.every((s) => state.ownership[s.index]?.ownerId === ownership.ownerId)
	);
}

/** Number of galaxies owned by `ownerId` (counting this galaxy). */
export function galaxiesOwned(state: GameState, ownerId: number): number {
	return BOARD.filter((s) => s.type === "galaxy" && state.ownership[s.index]?.ownerId === ownerId)
		.length;
}

/** Late-round rent scaling (M4 balance fix): from round 21, +25% per 2 rounds (cap 8×). Base prices unchanged. */
export function escalationMultiplier(round: number): number {
	if (round <= 20) return 1;
	const steps = Math.floor((round - 20) / 2);
	return Math.min(1 + steps * 0.25, 8);
}

/** What a property/galaxy pays in rent given current ownership and the round. */
export function rentFor(state: GameState, index: number): number {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return 0;
	const ownership = state.ownership[index];
	if (!ownership) return 0;

	const escalation = escalationMultiplier(state.round);
	if (space.type === "galaxy") {
		const count = galaxiesOwned(state, ownership.ownerId);
		const tier = GALAXY_RENT_TIERS[Math.min(Math.max(count, 1), GALAXY_RENT_TIERS.length - 1)];
		return Math.round(tier * escalation);
	}

	const pair = systemPairComplete(state, space);
	let base: number;
	if (ownership.starbase) {
		base = Math.round(space.rentTiers[2] * STARBASE_RENT_RATIO);
	} else if (ownership.outposts === 0) {
		base = baseRent(space);
	} else {
		base = space.rentTiers[Math.min(ownership.outposts, MAX_OUTPOSTS) - 1];
	}
	const effective = pair ? base * SYSTEM_BONUS_MULTIPLIER : base;
	return Math.round(effective * escalation);
}

export interface UpgradeAvailability {
	outposts: number;
	starbase: boolean;
	maxOutposts: number;
	pairComplete: boolean;
	starbaseUnlocked: boolean;
	outpostCost: number | null;
	starbaseCost: number | null;
	canOutpost: boolean;
	canStarbase: boolean;
}

/**
 * What can be built on `index` right now? Differences the UI drives off.
 * Galaxies are intentionally always empty (no outposts/starbases).
 */
export function upgradeAvailability(
	state: GameState,
	index: number,
	playerId?: number,
): UpgradeAvailability {
	const space = BOARD_INDEX_MAP.get(index);
	const empty: UpgradeAvailability = {
		outposts: 0,
		starbase: false,
		maxOutposts: MAX_OUTPOSTS,
		pairComplete: false,
		starbaseUnlocked: false,
		outpostCost: null,
		starbaseCost: null,
		canOutpost: false,
		canStarbase: false,
	};
	if (space?.type !== "property") return empty;
	const ownership = state.ownership[index];
	if (!ownership) return empty;
	const activeId = playerId ?? state.currentPlayerIndex;
	const active = state.players[activeId];
	if (!active) return empty;
	const pairComplete = systemPairComplete(state, space);
	const starbaseUnlocked = pairComplete && !ownership.starbase;
	const outpostCostValue = outpostCost(space);
	const starbaseCostValue = starbaseCost(space);
	const canOutpost =
		ownership.ownerId === activeId &&
		!ownership.starbase &&
		ownership.outposts < MAX_OUTPOSTS &&
		active.credits >= outpostCostValue;
	const canStarbase =
		ownership.ownerId === activeId && starbaseUnlocked && active.credits >= starbaseCostValue;
	return {
		outposts: ownership.outposts,
		starbase: ownership.starbase,
		maxOutposts: MAX_OUTPOSTS,
		pairComplete,
		starbaseUnlocked,
		outpostCost: outpostCostValue,
		starbaseCost: starbaseCostValue,
		canOutpost,
		canStarbase,
	};
}

/* ── Transitions (immutable) ── */

/** Buy `index` for `playerId` (default: active player). No-op if unowned/invalid. */
export function buyProperty(
	state: GameState,
	index: number,
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return state;
	if (state.ownership[index]) return state;
	const player = state.players[playerId];
	if (!player || player.bankrupt || state.winnerIndex !== null) return state;
	const price = buyPrice(space);
	if (player.credits < price) return state;

	const nextPlayers = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits - price } : { ...p },
	);
	const nextOwnership: GameState["ownership"] = {
		...state.ownership,
		[index]: { ownerId: playerId, outposts: 0, starbase: false } satisfies SpaceOwnership,
	};
	const entry = `${player.name} bought ${space.name} for ${price} CR`;
	const base = withLog({ ...state, ownership: nextOwnership, players: nextPlayers }, entry);
	return base;
}

/**
 * Build upgrades on an owned property. `kind: "auto"` prefers the Starbase
 * (when unlocked) and otherwise the next Outpost. Galaxies never upgrade.
 */
export function upgradeProperty(
	state: GameState,
	index: number,
	kind: "auto" | "outpost" | "starbase",
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return state;
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId !== playerId) return state;
	const player = state.players[playerId];
	if (!player || player.bankrupt || state.winnerIndex !== null) return state;

	const availability = upgradeAvailability(state, index, playerId);
	const resolvedKind =
		kind === "auto"
			? availability.canStarbase
				? "starbase"
				: availability.canOutpost
					? "outpost"
					: null
			: kind;
	if (!resolvedKind) return state;

	if (resolvedKind === "outpost") {
		if (!availability.canOutpost) return state;
		const cost = outpostCost(space);
		const nextPlayers = state.players.map((p) =>
			p.id === playerId ? { ...p, credits: p.credits - cost } : { ...p },
		);
		const nextOwnership = {
			...state.ownership,
			[index]: { ...ownership, outposts: ownership.outposts + 1 },
		};
		const base = withLog(
			{ ...state, ownership: nextOwnership, players: nextPlayers },
			`${player.name} built an Outpost on ${space.name} (${cost} CR)`,
		);
		return base;
	}

	// starbase — the 4th tier, unlocked by the full color pair. Building a
	// Starbase converts existing Outposts (outposts reset to 0).
	if (!availability.canStarbase) return state;
	const cost = starbaseCost(space);
	const nextPlayers = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits - cost } : { ...p },
	);
	const nextOwnership = {
		...state.ownership,
		[index]: { ...ownership, outposts: 0, starbase: true },
	};
	return withLog(
		{ ...state, ownership: nextOwnership, players: nextPlayers },
		`${player.name} built a Starbase on ${space.name} (${cost} CR)`,
	);
}

/** Sell one upgrade back at 50% value. Outposts must be below the Starbase tier. */
export function sellUpgrade(
	state: GameState,
	index: number,
	kind: "outpost" | "starbase",
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return state;
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId !== playerId) return state;
	const player = state.players[playerId];

	if (kind === "outpost") {
		if (ownership.outposts <= 0 || ownership.starbase) return state;
		const refund = outpostRefund(space);
		const nextPlayers = state.players.map((p) =>
			p.id === playerId ? { ...p, credits: p.credits + refund } : { ...p },
		);
		const nextOwnership = {
			...state.ownership,
			[index]: { ...ownership, outposts: ownership.outposts - 1 },
		};
		return withLog(
			{ ...state, ownership: nextOwnership, players: nextPlayers },
			`${player.name} sold an Outpost on ${space.name} (+${refund} CR)`,
		);
	}

	if (!ownership.starbase) return state;
	const refund = starbaseRefund(space);
	const nextPlayers = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits + refund } : { ...p },
	);
	const nextOwnership = { ...state.ownership, [index]: { ...ownership, starbase: false } };
	return withLog(
		{ ...state, ownership: nextOwnership, players: nextPlayers },
		`${player.name} sold a Starbase on ${space.name} (+${refund} CR)`,
	);
}

/** Sell every upgrade on a property in a single transition (used by Liquidation). */
export function sellAllUpgrades(
	state: GameState,
	index: number,
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return state;
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId !== playerId) return state;
	const player = state.players[playerId];
	const refund =
		ownership.outposts * outpostRefund(space) + (ownership.starbase ? starbaseRefund(space) : 0);
	if (refund <= 0) return state;
	const nextPlayers = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits + refund } : { ...p },
	);
	const nextOwnership = {
		...state.ownership,
		[index]: { ...ownership, outposts: 0, starbase: false },
	};
	return withLog(
		{ ...state, ownership: nextOwnership, players: nextPlayers },
		`${player.name} sold all upgrades on ${space.name} (+${refund} CR)`,
	);
}

/** Mortgage a property: release ownership and pay 50% of the base price. */
export function mortgageProperty(
	state: GameState,
	index: number,
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (!space || !isBuyable(space)) return state;
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId !== playerId) return state;
	const player = state.players[playerId];
	const value = mortgageValue(space);
	const nextOwnership = { ...state.ownership };
	delete nextOwnership[index];
	const nextPlayers = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits + value } : { ...p },
	);
	return withLog(
		{ ...state, ownership: nextOwnership, players: nextPlayers },
		`${player.name} mortgaged ${space.name} (+${value} CR)`,
	);
}

/**
 * Pay rent from the active player to the creditor. Atomic: insufficient
 * funds → the unchanged state is returned (no partial transfer, no log entry).
 */
export function payRent(
	state: GameState,
	creditorId: number,
	amount: number,
	landedOnName?: string,
): { state: GameState; paid: boolean } {
	if (isBlocked(state)) return { state, paid: false };
	const activeIdx = state.currentPlayerIndex;
	if (creditorId === activeIdx) return { state, paid: false };
	const active = state.players[activeIdx];
	const creditor = state.players[creditorId];
	if (!active || !creditor) return { state, paid: false };
	if (active.bankrupt || creditor.bankrupt) return { state, paid: false };
	if (amount <= 0 || active.credits < amount) return { state, paid: false };

	const nextPlayers = state.players.map((p) => {
		if (p.id === activeIdx) return { ...p, credits: p.credits - amount };
		if (p.id === creditorId) return { ...p, credits: p.credits + amount };
		return { ...p };
	});
	const entry = landedOnName
		? `${active.name} landed on ${landedOnName} — paid ${amount} CR → ${creditor.name}`
		: `${active.name} paid ${amount} CR → ${creditor.name}`;
	return { state: withLog({ ...state, players: nextPlayers }, entry), paid: true };
}

/**
 * Declare bankruptcy: release every space owned by the player, transfer any
 * remaining credits to the creditor, and skip the player in turn order.
 * Winner detection (1 active player) is applied via the canonical resolver.
 * The turn advances past the bankrupt player via the shared nextActiveIndex.
 */
export function declareBankruptcy(
	state: GameState,
	playerId: number = state.currentPlayerIndex,
	creditorId?: number,
): GameState {
	if (isBlocked(state)) return state;
	const player = state.players[playerId];
	if (!player || player.bankrupt || state.winnerIndex !== null) return state;
	const target = creditorId ?? selectCreditor(state, playerId);
	if (target === null || target === playerId) return state;
	const creditor = state.players[target];
	if (!creditor || creditor.bankrupt) return state;

	const transferred = player.credits;
	const nextOwnership = { ...state.ownership };
	for (const key of Object.keys(nextOwnership)) {
		if (nextOwnership[Number(key)].ownerId === playerId) delete nextOwnership[Number(key)];
	}
	const nextPlayers = state.players.map((p) => {
		if (p.id === playerId)
			return { ...p, bankrupt: true, credits: 0, inBlackHole: false, blackHoleTurns: 0 };
		if (p.id === target) return { ...p, credits: p.credits + transferred };
		return { ...p };
	});

	let next: GameState = { ...state, players: nextPlayers, ownership: nextOwnership };
	next = withLog(
		next,
		`${player.name} went bankrupt — ${transferred} CR transferred to ${creditor.name}`,
	);
	next = { ...next, currentPlayerIndex: nextActiveIndex(next, playerId) };

	const winner = resolveWinner(next);
	if (winner.winnerIndex !== null && next.winnerIndex === null) {
		const winnerPlayer = winner.players[winner.winnerIndex];
		next = withLog(
			{ ...next, winnerIndex: winner.winnerIndex },
			`${winnerPlayer?.name ?? "Player"} wins the match!`,
		);
	} else {
		next = winner;
	}
	return next;
}

/** Pick the creditor for a bankruptcy: the owner of the landed space, else any active player. */
function selectCreditor(state: GameState, playerId: number): number | null {
	const landedIndex = state.lastMove?.to;
	if (landedIndex !== undefined && landedIndex !== null) {
		const ownership = state.ownership[landedIndex];
		if (ownership && ownership.ownerId !== playerId) return ownership.ownerId;
	}
	const active = state.players.find((p) => p.id !== playerId && !p.bankrupt);
	return active ? active.id : null;
}

// Hostile Takeover + net worth live in ./takeover (single source of truth);
// re-exported here so existing consumers (game.ts, stores, tests) keep working.
export { netWorth, TAKEOVER_MULTIPLIER, takeoverPrice, takeoverProperty } from "./takeover";
