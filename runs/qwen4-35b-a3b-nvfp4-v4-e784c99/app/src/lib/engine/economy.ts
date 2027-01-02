/**
 * Pure economy engine — purchasing, rent, and on-landing upgrades
 * (docs/3-milestone-economy.md §1–3). Zero Svelte/DOM; every function
 * returns a fresh settled state plus view-layer events. Liquidation and
 * bankruptcy live in economy-liquidation.ts.
 *
 * Documented two-way-door defaults:
 *  - Outpost cost = 25% of tile price, Starbase = 50% (rounded to 5 CR).
 *  - Sell-back = 50% of build cost; mortgage value = 50% of tile price.
 *  - Mortgaging requires zero structures; mortgaged tiles collect no rent.
 *  - Starbase requires the full color pair + 3 outposts already built.
 *  - The System Bonus doubles base rent only and never stacks with
 *    structures (outposts/starbase scale independently from the base).
 */

import { openAuction } from "./auction";
import { BOARD, GALAXY_RENT, getSpace } from "./board";
import { appendLog } from "./log";
import { clonePlayers, playerAt } from "./players";
import type { GameState, Player, TurnEvent, TurnOutcome } from "./types";

// Shared seat helpers live in players.ts (auction/trade need them without
// importing economy); re-exported here for the existing consumers.
export { clonePlayers, playerAt };

export const MAX_OUTPOSTS = 3;
export const OUTPOST_COST_RATIO = 0.25;
export const STARBASE_COST_RATIO = 0.5;
export const SELL_BACK_RATIO = 0.5;
export const MORTGAGE_RATIO = 0.5;
/** Hostile Takeover: buy a rival's un-upgraded sector for 2× base price (M3). */
export const TAKEOVER_PRICE_MULTIPLE = 2;

function roundTo5(value: number): number {
	return Math.round(value / 5) * 5;
}

export function outpostCost(price: number): number {
	return Math.max(5, roundTo5(price * OUTPOST_COST_RATIO));
}

export function starbaseCost(price: number): number {
	return Math.max(10, roundTo5(price * STARBASE_COST_RATIO));
}

export function sellBack(value: number): number {
	return Math.max(1, Math.round(value * SELL_BACK_RATIO));
}

export function mortgageValue(price: number): number {
	return Math.max(5, roundTo5(price * MORTGAGE_RATIO));
}

/** True when the tile's color pair is fully owned by the same commander. */
export function holdsPair(state: GameState, tile: number): boolean {
	const space = getSpace(tile);
	if (space.kind !== "property") return false;
	const holding = state.ownership[tile];
	if (!holding) return false;
	const partner = BOARD.find(
		(s) => s.kind === "property" && s.group === space.group && s.index !== tile,
	);
	if (!partner) return false;
	return state.ownership[partner.index]?.ownerId === holding.ownerId;
}

/**
 * Stellar Activity escalation (M4 balance pass — docs/5-milestone-polish.md §4).
 * The Earth grant keeps early fleets solvent, so late-round rent scales
 * +1× every 20 rounds — transparent, deterministic, and documented in the
 * Flight Manual and Sector Dossier — instead of a hidden cap or the
 * optional Turn Limit. Unbounded growth guarantees elimination even in
 * near-symmetric 2P grinds; real matches rarely pass round ~80 (×4).
 */
export function rentEscalation(round: number): number {
	return 1 + Math.floor(round / 20);
}

/**
 * Galaxy (Warp Gate) rent scales by unmortgaged Galaxies owned:
 * 1 → 25, 2 → 50, 3 → 100, 4 → 200 CR (GALAXY_RENT).
 */
export function galaxyRentFor(state: GameState, ownerId: number): number {
	let owned = 0;
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== ownerId || holding.mortgaged) continue;
		if (getSpace(Number(key)).kind === "galaxy") owned += 1;
	}
	return owned > 0 ? (GALAXY_RENT[Math.min(owned, GALAXY_RENT.length) - 1] ?? 0) : 0;
}

/**
 * Live rent for a tile claim, or null when no rent is due (unowned,
 * mortgaged, or not a rentable space). Tiers: starbase → t[5], outposts
 * n → t[1+n], full color pair without structures → t[1], else base t[0].
 * Stellar Activity escalation scales the due rent by round (rentEscalation).
 */
export function computeRent(state: GameState, tile: number): number | null {
	const space = getSpace(tile);
	const holding = state.ownership[tile];
	if (!holding || holding.mortgaged) return null;
	const escalation = rentEscalation(state.round);
	if (space.kind === "galaxy") return galaxyRentFor(state, holding.ownerId) * escalation;
	if (space.kind !== "property") return null;
	const tiers = space.rentTiers;
	if (holding.starbase) return (tiers[5] ?? 0) * escalation;
	if (holding.outposts > 0) return (tiers[1 + holding.outposts] ?? 0) * escalation;
	const base = holdsPair(state, tile) ? (tiers[1] ?? 0) : (tiers[0] ?? 0);
	return base * escalation;
}

export interface UpgradeOptions {
	readonly canOutpost: boolean;
	readonly canStarbase: boolean;
	readonly outpostCost: number;
	readonly starbaseCost: number;
}

/**
 * What the landing commander may build on their own tile right now, or null
 * when the tile hosts no upgrades (not theirs, mortgaged, galaxy, or a
 * maxed/unaffordable mix — the Upgrade prompt only opens when something
 * is actually buildable).
 */
export function upgradeOptions(state: GameState, tile: number): UpgradeOptions | null {
	const space = getSpace(tile);
	if (space.kind !== "property") return null;
	const me = playerAt(state.players, state.currentPlayerIndex);
	const holding = state.ownership[tile];
	if (!holding || holding.ownerId !== me.id || holding.mortgaged) return null;
	const oCost = outpostCost(space.price);
	const sCost = starbaseCost(space.price);
	const canOutpost = holding.outposts < MAX_OUTPOSTS && me.credits >= oCost;
	const canStarbase =
		!holding.starbase &&
		holding.outposts >= MAX_OUTPOSTS &&
		holdsPair(state, tile) &&
		me.credits >= sCost;
	if (!canOutpost && !canStarbase) return null;
	return { canOutpost, canStarbase, outpostCost: oCost, starbaseCost: sCost };
}

export type PendingAction =
	| { readonly kind: "none" }
	| { readonly kind: "buy"; readonly tile: number }
	| { readonly kind: "upgrade"; readonly tile: number }
	| { readonly kind: "takeover"; readonly tile: number }
	| { readonly kind: "card"; readonly tile: number }
	| { readonly kind: "liquidation" };

/**
 * Hostile Takeover offer (M3 modifier): landing on a rival's un-upgraded,
 * unmortgaged property lets the lander buy it from the owner for 2× base
 * price instead of paying rent. Only offered when the takeover is
 * affordable — a lander who could only scrape together rent is never
 * pushed into liquidation by the offer itself (rfc-review #2).
 */
export function takeoverOffer(
	state: GameState,
	tile: number,
): { readonly amount: number; readonly ownerId: number } | null {
	if (!state.modifiers.hostileTakeover) return null;
	const space = getSpace(tile);
	if (space.kind !== "property") return null;
	const holding = state.ownership[tile];
	if (!holding || holding.mortgaged || holding.outposts > 0 || holding.starbase) return null;
	const me = playerAt(state.players, state.currentPlayerIndex);
	if (holding.ownerId === me.id) return null;
	const amount = space.price * TAKEOVER_PRICE_MULTIPLE;
	if (me.credits < amount) return null;
	return { amount, ownerId: holding.ownerId };
}

/**
 * Derived prompt for the view layer (never stored — always recomputed).
 * The Upgrade prompt stays open for the whole landing decision even once
 * nothing is buildable (REV-1): build() deliberately keeps the phase open,
 * so the prompt must remain committable until the view layer closes it
 * (DONE/Escape, or its self-close beat committing skipUpgrade). Gating the
 * prompt on upgradeOptions instead would unmount the dialog without a
 * commit and strand the match in awaitingLandingAction. The Takeover prompt
 * is likewise always committable: ACCEPT buys, DECLINE falls back to rent.
 */
export function pendingAction(state: GameState): PendingAction {
	if (state.phase === "awaitingCard") {
		return { kind: "card", tile: playerAt(state.players, state.currentPlayerIndex).pos };
	}
	if (state.phase === "awaitingLandingAction") {
		const tile = playerAt(state.players, state.currentPlayerIndex).pos;
		if (!state.ownership[tile]) return { kind: "buy", tile };
		if (takeoverOffer(state, tile)) return { kind: "takeover", tile };
		return { kind: "upgrade", tile };
	}
	if (state.phase === "awaitingLiquidation") return { kind: "liquidation" };
	return { kind: "none" };
}

/**
 * Post-arrival landing resolution (called by the view layer once the flight
 * choreography settles — the engine itself never animates). Card spaces open
 * the deck draw; unowned rentable tiles open Buy/Pass; own tiles open the
 * Upgrade prompt when a Hostile Takeover isn't on the table; rival tiles
 * offer the takeover, transfer rent immediately, or open liquidation when
 * the rent is unaffordable. A fee debt captured earlier (fuel) keeps
 * priority.
 */
export function resolveLanding(state: GameState): TurnOutcome {
	if (state.phase !== "rolling") {
		throw new Error(`resolveLanding called outside the rolling phase (${state.phase})`);
	}
	const me = playerAt(state.players, state.currentPlayerIndex);
	const space = getSpace(me.pos);
	if (space.kind === "card") {
		const players = clonePlayers(state.players);
		const landed = playerAt(players, state.currentPlayerIndex);
		const deckName = space.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
		const log = [...state.log, `${landed.name} intercepts a ${deckName} transmission`];
		return { state: { ...state, players, phase: "awaitingCard", log }, events: [] };
	}
	if (space.kind !== "property" && space.kind !== "galaxy") {
		return { state, events: [] };
	}
	const holding = state.ownership[me.pos];
	const players = clonePlayers(state.players);
	const landed = playerAt(players, state.currentPlayerIndex);
	const log: string[] = [...state.log];
	const events: TurnEvent[] = [];

	if (!holding) {
		log.push(`${landed.name} docks at ${space.name} — unclaimed sector`);
		return {
			state: { ...state, players, phase: "awaitingLandingAction", log },
			events,
		};
	}

	if (holding.ownerId === landed.id) {
		if (space.kind === "property" && upgradeOptions(state, me.pos)) {
			return {
				state: { ...state, players, phase: "awaitingLandingAction", log },
				events,
			};
		}
		return { state, events: [] };
	}

	if (takeoverOffer(state, me.pos)) {
		log.push(`${landed.name} eyes a hostile takeover of ${space.name}`);
		return {
			state: { ...state, players, phase: "awaitingLandingAction", log },
			events,
		};
	}

	return settleRivalRent(state, players, log, events);
}

/**
 * Rival-sector rent settlement shared by resolveLanding and the Hostile
 * Takeover decline path: transfer what is due, or open liquidation with
 * the owner as creditor when the rent cannot be covered.
 */
function settleRivalRent(
	state: GameState,
	players: Player[],
	log: string[],
	events: TurnEvent[],
): TurnOutcome {
	const landed = playerAt(players, state.currentPlayerIndex);
	const space = getSpace(landed.pos);
	const holding = state.ownership[landed.pos];
	if (!holding) return { state: { ...state, players, log }, events };
	const owner = players.find((p) => p.id === holding.ownerId);
	if (!owner) return { state: { ...state, players, log }, events };
	const rent = computeRent(state, landed.pos);
	if (rent === null) {
		log.push(`${space.name} is mortgaged — no rent due to ${owner.name}`);
		return { state: { ...state, players, phase: "rolling", log }, events };
	}
	if (landed.credits >= rent) {
		landed.credits -= rent;
		owner.credits += rent;
		events.push({
			type: "rentPaid",
			amount: rent,
			from: landed.id,
			to: owner.id,
			tile: landed.pos,
		});
		log.push(
			`${landed.name} docked at ${space.name} · ${rent} CR rent transferred to ${owner.name}`,
		);
		return { state: { ...state, players, phase: "rolling", log }, events };
	}
	log.push(`${landed.name} can't cover ${rent} CR rent at ${space.name} — liquidation required`);
	return {
		state: {
			...state,
			players,
			phase: "awaitingLiquidation",
			debt: rent,
			creditorId: owner.id,
			log,
		},
		events,
	};
}

function requireLandingPhase(state: GameState, what: string): void {
	if (state.phase !== "awaitingLandingAction") {
		throw new Error(`${what} called outside a landing decision (${state.phase})`);
	}
}

/** Buys the landed unclaimed sector (Buy prompt → BUY). */
export function buy(state: GameState): TurnOutcome {
	requireLandingPhase(state, "buy");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const space = getSpace(me.pos);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("buy called on a non-rentable space");
	}
	if (state.ownership[me.pos]) throw new Error("buy called on an owned sector");
	if (me.credits < space.price) throw new Error("Insufficient credits to buy");
	const players = clonePlayers(state.players);
	const buyer = playerAt(players, state.currentPlayerIndex);
	buyer.credits -= space.price;
	const ownership = {
		...state.ownership,
		[me.pos]: { ownerId: buyer.id, outposts: 0, starbase: false, mortgaged: false },
	};
	const log = appendLog([...state.log], `${buyer.name} claims ${space.name} · -${space.price} CR`);
	return {
		state: { ...state, players, ownership, phase: "rolling", log },
		events: [{ type: "purchased", tile: me.pos, price: space.price }],
	};
}

/** Declines the landed sector (PASS/Escape). M7: an unclaimed rentable tile
 * with ≥2 solvent bidders opens the Orbital Auction instead (auction.ts). */
export function pass(state: GameState): TurnOutcome {
	requireLandingPhase(state, "pass");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const space = getSpace(me.pos);
	const log = appendLog([...state.log], `${me.name} passes on ${space.name}`);
	const opened = openAuction({ ...state, log }, me.pos, me.id);
	if (opened) return opened;
	return { state: { ...state, phase: "rolling", log }, events: [] };
}

/** ACCEPT on the Hostile Takeover prompt: buy the rival sector for 2× base. */
export function acceptTakeover(state: GameState): TurnOutcome {
	requireLandingPhase(state, "acceptTakeover");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const offer = takeoverOffer(state, me.pos);
	if (!offer) throw new Error("acceptTakeover called without a takeover offer");
	const space = getSpace(me.pos);
	const players = clonePlayers(state.players);
	const buyer = playerAt(players, state.currentPlayerIndex);
	const owner = players.find((p) => p.id === offer.ownerId && !p.bankrupt);
	if (!owner) throw new Error("acceptTakeover: the sector owner is gone");
	buyer.credits -= offer.amount;
	owner.credits += offer.amount;
	const ownership = {
		...state.ownership,
		[me.pos]: { ownerId: buyer.id, outposts: 0, starbase: false, mortgaged: false },
	};
	const log = appendLog(
		[...state.log],
		`${buyer.name} executes hostile takeover of ${space.name} · -${offer.amount} CR → ${owner.name}`,
	);
	return {
		state: { ...state, players, ownership, phase: "rolling", log },
		events: [
			{ type: "takeover", tile: me.pos, amount: offer.amount, from: offer.ownerId, to: buyer.id },
		],
	};
}

/** DECLINE on the Hostile Takeover prompt: fall back to normal rent. */
export function declineTakeover(state: GameState): TurnOutcome {
	requireLandingPhase(state, "declineTakeover");
	const me = playerAt(state.players, state.currentPlayerIndex);
	if (!takeoverOffer(state, me.pos)) {
		throw new Error("declineTakeover called without a takeover offer");
	}
	const players = clonePlayers(state.players);
	const landed = playerAt(players, state.currentPlayerIndex);
	const log: string[] = [...state.log];
	log.push(`${landed.name} declines the takeover — rent due`);
	return settleRivalRent(state, players, log, []);
}

/** Closes the Upgrade prompt without constructing (SKIP/DONE, or Escape). */
export function skipUpgrade(state: GameState): TurnOutcome {
	requireLandingPhase(state, "skipUpgrade");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const space = getSpace(me.pos);
	const log = appendLog([...state.log], `${me.name} completes works at ${space.name}`);
	return { state: { ...state, phase: "rolling", log }, events: [] };
}

/**
 * Builds an Outpost or Starbase on the landed own tile (Upgrade prompt).
 * The phase stays open so multiple builds are possible in one landing;
 * SKIP/DONE closes the prompt.
 */
export function build(state: GameState, tier: "outpost" | "starbase"): TurnOutcome {
	requireLandingPhase(state, "build");
	const me = playerAt(state.players, state.currentPlayerIndex);
	const tile = me.pos;
	const space = getSpace(tile);
	if (space.kind !== "property") throw new Error("build called on a non-property space");
	const holding = state.ownership[tile];
	if (!holding || holding.ownerId !== me.id) throw new Error("build called on a rival sector");
	const cost = tier === "outpost" ? outpostCost(space.price) : starbaseCost(space.price);
	if (tier === "outpost") {
		if (holding.mortgaged) throw new Error("Mortgaged sectors host no structures");
		if (holding.outposts >= MAX_OUTPOSTS) throw new Error("Outpost cap reached (3)");
	} else {
		if (holding.mortgaged) throw new Error("Mortgaged sectors host no structures");
		if (holding.starbase) throw new Error("Starbase already online");
		if (holding.outposts < MAX_OUTPOSTS || !holdsPair(state, tile)) {
			throw new Error("Starbase requires the full color pair and 3 outposts");
		}
	}
	if (me.credits < cost) throw new Error("Insufficient credits to build");
	const players = clonePlayers(state.players);
	const builder = playerAt(players, state.currentPlayerIndex);
	builder.credits -= cost;
	const ownership = {
		...state.ownership,
		[tile]:
			tier === "outpost"
				? { ...holding, outposts: holding.outposts + 1 }
				: { ...holding, starbase: true },
	};
	const log = appendLog(
		[...state.log],
		tier === "outpost"
			? `${builder.name} raises an Outpost at ${space.name} · -${cost} CR`
			: `Starbase online at ${space.name} · rent escalated`,
	);
	return {
		state: { ...state, players, ownership, log },
		events: [{ type: "built", tile, tier }],
	};
}
