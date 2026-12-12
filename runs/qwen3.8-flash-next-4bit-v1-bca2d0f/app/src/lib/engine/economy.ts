/**
 * The credit economy: who owns what, what rent that owner is owed, what a crew
 * can afford to build, and how a crew that cannot pay liquidates.
 *
 * This module is the single source of truth for money. Neither the turn engine
 * nor the UI re-derives a price, a multiplier or a rent figure of its own, so
 * the hover copy, the board chrome and the action deck can never disagree with
 * the maths that actually runs.
 */

import {
	buildTierName,
	findShip,
	log,
	OUTPOST_LIMIT,
	PAIR_SIZE,
	pairPartner,
	spaceAtWrapped,
} from "./board";
import type { BuildTier, GameState, Holding, LiquidationOption, Ship, Space } from "./types";

/** The crews that are still playing (eliminated crews are skipped in turn order). */
function activeCrew(state: GameState): Ship[] {
	return state.players.filter((ship) => !ship.bankrupt);
}

/** Owning both planets of a colour pair doubles that pair's rent. */
export const SYSTEM_BONUS = 2;

/** What a sold Outpost or a mortgaged deed refunds (50% of list price). */
export const LIQUIDATION_RATE = 0.5;

/** Rent is always rounded up to this many credits (the rounding rule). */
export const RENT_ROUNDING = 10;

/** What a complete colour pair is worth beside its partner (the System Bonus). */
export const TAKEOVER_MULTIPLIER = 2;

/** List price of a space (0 for a draw pile, the Wormholes, or the pit). */
export function listPrice(space: Space): number {
	return space.kind === "planet" || space.kind === "warpGate" ? space.basePrice : 0;
}

/** What parking `tier` on a space costs (0 when nothing can be built there). */
export function buildCost(space: Space, tier: BuildTier): number {
	if (space.kind !== "planet") return 0;

	return tier === "starbase" ? space.starbaseCost : space.outpostCost;
}

/** Half of what a thing cost, rounded down — the liquidation refund. */
function half(value: number): number {
	return Math.floor(value * LIQUIDATION_RATE);
}

/* -------------------------------------------------------------------------- */
/* Queries                                                                    */
/* -------------------------------------------------------------------------- */

/** Round a rent figure up to the nearest block of `RENT_ROUNDING` credits. */
export function ceilRent(value: number): number {
	if (value <= 0) return 0;
	return Math.ceil(value / RENT_ROUNDING) * RENT_ROUNDING;
}

/** The deed on a space, or `undefined` while that space is in open orbit. */
export function holdingAt(state: GameState, index: number): Holding | undefined {
	return state.holdings.find((holding) => holding.index === index);
}

/** Every deed a crew holds, mortgaged or not. */
export function holdingsOf(state: GameState, playerId: string): Holding[] {
	return state.holdings.filter((holding) => holding.ownerId === playerId);
}

/** True while a space still earns rent (held, and not mortgaged). */
function isPaying(state: GameState, index: number): boolean {
	const holding = holdingAt(state, index);
	return holding !== undefined && !holding.mortgaged;
}

/** How many Warp Gates `playerId` holds and has not mortgaged (0-4). */
export function heldGates(state: GameState, playerId: string): number {
	return holdingsOf(state, playerId).filter((holding) => {
		if (holding.mortgaged) return false;
		return spaceAtWrapped(holding.index).kind === "warpGate";
	}).length;
}

/** True when `playerId` holds both planets of `space`'s colour pair. */
export function holdsFullPair(state: GameState, space: Space, playerId: string): boolean {
	if (space.kind !== "planet") return false;

	const partners = pairPartner(space.index);
	if (partners.length + 1 !== PAIR_SIZE) return false;

	return partners.every(
		(index) => isPaying(state, index) && holdingAt(state, index)?.ownerId === playerId,
	);
}

/**
 * What one space's rent is worth right now, before rounding: the tier rent,
 * doubled when its owner holds the complete colour pair, or the Warp Gate ladder
 * scaled by how many gates that owner holds. A mortgaged deed earns nothing —
 * its owner already banked half the price for that privilege.
 */
export function baseRentFor(state: GameState, space: Space): number {
	const holding = holdingAt(state, space.index);
	if (holding === undefined || holding.mortgaged) return 0;

	if (space.kind === "warpGate") {
		const gates = heldGates(state, holding.ownerId);
		return space.rentByCount[Math.max(1, Math.min(gates, space.rentByCount.length)) - 1] ?? 0;
	}

	if (space.kind !== "planet") return 0;

	// A Starbase is one payment that covers tiers 2, 3 and 4, so it pays out as
	// the top tier rather than as nothing at all.
	const raw = space.rentTiers[holding.tier === "starbase" ? 4 : holding.builds] ?? 0;
	return holdsFullPair(state, space, holding.ownerId) ? raw * SYSTEM_BONUS : raw;
}

/** How many Outposts (and Starbases) a crew has parked, across the whole board. */
export function countOutposts(state: GameState, playerId: string): number {
	return holdingsOf(state, playerId).reduce((total, holding) => total + holding.builds, 0);
}

/** What standing on `index` costs a visiting crew (0 while it is in orbit). */
export function rentFor(state: GameState, index: number): number {
	const space = spaceAtWrapped(index);
	if (space.kind !== "planet" && space.kind !== "warpGate") return 0;
	return ceilRent(baseRentFor(state, space));
}

/**
 * The rent quoted to a crew *before* any of it is paid. This is the one figure
 * the HUD, the board and the action deck all print, and it is deliberately the
 * same number `payRent()` then charges.
 */
export function quotedRent(state: GameState, index: number): number {
	return rentFor(state, index);
}

/** Who collects a space's rent (`''` = nobody, so the bank keeps it). */
export function landlordId(state: GameState, index: number): string {
	if (rentFor(state, index) <= 0) return "";
	return holdingAt(state, index)?.ownerId ?? "";
}

/** What the board paints inside a tile: the owner's id and its rent marker. */
export interface TileHolding {
	/** Ship id of the owner, or `''` while the space is in open orbit. */
	readonly ownerId: string;
	/** True when the owner also holds the other planet of the colour pair. */
	readonly systemOwned: boolean;
	/** `''`, `2×`, `①`…`③`, `★`, `Ⓜ`, or `G1`…`G4` for a Warp Gate. */
	readonly marker: string;
}

const RENT_MARKERS = ["", "①", "②", "③", "★"] as const;

/** Everything the board needs in order to paint one tile's ownership chrome. */
export function holdingView(state: GameState, index: number): TileHolding {
	const space = spaceAtWrapped(index);
	const holding = holdingAt(state, index);

	if (holding === undefined || holding.ownerId === "") {
		return { ownerId: "", systemOwned: false, marker: "" };
	}

	if (holding.mortgaged) {
		return { ownerId: holding.ownerId, systemOwned: false, marker: "Ⓜ" };
	}

	if (space.kind === "warpGate") {
		return {
			ownerId: holding.ownerId,
			systemOwned: false,
			marker: `G${Math.min(4, heldGates(state, holding.ownerId))}`,
		};
	}

	return {
		ownerId: holding.ownerId,
		systemOwned: holdsFullPair(state, space, holding.ownerId),
		marker: space.kind === "planet" ? (RENT_MARKERS[holding.builds] ?? "") : "",
	};
}

/* -------------------------------------------------------------------------- */
/* Raising money                                                              */
/* -------------------------------------------------------------------------- */

/** Half of what it cost to park the built tier a crew wants to sell back. */
function refundFor(holding: Holding): number {
	const space = spaceAtWrapped(holding.index);
	if (space.kind !== "planet") return 0;

	if (holding.tier === "starbase") return half(space.starbaseCost);

	// A set of Outposts is one line on the desk, refunding every tier parked.
	return half(space.outpostCost * holding.builds);
}

/** Everything a broke crew could still raise, at 50% of list price. */
export function liquidationValue(state: GameState, playerId: string): number {
	return holdingsOf(state, playerId).reduce(
		(total, holding) =>
			total +
			(holding.builds > 0 ? refundFor(holding) : 0) +
			(holding.mortgaged ? 0 : half(listPrice(spaceAtWrapped(holding.index)))),
		0,
	);
}

/** The sell/mortgage lines the liquidation desk offers a broke crew. */
export function liquidationDesk(state: GameState, playerId: string): LiquidationOption[] {
	const desk: LiquidationOption[] = [];

	for (const holding of holdingsOf(state, playerId)) {
		const space = spaceAtWrapped(holding.index);

		if (holding.builds > 0) {
			desk.push({
				id: `sell:${holding.index}`,
				index: holding.index,
				kind: "sell",
				label: `Sell ${buildTierName(holding.tier)} · ${space.name}`,
				refund: refundFor(holding),
			});
		}

		if (!holding.mortgaged) {
			desk.push({
				id: `mortgage:${holding.index}`,
				index: holding.index,
				kind: "mortgage",
				label: `Mortgage ${space.name} (${buildTierName(holding.tier)})`,
				refund: half(listPrice(space)),
			});
		}
	}

	return desk.sort((left, right) => left.refund - right.refund || left.id.localeCompare(right.id));
}

/* -------------------------------------------------------------------------- */
/* Spending                                                                   */
/* -------------------------------------------------------------------------- */

/** What the bank pays out when a card, a grant or a bonus rewards a crew. */
export function collectFromBank(state: GameState, playerId: string, amount: number): GameState {
	if (amount <= 0) return state;

	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === playerId ? { ...ship, credits: ship.credits + amount } : ship,
		),
	};
}

/**
 * Pay `amount` to every crew except `payerId`. A ransom that a broke crew
 * cannot cover goes through the same liquidation desk rent uses, so a card can
 * never quietly bankrupt somebody who still had something left to sell.
 */
export function payCrews(
	state: GameState,
	payerId: string,
	amount: number,
	reason: string,
): GameState {
	if (amount <= 0) return state;

	let next = state;
	for (const crew of state.players) {
		if (crew.bankrupt || crew.id === payerId) continue;
		next = payDebt(next, payerId, amount, crew.id, reason);
	}

	return next;
}

/** Collect `amount` from every crew except `payerId` (a fleet salute). */
export function collectFromCrews(
	state: GameState,
	payerId: string,
	amount: number,
	reason: string,
): GameState {
	if (amount <= 0) return state;

	let next = state;
	for (const crew of state.players) {
		if (crew.bankrupt || crew.id === payerId) continue;
		next = payDebt(next, crew.id, amount, payerId, reason);
	}

	return next;
}

/** What a takeover bid costs: `2×` the list price, paid to the landlord. */
export function takeoverPrice(space: Space): number {
	return listPrice(space) * TAKEOVER_MULTIPLIER;
}

/** What a crew's buildings are worth, at what it cost to park them. */
function buildValue(space: Space, holding: Holding): number {
	if (space.kind !== "planet") return 0;
	return space.outpostCost * holding.builds;
}

/** What the board would pay to buy a crew's property back. */
export function propertyValue(state: GameState, playerId: string): number {
	return holdingsOf(state, playerId).reduce((total, deed) => {
		if (deed.mortgaged) return total;
		const space = spaceAtWrapped(deed.index);
		return total + listPrice(space) + buildValue(space, deed);
	}, 0);
}

/** Credits in the hold plus property value: what a crew is worth on points. */
export function netWorth(state: GameState, playerId: string): number {
	const crew = findShip(state, playerId);
	if (crew === undefined) return 0;
	return crew.credits + propertyValue(state, playerId);
}

/**
 * Hostile Takeover: buy a planet out of another crew's hands. The buildings
 * come with the land and the former landlord is paid the takeover price.
 */
export function transferDeed(
	state: GameState,
	index: number,
	ownerId: string,
	price: number,
): GameState {
	const deed = holdingAt(state, index);
	if (deed === undefined || deed.ownerId === ownerId) return state;

	return {
		...state,
		players: state.players.map((ship) => {
			if (ship.id === ownerId) return { ...ship, credits: ship.credits - price };
			if (ship.id === deed.ownerId) return { ...ship, credits: ship.credits + price };
			return ship;
		}),
		holdings: state.holdings.map((held) =>
			held.index === index ? { ...held, ownerId: ownerId } : held,
		),
	};
}

/**
 * The builds `playerId` can still afford on a space it owns, cheapest first: up
 * to `OUTPOST_LIMIT` Outposts on any planet, then the Starbase tier that only a
 * complete colour pair unlocks. Priced from `space.outpostCost` and
 * `space.starbaseCost`, so the two halves of a pair always cost the same.
 */
export function buildOffers(
	state: GameState,
	space: Space,
	playerId: string,
): readonly { tier: BuildTier; label: string; cost: number }[] {
	const holding = holdingAt(state, space.index);
	if (holding === undefined || holding.ownerId !== playerId) return [];
	if (space.kind !== "planet") return [];

	const credits = findShip(state, playerId)?.credits ?? Number.POSITIVE_INFINITY;
	const offers: { tier: BuildTier; label: string; cost: number }[] = [];

	if (holding.builds < OUTPOST_LIMIT && space.outpostCost <= credits) {
		offers.push({
			tier: "outpost",
			label: `Build Outpost · ${space.name} · ${space.outpostCost} CR`,
			cost: space.outpostCost,
		});
	}

	if (
		holding.builds === OUTPOST_LIMIT &&
		holdsFullPair(state, space, playerId) &&
		space.starbaseCost <= credits
	) {
		offers.push({
			tier: "starbase",
			label: `Park Starbase · ${space.name} · ${space.starbaseCost} CR (pair bonus)`,
			cost: space.starbaseCost,
		});
	}

	return offers;
}

/** The build a landing crew is *offered* on its own property (cheapest first). */
export function bestBuildOffer(
	state: GameState,
	spaceIndex: number,
	playerId: string,
): { tier: BuildTier; label: string; cost: number } | undefined {
	return buildOffers(state, spaceAtWrapped(spaceIndex), playerId).at(0);
}

/**
 * Deal a deed out of open orbit for nothing (Quick Start). A dealt planet is a
 * head start, not a purchase, which is why it has its own helper instead of a
 * discounted `takeOwnership`.
 */
export function dealDeed(state: GameState, index: number, ownerId: string): GameState {
	const deed: Holding = {
		index: index,
		ownerId: ownerId,
		builds: 0,
		tier: "bare",
		mortgaged: false,
	};

	return {
		...state,
		holdings: [...state.holdings.filter((held) => held.index !== index), deed].sort(
			(left, right) => left.index - right.index,
		),
	};
}

/** Take a deed (or, with an empty `ownerId`, hand one back to open orbit). */
export function takeOwnership(state: GameState, index: number, ownerId: string): GameState {
	if (ownerId === "") {
		return { ...state, holdings: state.holdings.filter((holding) => holding.index !== index) };
	}

	const deed: Holding = {
		index: index,
		ownerId: ownerId,
		builds: 0,
		tier: "bare",
		mortgaged: false,
	};
	const price = listPrice(spaceAtWrapped(index));

	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === ownerId ? { ...ship, credits: ship.credits - price } : ship,
		),
		holdings: [...state.holdings.filter((held) => held.index !== index), deed].sort(
			(left, right) => left.index - right.index,
		),
	};
}

/** Park a build tier on a space (and charge the crew that parks it). */
export function build(state: GameState, spaceIndex: number, tier: BuildTier): GameState {
	const holding = holdingAt(state, spaceIndex);
	const space = spaceAtWrapped(spaceIndex);
	if (holding === undefined || space.kind !== "planet") return state;

	const cost = tier === "starbase" ? space.starbaseCost : space.outpostCost;
	const parked: Holding = {
		index: spaceIndex,
		ownerId: holding.ownerId,
		builds: tier === "starbase" ? 4 : holding.builds + 1,
		tier: tier,
		mortgaged: holding.mortgaged,
	};

	return {
		...state,
		players: state.players.map((ship) =>
			ship.id === holding.ownerId ? { ...ship, credits: ship.credits - cost } : ship,
		),
		holdings: state.holdings.map((deed) => (deed.index === spaceIndex ? parked : deed)),
	};
}

/** Sell the buildings on a deed for 50% of what it cost to park them there. */
export function sellBuildings(state: GameState, index: number): GameState {
	const holding = holdingAt(state, index);
	if (holding === undefined || holding.builds === 0) return state;

	const space = spaceAtWrapped(index);
	const refund = refundFor(holding);

	// Selling the buildings is only half a retreat: the land stops earning rent
	// too, which is why a sold deed is left mortgaged.
	const sold: GameState = {
		...state,
		players: state.players.map((ship) =>
			ship.id === holding.ownerId ? { ...ship, credits: ship.credits + refund } : ship,
		),
		holdings: state.holdings.map((deed) =>
			deed.index === index
				? { ...deed, builds: 0, tier: "bare" as BuildTier, mortgaged: true }
				: deed,
		),
	};

	return log(
		sold,
		holding.ownerId,
		`Sold the ${buildTierName(holding.tier)} on ${space.name} for ${refund} CR (land mortgaged).`,
	);
}

/** Mortgage a deed: half the list price now, and no rent while it is mortgaged. */
export function mortgage(state: GameState, index: number): GameState {
	const holding = holdingAt(state, index);
	if (holding === undefined || holding.mortgaged) return state;

	const space = spaceAtWrapped(index);
	const refund = half(listPrice(space));

	const mortgaged: GameState = {
		...state,
		players: state.players.map((ship) =>
			ship.id === holding.ownerId ? { ...ship, credits: ship.credits + refund } : ship,
		),
		holdings: state.holdings.map((deed) =>
			deed.index === index ? { ...deed, mortgaged: true } : deed,
		),
	};

	return log(
		mortgaged,
		holding.ownerId,
		`Mortgaged ${space.name} for ${refund} CR (rent paused while it is mortgaged).`,
	);
}

/* -------------------------------------------------------------------------- */
/* Paying                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Pay what `playerId` owes: paid in full it moves straight to the creditor (or
 * is written off when there is nobody to pay); too big to cover, it opens the
 * liquidation desk, and a crew with nothing left to sell goes straight under.
 */
export function payDebt(
	state: GameState,
	playerId: string,
	debt: number,
	creditorId: string,
	reason: string,
	settle = false,
): GameState {
	if (debt <= 0) return state;

	const payer = findShip(state, playerId);
	if (payer === undefined) return state;

	if (payer.credits >= debt) {
		return log(
			moveCredits(state, playerId, creditorId, debt),
			playerId,
			`Paid ${debt} CR for ${reason}${creditorId === "" ? " (to the bank)" : ` to ${creditorId}`}.`,
		);
	}

	if (!settle && liquidationValue(state, playerId) >= debt) {
		return {
			...state,
			decision: { kind: "liquidation", playerId: playerId, debt: debt, creditorId: creditorId },
		};
	}

	return eliminate(state, playerId, creditorId, `Broke over ${reason}`);
}

/** Charge the rent `payerId` owes for standing on `spaceIndex`. */
export function payRent(state: GameState, spaceIndex: number, payerId: string): GameState {
	const rent = rentFor(state, spaceIndex);
	if (rent === 0) return state;

	return payDebt(
		state,
		payerId,
		rent,
		landlordId(state, spaceIndex),
		`rent on ${spaceAtWrapped(spaceIndex).name}`,
	);
}

/**
 * Settle what is owed, or wipe the debtor out when the hold cannot cover it.
 * Called by the engine the moment a crew answers the liquidation desk.
 */
export function dischargeDebt(
	state: GameState,
	playerId: string,
	debt: number,
	creditorId: string,
): GameState {
	// `settle` means the desk has already been answered, so there is nothing to
	// raise any more: the debt is paid out of the hold or written off entirely.
	return payDebt(state, playerId, debt, creditorId, `a debt of ${debt} CR`, true);
}

/* -------------------------------------------------------------------------- */
/* Winning                                                                    */
/* -------------------------------------------------------------------------- */

/** True as soon as the match has been called (or nobody is left to play). */
export function isGameOver(state: GameState): boolean {
	return state.result !== null || activeCrew(state).length < 2;
}

/**
 * End the match the way the rules say: `last-crew-standing` crowns the only
 * crew still playing, and `round-cap` crowns whoever is worth most — credits in
 * the hold plus property value, which is the Turn Limit scoring rule. `reason`
 * is stored on the result so the Victory panel can name the winner in one place.
 */
export function declareVictory(
	state: GameState,
	reason: "last-crew-standing" | "round-cap",
): GameState {
	const playing = activeCrew(state);
	if (playing.length === 0) return state;

	const score = (ship: Ship): number =>
		state.settings.roundCapScoring === "netWorth" ? netWorth(state, ship.id) : ship.credits;

	const winner = playing.reduce((best, ship) => (score(ship) > score(best) ? ship : best));

	return { ...state, result: { kind: "victory", winnerId: winner.id, reason: reason } };
}

/* -------------------------------------------------------------------------- */
/* Internals                                                                  */
/* -------------------------------------------------------------------------- */

/** Move credits between crews; an empty `to` writes them off to the bank. */
function moveCredits(state: GameState, fromId: string, toId: string, amount: number): GameState {
	if (amount <= 0) return state;

	return {
		...state,
		players: state.players.map((ship) => {
			if (ship.id === fromId) return { ...ship, credits: ship.credits - amount };
			if (ship.id === toId) return { ...ship, credits: ship.credits + amount };
			return ship;
		}),
	};
}

/** Wipe a crew out: its credits go to the creditor, its deeds back to orbit. */
function eliminate(
	state: GameState,
	playerId: string,
	creditorId: string,
	reason: string,
): GameState {
	const broken = findShip(state, playerId);
	if (broken === undefined) return state;

	const deeds = holdingsOf(state, playerId).length;

	const wiped: GameState = {
		...state,
		players: state.players.map((ship) => {
			if (ship.id === playerId) return { ...ship, bankrupt: true, credits: 0 };
			if (creditorId !== "" && ship.id === creditorId) {
				return { ...ship, credits: ship.credits + broken.credits };
			}
			return ship;
		}),
		// A wiped-out crew's deeds are released, so nobody inherits its rents.
		holdings: state.holdings.filter((holding) => holding.ownerId !== playerId),
	};

	return log(
		wiped,
		playerId,
		`${reason} — ${playerId} is eliminated: ${deeds} deed(s) return to open orbit.`,
	);
}
