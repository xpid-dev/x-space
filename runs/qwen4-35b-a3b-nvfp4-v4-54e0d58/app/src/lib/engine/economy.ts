import { openAuction } from "./auction";
import { BOARD, spaceAt } from "./board";
import { rentPressure } from "./escalation";
import { findPlayer, transferCredits, withPlayer } from "./players";
import type {
	GameState,
	LandingDecision,
	MoveEvent,
	Ownership,
	PlayerState,
	PropertyColorGroup,
	Structure,
	TransitionResult,
} from "./types";

/**
 * Pure economy rules: rent, purchasing, upgrades, and victory conditions.
 * Debt & liquidation (rent charging, mortgages, structure sales, bankruptcy)
 * live in debt.ts (M4 split); Deep Orbit Pressure lives in escalation.ts.
 *
 * Dependency direction (acyclic): this module imports only types.ts /
 * board.ts / players.ts / escalation.ts; debt.ts imports economy.ts; game.ts
 * and cards.ts import both. Every rent/pricing formula lives here — stores
 * and UI must never recompute domain math.
 *
 * Documented M2 defaults (two-way-door choices, see ENGINEERING.md §1):
 * - OUTPOST_COST = 100, STARBASE_COST = 400; sell-back refunds 50% of build cost.
 * - Mortgage value = 50% of purchase price (floored).
 * - Galaxy rent scales with Galaxies owned: [0, 25, 50, 100, 200].
 * - System Bonus: owning both members of a color pair doubles rent at every tier.
 *   A mortgaged member never counts toward the bonus (nor toward the Galaxy count).
 * - Starbase is the FOURTH structure (docs/1-overview.md §3): requires the color
 *   pair plus 3 outposts. Outposts themselves need no pair (docs/3-milestone-economy.md §3).
 * - Buildings block mortgaging: sell structures before mortgaging the property.
 * - Bankruptcy (docs conflict resolved): remaining credits AND assets (structures,
 *   mortgage state) transfer to the creditor per docs/1-overview.md §3; with no
 *   creditor (bank debt) the estate releases back to unowned per the milestone doc.
 */

export const OUTPOST_COST = 100;
export const STARBASE_COST = 400;
export const MAX_OUTPOSTS = 3;
/** Sell-back refund rate (50% of build cost, floored). */
export const SELL_REFUND_RATE = 0.5;
/** Mortgage rate (50% of purchase price, floored). */
export const MORTGAGE_RATE = 0.5;
/** Galaxy rent indexed by count owned (unencumbered). */
export const GALAXY_RENT_BY_OWNED: readonly number[] = [0, 25, 50, 100, 200];

export function activePlayer(state: GameState): PlayerState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return player;
}

function pairMates(group: PropertyColorGroup): readonly number[] {
	return BOARD.filter((s) => s.kind === "property" && s.colorGroup === group).map((s) => s.index);
}

/** Both color-pair members owned by `ownerId` and neither mortgaged. */
function ownsPairUnencumbered(
	state: GameState,
	ownerId: string,
	group: PropertyColorGroup,
): boolean {
	return pairMates(group).every((index) => {
		const own = state.ownership[index];
		return own?.ownerId === ownerId && !own.mortgaged;
	});
}

function galaxiesOwnedUnencumbered(state: GameState, ownerId: string): number {
	return BOARD.filter((s) => {
		if (s.kind !== "galaxy") return false;
		const own = state.ownership[s.index];
		return own?.ownerId === ownerId && !own.mortgaged;
	}).length;
}

/** Total outposts `playerId` holds across their properties (card fees count these). */
export function outpostsOwned(state: GameState, playerId: string): number {
	let total = 0;
	for (const own of Object.values(state.ownership)) {
		if (own.ownerId === playerId) total += own.outposts;
	}
	return total;
}

export function refundFor(structure: Structure): number {
	return Math.floor((structure === "starbase" ? STARBASE_COST : OUTPOST_COST) * SELL_REFUND_RATE);
}

/** Hostile Takeover price: 2× the base price of the target planet. */
export const TAKEOVER_PRICE_MULTIPLIER = 2;

/**
 * Hostile Takeover eligibility for the active player's current space: an
 * opponent-owned, un-upgraded, un-mortgaged PLANET while the modifier is on.
 * When an offer exists, rent is deferred until the prompt resolves (game.ts /
 * cards.ts settle the landing through this predicate) — takeover replaces rent.
 */
export function takeoverOffer(state: GameState): {
	readonly spaceIndex: number;
	readonly ownerId: string;
	readonly price: number;
} | null {
	if (!state.modifiers.hostileTakeover) return null;
	const active = activePlayer(state);
	const space = spaceAt(active.pos);
	if (space.kind !== "property") return null;
	const own = state.ownership[space.index];
	if (!own || own.ownerId === active.id) return null;
	if (own.outposts !== 0 || own.starbase || own.mortgaged) return null;
	return {
		spaceIndex: space.index,
		ownerId: own.ownerId,
		price: space.price * TAKEOVER_PRICE_MULTIPLIER,
	};
}

export function mortgageValueOf(price: number): number {
	return Math.floor(price * MORTGAGE_RATE);
}

/** Interest premium for lifting a mortgage (standard Monopoly: 10%). */
export const REDEMPTION_INTEREST = 0.1;

/** Credits required to redeem the mortgage on a property worth `price`. */
export function redeemCostOf(price: number): number {
	return Math.ceil(mortgageValueOf(price) * (1 + REDEMPTION_INTEREST));
}

/** True when the active player owns `spaceIndex` and its mortgage is still on. */
export function canRedeemAt(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return false;
	const own = state.ownership[spaceIndex];
	const active = activePlayer(state);
	return !!own && own.ownerId === active.id && own.mortgaged;
}

/**
 * Rent owed for landing on `spaceIndex`: 0 when unowned, self-owned, mortgaged,
 * or not a rent space. Galaxy rent uses the owned-count table; property rent
 * picks the build-state tier and doubles it when the color pair is held.
 * Deep Orbit Pressure (escalation.ts) scales the result in late rounds.
 */
export function computeRent(state: GameState, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return 0;
	const own = state.ownership[space.index];
	if (!own || own.mortgaged) return 0;
	let rent: number;
	if (space.kind === "galaxy") {
		rent = GALAXY_RENT_BY_OWNED[galaxiesOwnedUnencumbered(state, own.ownerId)] ?? 0;
	} else {
		const tier = own.starbase ? space.rentTiers[4] : space.rentTiers[own.outposts];
		rent = ownsPairUnencumbered(state, own.ownerId, space.colorGroup) ? tier * 2 : tier;
	}
	return Math.floor(rent * rentPressure(state.round));
}

export function canBuildOutpost(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const own = state.ownership[spaceIndex];
	const active = activePlayer(state);
	return !!own && own.ownerId === active.id && !own.mortgaged && own.outposts < MAX_OUTPOSTS;
}

export function canBuildStarbase(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const own = state.ownership[spaceIndex];
	const active = activePlayer(state);
	if (
		!own ||
		own.ownerId !== active.id ||
		own.mortgaged ||
		own.starbase ||
		own.outposts < MAX_OUTPOSTS
	) {
		return false;
	}
	return ownsPairUnencumbered(state, active.id, space.colorGroup);
}

export function canSellAt(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const own = state.ownership[spaceIndex];
	const active = activePlayer(state);
	return !!own && own.ownerId === active.id && (own.starbase || own.outposts > 0);
}

export function canMortgageAt(state: GameState, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return false;
	const own = state.ownership[spaceIndex];
	const active = activePlayer(state);
	return (
		!!own && own.ownerId === active.id && !own.mortgaged && own.outposts === 0 && !own.starbase
	);
}

/** What the landing prompts should offer after a roll, or null when nothing is actionable. */
export function getLandingDecision(state: GameState): LandingDecision | null {
	const offer = takeoverOffer(state);
	if (offer) return { kind: "takeover", ...offer };
	const active = activePlayer(state);
	const space = spaceAt(active.pos);
	if (space.kind === "galaxy") {
		return state.ownership[space.index] ? null : { kind: "buy", spaceIndex: space.index };
	}
	if (space.kind !== "property") return null;
	const own = state.ownership[space.index];
	if (!own) return { kind: "buy", spaceIndex: space.index };
	if (own.ownerId !== active.id) return null;
	return canBuildOutpost(state, space.index) || canBuildStarbase(state, space.index)
		? { kind: "upgrade", spaceIndex: space.index }
		: null;
}

export function nextOwnership(
	state: GameState,
	spaceIndex: number,
	patch: Partial<Ownership>,
): Ownership {
	const own = state.ownership[spaceIndex];
	if (!own) throw new Error(`no ownership at space ${spaceIndex}`);
	return { ...own, ...patch };
}

export function buySpace(state: GameState, spaceIndex: number): TransitionResult {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error("space is not for sale");
	}
	const active = activePlayer(state);
	if (state.ownership[spaceIndex]) throw new Error("space already owned");
	if (active.credits < space.price) throw new Error("insufficient credits");
	const events: MoveEvent[] = [
		{ type: "purchased", playerId: active.id, spaceIndex, price: space.price },
	];
	const players = withPlayer(state, active.id, { credits: active.credits - space.price });
	const ownership: Readonly<Record<number, Ownership>> = {
		...state.ownership,
		[spaceIndex]: { ownerId: active.id, outposts: 0, starbase: false, mortgaged: false },
	};
	return { state: { ...state, players, ownership }, events };
}

/**
 * Passing on a landing prompt. M7 requirement reversal: passing on an
 * UNCLAIMED Planet/Galaxy (or being unable to afford it) no longer leaves the
 * space unowned — it opens an Orbital Auction among all solvent players
 * (see auction.ts). Any other pass (defensive: non-buyable or already-owned
 * space) remains a plain logged pass. This is the SINGLE auction trigger
 * path: BuyDialog routes "Can't afford" through Pass as well.
 */
export function passBuy(state: GameState): TransitionResult {
	const active = activePlayer(state);
	const events: MoveEvent[] = [{ type: "passed", playerId: active.id, spaceIndex: active.pos }];
	const space = spaceAt(active.pos);
	if (space.kind !== "property" && space.kind !== "galaxy") return { state, events };
	if (state.ownership[space.index]) return { state, events };
	const auctioned = openAuction(state, space.index, active.id);
	return { state: auctioned.state, events: [...events, ...auctioned.events] };
}

export function buildUpgrade(state: GameState, structure: Structure): TransitionResult {
	const active = activePlayer(state);
	const spaceIndex = active.pos;
	const legal =
		structure === "outpost"
			? canBuildOutpost(state, spaceIndex)
			: canBuildStarbase(state, spaceIndex);
	if (!legal) throw new Error(`cannot build ${structure} here`);
	const cost = structure === "starbase" ? STARBASE_COST : OUTPOST_COST;
	if (active.credits < cost) throw new Error("insufficient credits");
	const events: MoveEvent[] = [
		{ type: "upgraded", playerId: active.id, spaceIndex, structure, cost },
	];
	const patch: Partial<Ownership> =
		structure === "starbase"
			? { starbase: true }
			: { outposts: (activeOutposts(state, spaceIndex) + 1) as Ownership["outposts"] };
	const players = withPlayer(state, active.id, { credits: active.credits - cost });
	const ownership = { ...state.ownership, [spaceIndex]: nextOwnership(state, spaceIndex, patch) };
	return { state: { ...state, players, ownership }, events };
}

function activeOutposts(state: GameState, spaceIndex: number): number {
	const own = state.ownership[spaceIndex];
	return own ? own.outposts : 0;
}

/**
 * Seize an opponent's un-upgraded planet for 2× base (Hostile Takeover):
 * credits transfer to the owner and ownership flips (structures are guaranteed
 * absent by the eligibility check). Unaffordable seizures are refused — the
 * dialog disables the offer and Pass keeps the rent flow alive instead.
 */
export function takeoverSpace(state: GameState, spaceIndex: number): TransitionResult {
	const offer = takeoverOffer(state);
	if (!offer || offer.spaceIndex !== spaceIndex) throw new Error("no takeover offer here");
	const active = activePlayer(state);
	if (active.credits < offer.price) throw new Error("insufficient credits");
	const events: MoveEvent[] = [
		{
			type: "takeover",
			playerId: active.id,
			spaceIndex,
			ownerId: offer.ownerId,
			price: offer.price,
		},
	];
	// Rent was deferred for the offer: seize instead of paying it.
	const players = transferCredits(state, active.id, offer.ownerId, offer.price);
	const ownership: Readonly<Record<number, Ownership>> = {
		...state.ownership,
		[spaceIndex]: { ownerId: active.id, outposts: 0, starbase: false, mortgaged: false },
	};
	return { state: { ...state, players, ownership }, events };
}

/**
 * Net worth for the Turn Limit finish: credits plus the base price of every
 * owned property/galaxy (mortgaged estates still count; structures do not).
 */
export function netWorth(state: GameState, playerId: string): number {
	let total = findPlayer(state, playerId).credits;
	for (const [key, own] of Object.entries(state.ownership)) {
		if (own.ownerId !== playerId) continue;
		const space = spaceAt(Number(key));
		if (space.kind === "property" || space.kind === "galaxy") total += space.price;
	}
	return total;
}
