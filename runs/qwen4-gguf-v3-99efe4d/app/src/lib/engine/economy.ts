/**
 * Pure economy engine — ownership, rent, upgrades, liquidation, bankruptcy.
 *
 * Sits beside game.ts with the same purity contract: no Svelte, no DOM, no
 * globals, no mutation of inputs. game.ts imports from here (log appending,
 * liquidation demands); this module never imports game.ts, so there is no
 * cycle.
 *
 * Milestone 2 rule decisions (documented per docs/ENGINEERING.md §1):
 * - Galaxy (Warp Gate) price is a flat 200₡ (the railroad analogue); the
 *   rent curve 25/50/100/200 by galaxies owned mirrors classic railroads.
 *   Prices live here, not in board.ts — the board data stays frozen.
 * - Rent tiers map level → rentTiers[min(level, 3)]: the frozen board data
 *   defines exactly 4 tiers with the top tier covering "3-outposts/Starbase",
 *   so the Starbase collects the same base as 3 Outposts (it is the tier-4
 *   crown of an improvement line, not a 5th rent tier).
 * - Starbase costs the property's full price on top of the 3 Outposts
 *   (outpost costs are sunk); selling a Starbase refunds 50% of that full
 *   price and drops the level back to 3. Outposts refund 50% of their
 *   purchase price (price/2) each.
 * - A mortgaged sibling still counts toward the full-pair 2× rent bonus and
 *   the Starbase unlock (classic Monopoly: ownership, not liquidity).
 *   Mortgaged properties themselves collect no rent and accept no upgrades.
 * - Outposts need no color pair (spec change from classic); the Starbase does.
 * - Unpaid rent AND unpaid Black Hole fuel both route through one liquidation
 *   demand; fuel debt has a null creditor ("the bank") and releases the ship
 *   when settled. Bankruptcy releases properties to unowned (not to the
 *   creditor) and transfers remaining credits to the creditor (bank: vanish).
 * - One build/upgrade action per landing: the view consumes the landing
 *   decision once; re-renders never re-prompt.
 */
import { BOARD, spaceAt } from "./board";
import type {
	ColorGroupId,
	GameState,
	LiquidationDemand,
	LogEntry,
	Player,
	PropertySpace,
} from "./types";

/** Flat purchase price for every Galaxy / Warp Gate. */
export const GALAXY_PRICE = 200;
/** Rent by galaxies controlled: 1 → 25, 2 → 50, 3 → 100, 4 → 200. */
export const GALAXY_RENT: readonly number[] = [25, 50, 100, 200];
/** Upgrade level meaning "Starbase" (tiers 1–3 are Outposts). */
export const STARBASE_LEVEL = 4;
/** Sell-back and mortgage rate: 50% of purchase price. */
export const LIQUIDATION_RATE = 0.5;

/**
 * Sector Pressure (M4 escalation rule, documented in Help + the Inspector):
 * Mission Grants (+200₡/lap) and the card decks keep injecting credits, so
 * rent circulation alone can stalemate a standard match. From
 * PRESSURE_START_ROUND onward, every rent climbs PRESSURE_STEP per completed
 * round — linear, transparent, and announced in the activity log. This is an
 * escalation of the rent curve, NOT a turn cap: matches still end by
 * elimination, and the first ten rounds play at the base curve.
 */
export const PRESSURE_START_ROUND = 6;
/** Fractional rent increase per round past the start (0.25 = +25%/round). */
export const PRESSURE_STEP = 0.75;

/**
 * The current Sector Pressure rent multiplier (1 before the start round,
 * then +PRESSURE_STEP per completed round). Single source of truth: every
 * rent computation routes through computeRent, which applies this.
 */
export function pressureMultiplier(state: GameState): number {
	if (state.round < PRESSURE_START_ROUND) return 1;
	return 1 + (state.round - PRESSURE_START_ROUND + 1) * PRESSURE_STEP;
}

/** What the active player's landing demands, derived by the engine, consumed once by the view. */
export type LandingDecision =
	| { readonly kind: "none" }
	| { readonly kind: "buy"; readonly index: number; readonly price: number }
	| {
			readonly kind: "rent";
			readonly index: number;
			/** 0 when the landed property is mortgaged (no rent due). */
			readonly amount: number;
			readonly creditor: number;
	  }
	| {
			/** Hostile Takeover modifier: buy an enemy's un-upgraded planet at 2×. */
			readonly kind: "takeover";
			readonly index: number;
			/** 2× the planet's base price, paid to the owner. */
			readonly price: number;
			readonly owner: number;
	  }
	| {
			readonly kind: "upgrade";
			readonly index: number;
			/** Current level: 0–3 outposts, 4 starbase (never returned at 4). */
			readonly level: number;
			readonly canStarbase: boolean;
	  };

export type UpgradeTier = "outpost" | "starbase";

/** The active player (kept local so this module never imports game.ts). */
function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

/** Returns a new state with one player slot replaced (shared by game.ts/cards.ts). */
export function replacePlayer(state: GameState, index: number, player: Player): GameState {
	const players = state.players.slice();
	players[index] = player;
	return { ...state, players };
}

/**
 * Guards actions that require a live match, a non-eliminated active player,
 * and NO open Orbital Auction (M7): while an auction owns the table, every
 * turn action (roll, end turn, buy, build, seize, liquidate) throws — the
 * auction's own settlement code deliberately avoids this guard.
 */
export function assertPlayable(state: GameState): void {
	if (state.winner !== null) throw new Error("The match is already over.");
	if (active(state).isEliminated) throw new Error("The active player is eliminated.");
	if (state.auction !== null) {
		throw new Error("An Orbital Auction is in progress — settle it first.");
	}
}

/** Blocks spending actions while a debt is unresolved. */
function assertNoDebt(state: GameState): void {
	if (state.liquidation !== null) throw new Error("Settle the current debt first.");
}

/** Purchase price of a property (space price) or galaxy (flat GALAXY_PRICE). */
export function priceOf(index: number): number {
	const space = spaceAt(index);
	if (space.kind === "property") return space.price;
	if (space.kind === "galaxy") return GALAXY_PRICE;
	throw new Error(`${space.name} is not a purchasable space.`);
}

export function upgradeLevel(state: GameState, index: number): number {
	return state.upgrades[index] ?? 0;
}

/** Cost of the next Outpost (half the property price, rounded). */
export function outpostCost(index: number): number {
	return Math.round(priceOf(index) / 2);
}

/** Cost of the Starbase tier: the property's full price (outposts are sunk). */
export function starbaseCost(index: number): number {
	return priceOf(index);
}

/**
 * 50% refund for selling ONE tier at `level`: an Outpost (levels 1–3) refunds
 * half its purchase price (price/4); the Starbase (level 4) refunds half its
 * full-price cost (price/2).
 */
export function sellValue(index: number, level: number): number {
	if (level === STARBASE_LEVEL) return Math.round(starbaseCost(index) * LIQUIDATION_RATE);
	return Math.round(outpostCost(index) * LIQUIDATION_RATE);
}

/** 50% mortgage proceeds for a property or galaxy. */
export function mortgageProceeds(index: number): number {
	return Math.round(priceOf(index) * LIQUIDATION_RATE);
}

/**
 * True when the player owns both properties of a color pair. Mortgaged
 * siblings still count (classic rule — ownership drives the bonus).
 */
export function ownsFullPair(
	state: GameState,
	playerId: number,
	colorGroup: ColorGroupId,
): boolean {
	const group = BOARD.filter(
		(space) => space.kind === "property" && space.colorGroup === colorGroup,
	);
	return group.length === 2 && group.every((space) => state.owners[space.index] === playerId);
}

/** Rent for owning `ownedCount` galaxies (0 for none; clamped at the top curve). */
export function galaxyRentFor(ownedCount: number): number {
	if (ownedCount <= 0) return 0;
	return GALAXY_RENT[Math.min(ownedCount, GALAXY_RENT.length) - 1] ?? 0;
}

/**
 * Rent due when `payerId` lands on `index`. 0 when unowned, self-owned, or
 * mortgaged. Properties: tier by upgrade level, doubled for a full pair;
 * galaxies: scaled by the owner's total galaxy count. Sector Pressure
 * (pressureMultiplier) scales whatever the curve yields, rounded to credits.
 */
export function computeRent(state: GameState, index: number, payerId: number): number {
	const space = spaceAt(index);
	const owner = state.owners[index];
	if (owner === undefined || owner === payerId) return 0;
	if (state.mortgaged[index] === true) return 0;
	const pressure = pressureMultiplier(state);
	if (space.kind === "galaxy") {
		const owned = BOARD.filter(
			(s) => s.kind === "galaxy" && state.owners[s.index] === owner,
		).length;
		return Math.round(galaxyRentFor(owned) * pressure);
	}
	if (space.kind !== "property") return 0;
	const property = space as PropertySpace;
	const base = property.rentTiers[Math.min(upgradeLevel(state, index), 3)];
	const pairBonus = ownsFullPair(state, owner, property.colorGroup) ? 2 : 1;
	return Math.round(base * pairBonus * pressure);
}

/**
 * Derives what the active player's current landing demands. Pure derivation —
 * the store decides when to show a dialog and calls the action functions to
 * resolve it. Lands on: nothing (special spaces, own mortgaged/maxed
 * property), buy (unowned), takeover (Hostile Takeover on an enemy's
 * un-upgraded, unmortgaged planet), rent (enemy-owned; amount 0 = mortgaged),
 * or upgrade (own property with at least one build option available).
 */
export function resolveLanding(state: GameState): LandingDecision {
	const player = active(state);
	const space = spaceAt(player.position);
	if (space.kind !== "property" && space.kind !== "galaxy") return { kind: "none" };
	const owner = state.owners[space.index];
	if (owner === undefined) {
		return { kind: "buy", index: space.index, price: priceOf(space.index) };
	}
	if (owner === player.id) {
		if (space.kind !== "property" || state.mortgaged[space.index] === true) {
			return { kind: "none" };
		}
		const level = upgradeLevel(state, space.index);
		if (level >= STARBASE_LEVEL) return { kind: "none" };
		const canStarbase = level === 3 && ownsFullPair(state, player.id, space.colorGroup);
		if (level >= 3 && !canStarbase) return { kind: "none" };
		return { kind: "upgrade", index: space.index, level, canStarbase };
	}
	// Hostile Takeover: planets only (a 2× galaxy buyout would be invented
	// rules), never upgraded or mortgaged holdings.
	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		upgradeLevel(state, space.index) === 0 &&
		state.mortgaged[space.index] !== true
	) {
		return {
			kind: "takeover",
			index: space.index,
			price: space.price * 2,
			owner,
		};
	}
	return {
		kind: "rent",
		index: space.index,
		amount: computeRent(state, space.index, player.id),
		creditor: owner,
	};
}

/**
 * Hostile Takeover (modifier): the active player buys an enemy's un-upgraded,
 * unmortgaged planet from them at 2× its base price. The price transfers to
 * the owner and ownership flips; upgrades stay at 0 by the eligibility rule.
 * The view only offers this when the buyer can afford it (the Buy-dialog
 * pattern), so no debt routing lives here.
 */
export function acceptTakeover(state: GameState, index: number): GameState {
	assertPlayable(state);
	assertNoDebt(state);
	const space = spaceAt(index);
	if (space.kind !== "property") throw new Error("Only planets can be seized.");
	const player = active(state);
	const owner = state.owners[index];
	if (owner === undefined || owner === player.id) {
		throw new Error(`${space.name} is not an enemy holding.`);
	}
	if (!state.modifiers.hostileTakeover) throw new Error("Hostile Takeover is not in effect.");
	if (upgradeLevel(state, index) > 0) throw new Error("Upgraded planets cannot be seized.");
	if (state.mortgaged[index] === true) throw new Error("Mortgaged planets cannot be seized.");
	const price = space.price * 2;
	if (player.credits < price) throw new Error(`${player.name} cannot afford the seizure.`);
	const ownerName = state.players.find((p) => p.id === owner)?.name ?? "the owner";
	let next = withCredits(state, player.id, -price);
	next = withCredits(next, owner, price);
	next = { ...next, owners: { ...next.owners, [index]: player.id } };
	return appendLog(
		next,
		player.id,
		`${player.name} seized ${space.name} from ${ownerName} for ${price}₡ (2× base).`,
	);
}

/**
 * Net worth for the Turn Limit modifier: credits + every owned property and
 * galaxy at full price; mortgaged holdings count at their 50% mortgage value.
 */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players.find((p) => p.id === playerId);
	if (!player) return 0;
	let total = player.credits;
	for (const key of Object.keys(state.owners).map(Number)) {
		if (state.owners[key] !== playerId) continue;
		total += state.mortgaged[key] === true ? mortgageProceeds(key) : priceOf(key);
	}
	return total;
}

/** Appends a log entry (ids are positions; the log is never trimmed in M2). */
export function appendLog(state: GameState, playerId: number | null, text: string): GameState {
	const entry: LogEntry = {
		id: state.log.length,
		turn: state.turnCount + 1,
		playerId,
		text,
	};
	return { ...state, log: [...state.log, entry] };
}

/** Applies a credit delta to one player (shared by game.ts/cards.ts). */
export function withCredits(state: GameState, playerId: number, delta: number): GameState {
	const players = state.players.map((p) =>
		p.id === playerId ? { ...p, credits: p.credits + delta } : p,
	);
	return { ...state, players };
}

/**
 * Credits a sale/mortgage raises. While the active player owes a debt,
 * proceeds pay the debt down first and only the excess lands in credits;
 * settling a fuel debt frees the trapped ship.
 */
function applyProceeds(
	state: GameState,
	playerId: number,
	amount: number,
	text: string,
): GameState {
	const demand = state.liquidation;
	if (demand === null || active(state).id !== playerId) {
		return appendLog(withCredits(state, playerId, amount), playerId, text);
	}
	const paid = Math.min(demand.owed, amount);
	const excess = amount - paid;
	let next = withCredits(state, playerId, excess);
	next = appendLog(next, playerId, `${text} ${paid}₡ toward the debt.`);
	if (demand.owed - paid > 0) {
		return { ...next, liquidation: { ...demand, owed: demand.owed - paid } };
	}
	// Debt fully settled.
	if (demand.source === "fuel") {
		const player = next.players[next.currentPlayerIndex];
		const players = next.players.map((p) =>
			p.id === playerId ? { ...p, inBlackHole: false, blackHoleTurns: 0 } : p,
		);
		next = { ...next, players };
		next = appendLog(
			{ ...next, liquidation: null },
			playerId,
			`${player.name} settled the fuel debt and broke free of the Event Horizon.`,
		);
		return next;
	}
	return appendLog({ ...next, liquidation: null }, null, "Debt settled — the ledger is clear.");
}

/** Buys an unowned property or galaxy for the active player. */
export function buyProperty(state: GameState, index: number): GameState {
	assertPlayable(state);
	assertNoDebt(state);
	const space = spaceAt(index);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} cannot be bought.`);
	}
	if (state.owners[index] !== undefined) {
		throw new Error(`${space.name} already has an owner.`);
	}
	const player = active(state);
	const price = priceOf(index);
	if (player.credits < price) {
		throw new Error(`${player.name} cannot afford ${space.name} (${price}₡).`);
	}
	let next = withCredits(state, player.id, -price);
	next = { ...next, owners: { ...next.owners, [index]: player.id } };
	return appendLog(next, player.id, `${player.name} bought ${space.name} for ${price}₡.`);
}

/** Marks an unowned landing as passed (no auction in M2); logs the pass. */
export function passProperty(state: GameState, index: number): GameState {
	assertPlayable(state);
	const space = spaceAt(index);
	if (state.owners[index] !== undefined) {
		throw new Error(`${space.name} is not unowned.`);
	}
	return appendLog(state, active(state).id, `${active(state).name} passed on ${space.name}.`);
}

/**
 * Settles the rent due at the active player's landing. Handles all three
 * outcomes in one call: mortgaged (no rent, logged), affordable (transfer +
 * log), unaffordable (opens a liquidation demand owed to the creditor).
 */
export function payRent(state: GameState): GameState {
	assertPlayable(state);
	if (state.liquidation !== null) throw new Error("Settle the current debt first.");
	const player = active(state);
	const space = spaceAt(player.position);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} charges no rent.`);
	}
	const creditor = state.owners[space.index];
	if (creditor === undefined || creditor === player.id) {
		throw new Error("No rent is due here.");
	}
	const amount = computeRent(state, space.index, player.id);
	if (amount === 0) {
		return appendLog(
			state,
			player.id,
			`${player.name} landed on ${space.name} — no rent (mortgaged).`,
		);
	}
	const creditorName = state.players.find((p) => p.id === creditor)?.name ?? "the creditor";
	if (player.credits >= amount) {
		let next = withCredits(state, player.id, -amount);
		next = withCredits(next, creditor, amount);
		return appendLog(
			next,
			player.id,
			`${player.name} landed on ${space.name} and paid ${amount}₡ rent to ${creditorName}.`,
		);
	}
	const demand: LiquidationDemand = { owed: amount, creditorId: creditor, source: "rent" };
	return appendLog(
		{ ...state, liquidation: demand },
		player.id,
		`${player.name} can't pay ${amount}₡ rent on ${space.name} — liquidation!`,
	);
}

/** Builds one upgrade tier on the active player's own, unmortgaged property. */
export function buildUpgrade(state: GameState, index: number, tier: UpgradeTier): GameState {
	assertPlayable(state);
	assertNoDebt(state);
	const space = spaceAt(index);
	if (space.kind !== "property") throw new Error("Only planets and moons can be upgraded.");
	const player = active(state);
	if (state.owners[index] !== player.id) {
		throw new Error(`${player.name} can only upgrade their own properties.`);
	}
	if (state.mortgaged[index] === true) {
		throw new Error("Mortgaged properties cannot be upgraded.");
	}
	const level = upgradeLevel(state, index);
	let cost: number;
	let nextLevel: number;
	if (tier === "outpost") {
		if (level >= 3) throw new Error("Outpost limit reached — build the Starbase instead.");
		cost = outpostCost(index);
		nextLevel = level + 1;
	} else {
		if (level !== 3) throw new Error("The Starbase requires 3 Outposts first.");
		if (!ownsFullPair(state, player.id, space.colorGroup)) {
			throw new Error("The Starbase requires owning the full color pair.");
		}
		cost = starbaseCost(index);
		nextLevel = STARBASE_LEVEL;
	}
	if (player.credits < cost) throw new Error(`${player.name} cannot afford the ${tier}.`);
	let next = withCredits(state, player.id, -cost);
	next = { ...next, upgrades: { ...next.upgrades, [index]: nextLevel } };
	const label = tier === "outpost" ? `Outpost ${nextLevel}/3` : "Starbase";
	return appendLog(
		next,
		player.id,
		`${player.name} built a ${label} on ${space.name} (−${cost}₡).`,
	);
}

/** Logs a declined upgrade prompt (no state change beyond the log). */
export function skipUpgrade(state: GameState, index: number): GameState {
	assertPlayable(state);
	const space = spaceAt(index);
	return appendLog(state, active(state).id, `${active(state).name} left ${space.name} unupgraded.`);
}

/** Sells one upgrade tier back at 50%; the Starbase drops the level to 3. */
export function sellUpgrade(state: GameState, index: number): GameState {
	assertPlayable(state);
	const level = upgradeLevel(state, index);
	if (level === 0) throw new Error("There is nothing to sell here.");
	const player = active(state);
	if (state.owners[index] !== player.id) {
		throw new Error(`${player.name} can only sell their own upgrades.`);
	}
	const space = spaceAt(index);
	const refund = sellValue(index, level);
	const nextLevel = level === STARBASE_LEVEL ? 3 : level - 1;
	const next: GameState = { ...state, upgrades: { ...state.upgrades, [index]: nextLevel } };
	const label = level === STARBASE_LEVEL ? "Starbase" : `Outpost ${level}/3`;
	return applyProceeds(
		next,
		player.id,
		refund,
		`${player.name} sold the ${label} on ${space.name} (+${refund}₡).`,
	);
}

/** Mortgages an owned, upgrade-free property or galaxy at 50% of its price. */
export function mortgageProperty(state: GameState, index: number): GameState {
	assertPlayable(state);
	const space = spaceAt(index);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		throw new Error(`${space.name} cannot be mortgaged.`);
	}
	const player = active(state);
	if (state.owners[index] !== player.id) {
		throw new Error(`${player.name} can only mortgage their own properties.`);
	}
	if (state.mortgaged[index] === true) throw new Error(`${space.name} is already mortgaged.`);
	if (upgradeLevel(state, index) > 0) {
		throw new Error("Sell all upgrades before mortgaging.");
	}
	const proceeds = mortgageProceeds(index);
	const next: GameState = { ...state, mortgaged: { ...state.mortgaged, [index]: true } };
	return applyProceeds(
		next,
		player.id,
		proceeds,
		`${player.name} mortgaged ${space.name} (+${proceeds}₡).`,
	);
}

/**
 * The debtor gives up: eliminated, remaining credits transfer to the creditor
 * (bank debt: they vanish), properties release to unowned and unmortgaged,
 * upgrades are destroyed, the demand clears, and victory is checked.
 */
export function declareBankruptcy(state: GameState): GameState {
	assertPlayable(state);
	const demand = state.liquidation;
	if (demand === null) throw new Error("There is no debt to declare bankruptcy against.");
	const player = active(state);
	const { creditorId } = demand;
	const players = state.players.map((p) => {
		if (p.id === player.id) return { ...p, credits: 0, isEliminated: true };
		if (creditorId !== null && p.id === creditorId) {
			return { ...p, credits: p.credits + player.credits };
		}
		return p;
	});
	const owners: Record<number, number> = { ...state.owners };
	const upgrades: Record<number, number> = { ...state.upgrades };
	const mortgaged: Record<number, boolean> = { ...state.mortgaged };
	for (const key of Object.keys(owners).map(Number)) {
		if (owners[key] === player.id) {
			delete owners[key];
			delete upgrades[key];
			delete mortgaged[key];
		}
	}
	let next: GameState = { ...state, players, owners, upgrades, mortgaged, liquidation: null };
	next = appendLog(next, player.id, `${player.name} declared bankruptcy — out of the game!`);
	return checkVictory(next);
}

/** Sets the winner once only one pilot remains (idempotent). */
export function checkVictory(state: GameState): GameState {
	if (state.winner !== null) return state;
	const alive = state.players.filter((p) => !p.isEliminated);
	if (alive.length !== 1) return state;
	const winner = alive[0];
	return appendLog(
		{ ...state, winner: winner.id },
		winner.id,
		`${winner.name} is the last pilot standing — victory!`,
	);
}
