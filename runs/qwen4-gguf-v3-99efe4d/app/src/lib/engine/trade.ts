/**
 * Direct Asset Trading (M7) — the pure offer/validation/execution layer.
 *
 * Reverses the pre-M7 "no trading" rule: the active pilot may offer any
 * combination of credits, UN-UPGRADED + UN-MORTGAGED Planets/Galaxies, and
 * held Escape Thrusters cards to any other solvent pilot. Human recipients
 * answer through the Trade Review dialog; AI recipients evaluate through the
 * pure valuation below (ai.ts reads it — no duplicated formulas).
 *
 * Rule decisions (documented per docs/8-milestone-trading-auctions.md):
 * - Offers are TWO-SIDED: `from` is what the proposer hands over, `to` is
 *   what the proposer receives. One pending offer exists at a time (the save
 *   envelope's `pendingTrade`); offers never block turns — the recipient
 *   answers from the HUD inbox, the proposer may withdraw, and an offer is
 *   VOIDED the moment either party is eliminated or the match ends.
 * - Mortgaged holdings are NOT tradeable: that closes the debt-dodge hole
 *   (a pilot cannot hand a mortgage to a rival to escape a liquidation).
 *   Upgraded holdings are not tradeable either (Outposts/Starbases stay put).
 * - ACCEPT RE-VALIDATES against the LIVE state: the world drifts while an
 *   offer waits (the proposer upgrades or mortgages, the recipient is
 *   eliminated, a debt opens). A stale offer is declined with a logged
 *   reason and cleared — it can never execute against a changed board.
 * - Execution is atomic: one new GameState with the credit transfer, the
 *   ownership flip, the thruster hand-over, and the log entry. System
 *   Bonuses, Starbase eligibility, and net worth are DERIVED from
 *   `owners`/`upgrades` (ownsFullPair/netWorth) — there are no stored flags
 *   to update, so they can never desync.
 *
 * Pure module: no Svelte, no DOM, no globals; imports only the engine.
 */
import { BOARD, spaceAt } from "./board";
import {
	appendLog,
	assertPlayable,
	GALAXY_PRICE,
	galaxyRentFor,
	priceOf,
	replacePlayer,
	upgradeLevel,
	withCredits,
} from "./economy";
import type { GameState, Player, TradeAssets, TradeOffer } from "./types";

/** Flat value of one Escape Thrusters card in AI valuation (fuel-cost parity). */
export const TRADE_THRUSTER_VALUE = 100;
/** A pair-completing planet is worth this fraction above its list price. */
export const TRADE_PAIR_PREMIUM = 0.5;
/**
 * Capitalization factor for the marginal galaxy rent step: acquiring a
 * galaxy moves the owner up the 25/50/100/200 rent curve, so a galaxy is
 * worth its price plus the rent step it unlocks, capitalized (review of the
 * M7 RFC: without this, galaxy-heavy boards are systematically undervalued).
 */
export const TRADE_GALAXY_SYNERGY = 6;

/** Why an offer was (or would be) rejected — a typed, UI-renderable union. */
export type TradeRejection =
	| { readonly code: "selfTrade" }
	| { readonly code: "matchOver" }
	| { readonly code: "liquidationOpen" }
	| { readonly code: "auctionOpen" }
	| { readonly code: "emptyOffer" }
	| { readonly code: "eliminated"; readonly playerId: number }
	| { readonly code: "creditsExceed"; readonly side: "from" | "to" }
	| { readonly code: "notOwned"; readonly playerId: number; readonly index: number }
	| { readonly code: "upgraded"; readonly playerId: number; readonly index: number }
	| { readonly code: "mortgaged"; readonly playerId: number; readonly index: number }
	| { readonly code: "notTradeableKind"; readonly index: number }
	| { readonly code: "thrustersNotHeld"; readonly playerId: number }
	| { readonly code: "duplicateAsset"; readonly index: number };

/** Human-readable reason copy for a rejection (Help/log/UI share it). */
export function tradeRejectionText(rejection: TradeRejection): string {
	switch (rejection.code) {
		case "selfTrade":
			return "you cannot trade with yourself";
		case "matchOver":
			return "the match is over";
		case "liquidationOpen":
			return "a debt must be settled first";
		case "auctionOpen":
			return "an Orbital Auction is in progress";
		case "emptyOffer":
			return "the offer puts nothing on the table";
		case "eliminated":
			return "a pilot has been eliminated";
		case "creditsExceed":
			return "the credits exceed one balance";
		case "notOwned":
			return `${spaceAt(rejection.index).name} is no longer held`;
		case "upgraded":
			return `${spaceAt(rejection.index).name} carries upgrades`;
		case "mortgaged":
			return `${spaceAt(rejection.index).name} is mortgaged`;
		case "notTradeableKind":
			return `${spaceAt(rejection.index).name} is not a tradable holding`;
		case "thrustersNotHeld":
			return "the Escape Thrusters cards are no longer held";
		case "duplicateAsset":
			return `${spaceAt(rejection.index).name} appears twice`;
	}
}

function playerById(state: GameState, id: number): Player {
	const player = state.players.find((candidate) => candidate.id === id);
	if (!player) throw new Error(`Unknown pilot id ${id}.`);
	return player;
}

/** Validates one side's assets against the pilot who must hand them over. */
function validateSide(
	state: GameState,
	ownerId: number,
	assets: TradeAssets,
	side: "from" | "to",
): TradeRejection | null {
	const owner = playerById(state, ownerId);
	if (!Number.isInteger(assets.credits) || assets.credits < 0) {
		return { code: "creditsExceed", side };
	}
	if (assets.credits > owner.credits) return { code: "creditsExceed", side };
	if (!Number.isInteger(assets.thrusters) || assets.thrusters < 0) {
		return { code: "thrustersNotHeld", playerId: ownerId };
	}
	const held = owner.heldCards.filter((card) => card === "escapeThrusters").length;
	if (assets.thrusters > held) return { code: "thrustersNotHeld", playerId: ownerId };

	const seen = new Set<number>();
	const checkIndex = (index: number, kind: "property" | "galaxy"): TradeRejection | null => {
		if (!Number.isInteger(index) || index < 0 || index >= BOARD.length) {
			return { code: "notTradeableKind", index: Number.isInteger(index) ? index : 0 };
		}
		if (seen.has(index)) return { code: "duplicateAsset", index };
		seen.add(index);
		const space = spaceAt(index);
		if (space.kind !== kind) return { code: "notTradeableKind", index };
		if (state.owners[index] !== ownerId) return { code: "notOwned", playerId: ownerId, index };
		if (upgradeLevel(state, index) > 0) return { code: "upgraded", playerId: ownerId, index };
		if (state.mortgaged[index] === true) return { code: "mortgaged", playerId: ownerId, index };
		return null;
	};
	for (const index of assets.planetIndexes) {
		const rejection = checkIndex(index, "property");
		if (rejection) return rejection;
	}
	for (const index of assets.galaxyIndexes) {
		const rejection = checkIndex(index, "galaxy");
		if (rejection) return rejection;
	}
	return null;
}

/**
 * The total validator: null when the offer is legal RIGHT NOW, or the first
 * rejection found. Total and deterministic — the AI recipient and the accept
 * path both route through it, so a verdict is never a guess.
 */
export function validateTradeOffer(state: GameState, offer: TradeOffer): TradeRejection | null {
	if (state.winner !== null) return { code: "matchOver" };
	if (state.auction !== null) return { code: "auctionOpen" };
	if (state.liquidation !== null) return { code: "liquidationOpen" };
	if (offer.fromId === offer.toId) return { code: "selfTrade" };
	for (const id of [offer.fromId, offer.toId]) {
		const player = state.players.find((candidate) => candidate.id === id);
		if (!player || player.isEliminated) return { code: "eliminated", playerId: id };
	}
	const givesSomething =
		offer.from.credits > 0 ||
		offer.from.thrusters > 0 ||
		offer.from.planetIndexes.length > 0 ||
		offer.from.galaxyIndexes.length > 0;
	const receivesSomething =
		offer.to.credits > 0 ||
		offer.to.thrusters > 0 ||
		offer.to.planetIndexes.length > 0 ||
		offer.to.galaxyIndexes.length > 0;
	if (!givesSomething && !receivesSomething) return { code: "emptyOffer" };
	return (
		validateSide(state, offer.fromId, offer.from, "from") ??
		validateSide(state, offer.toId, offer.to, "to")
	);
}

/** The empty asset bundle (offer-builder starting point + test fixtures). */
export function emptyTradeAssets(): TradeAssets {
	return { credits: 0, planetIndexes: [], galaxyIndexes: [], thrusters: 0 };
}

/**
 * Logs a submitted offer (the offer itself lives in the save envelope — the
 * engine never stores it). Throws on an invalid offer: callers validate
 * first, so a throw here is a programming error, never a game outcome.
 */
export function proposeTradeOffer(state: GameState, offer: TradeOffer): GameState {
	assertPlayable(state);
	const rejection = validateTradeOffer(state, offer);
	if (rejection !== null) {
		throw new Error(`Trade proposal rejected: ${tradeRejectionText(rejection)}.`);
	}
	const from = playerById(state, offer.fromId);
	const to = playerById(state, offer.toId);
	return appendLog(
		state,
		from.id,
		`${from.name} offered ${to.name} a trade: ${describeOffer(offer)}.`,
	);
}

/**
 * Executes an accepted trade atomically: credits move, ownership flips,
 * thruster cards hand over, and the log records the deal. Re-validates
 * against the live state first — an accepted-but-stale offer throws instead
 * of executing (the view store re-validates and logs a decline instead).
 */
export function executeTrade(state: GameState, offer: TradeOffer): GameState {
	const rejection = validateTradeOffer(state, offer);
	if (rejection !== null) {
		throw new Error(`Trade execution rejected: ${tradeRejectionText(rejection)}.`);
	}
	// Credits flow each way: the proposer hands over `from` and receives `to`;
	// the recipient does the reverse. Net each side accordingly (conserved).
	let next = withCredits(state, offer.fromId, offer.to.credits - offer.from.credits);
	next = withCredits(next, offer.toId, offer.from.credits - offer.to.credits);

	const owners = { ...next.owners };
	for (const index of [...offer.from.planetIndexes, ...offer.from.galaxyIndexes]) {
		owners[index] = offer.toId;
	}
	for (const index of [...offer.to.planetIndexes, ...offer.to.galaxyIndexes]) {
		owners[index] = offer.fromId;
	}
	next = { ...next, owners };

	// Thruster hand-over: remove N from the giver, add N to the recipient.
	if (offer.from.thrusters > 0 || offer.to.thrusters > 0) {
		next = moveThrusters(next, offer.fromId, offer.toId, offer.from.thrusters);
		next = moveThrusters(next, offer.toId, offer.fromId, offer.to.thrusters);
	}

	const from = playerById(next, offer.fromId);
	const to = playerById(next, offer.toId);
	return appendLog(
		next,
		from.id,
		`${from.name} and ${to.name} completed a trade: ${describeOffer(offer)}.`,
	);
}

/** Moves `count` Escape Thrusters cards between two seats (validated count). */
function moveThrusters(state: GameState, fromId: number, toId: number, count: number): GameState {
	const giver = playerById(state, fromId);
	const receiver = playerById(state, toId);
	const giverHeld = giver.heldCards.filter((card) => card === "escapeThrusters");
	if (giverHeld.length < count) {
		throw new Error("Thruster hand-over exceeds the cards held.");
	}
	let next = replacePlayer(state, giver.id, {
		...giver,
		heldCards: giver.heldCards.slice(0, giver.heldCards.length - count),
	});
	next = replacePlayer(next, receiver.id, {
		...receiver,
		heldCards: [
			...receiver.heldCards,
			...Array.from({ length: count }, () => "escapeThrusters" as const),
		],
	});
	return next;
}

/** Logs a declined offer — explicit decline, stale accept, or void. */
export function logTradeDecline(state: GameState, offer: TradeOffer, reason: string): GameState {
	const from = playerById(state, offer.fromId);
	const to = playerById(state, offer.toId);
	return appendLog(state, to.id, `${to.name} turned down ${from.name}'s trade — ${reason}.`);
}

/** Logs a proposer withdrawal (the offer is cleared by the caller). */
export function logTradeWithdrawn(state: GameState, offer: TradeOffer): GameState {
	const from = playerById(state, offer.fromId);
	const to = playerById(state, offer.toId);
	return appendLog(state, from.id, `${from.name} withdrew the trade offer to ${to.name}.`);
}

/** The tradeable ring indices a seat may put on the table (bare + unmortgaged). */
export function tradeableHoldings(
	state: GameState,
	playerId: number,
): { planets: readonly number[]; galaxies: readonly number[] } {
	const planets: number[] = [];
	const galaxies: number[] = [];
	for (const space of BOARD) {
		if (state.owners[space.index] !== playerId) continue;
		if (upgradeLevel(state, space.index) > 0) continue;
		if (state.mortgaged[space.index] === true) continue;
		if (space.kind === "property") planets.push(space.index);
		if (space.kind === "galaxy") galaxies.push(space.index);
	}
	return { planets, galaxies };
}

/** How many galaxies `playerId` controls (galaxy-rent synergy input). */
function galaxyCount(state: GameState, playerId: number): number {
	return BOARD.filter((space) => space.kind === "galaxy" && state.owners[space.index] === playerId)
		.length;
}

/** True when acquiring `index` completes a color pair the buyer already holds. */
function completesPairHere(state: GameState, playerId: number, index: number): boolean {
	const space = spaceAt(index);
	if (space.kind !== "property") return false;
	const group = BOARD.filter(
		(candidate) =>
			candidate.kind === "property" &&
			candidate.colorGroup === space.colorGroup &&
			candidate.index !== index,
	);
	return group.length === 1 && state.owners[group[0].index] === playerId;
}

/**
 * The deterministic asset valuation behind every AI trade verdict:
 * - credits at face value;
 * - planets at list price, +50% when the receiver would complete a color pair;
 * - galaxies at list price + the marginal rent step they unlock, capitalized
 *   by TRADE_GALAXY_SYNERGY (the rent curve scales with galaxies owned);
 * - Escape Thrusters at TRADE_THRUSTER_VALUE each.
 * Pure and total — identical inputs always yield identical scores.
 */
export function assetValueFor(state: GameState, playerId: number, assets: TradeAssets): number {
	let total = assets.credits + assets.thrusters * TRADE_THRUSTER_VALUE;
	for (const index of assets.planetIndexes) {
		const price = priceOf(index);
		total +=
			price +
			(completesPairHere(state, playerId, index) ? Math.round(price * TRADE_PAIR_PREMIUM) : 0);
	}
	const owned = galaxyCount(state, playerId);
	for (let i = 0; i < assets.galaxyIndexes.length; i += 1) {
		// Each additional galaxy climbs one rent step; the steps compound.
		const step = galaxyRentFor(owned + i + 1) - galaxyRentFor(owned + i);
		total += GALAXY_PRICE + step * TRADE_GALAXY_SYNERGY;
	}
	return total;
}

/**
 * The recipient's score for an offer: what they RECEIVE minus what they GIVE,
 * both at `assetValueFor` prices. ai.ts turns this into accept/decline with
 * profile thresholds; the value is deterministic and never throws.
 */
export function evaluateTradeFor(state: GameState, recipientId: number, offer: TradeOffer): number {
	return (
		assetValueFor(state, recipientId, offer.from) - assetValueFor(state, recipientId, offer.to)
	);
}

/** The offer as UI/log copy: "300₡ + Mars for Venus + Thrusters ×1".
 * Soft hyphens in board names are stripped so log/UI copy never renders
 * invisible break artifacts. */
export function describeOffer(offer: TradeOffer): string {
	return `${sideTerms(offer.from)} for ${sideTerms(offer.to)}`;
}

/** One side's terms as copy: "300₡ + Mars" / "nothing". Shared by log + UI. */
function sideTerms(assets: TradeAssets): string {
	const parts: string[] = [];
	if (assets.credits > 0) parts.push(`${assets.credits.toLocaleString("en-US")}₡`);
	for (const index of assets.planetIndexes) parts.push(spaceAt(index).name.replace(/\u00AD/g, ""));
	for (const index of assets.galaxyIndexes) parts.push(spaceAt(index).name.replace(/\u00AD/g, ""));
	if (assets.thrusters > 0) parts.push(`Thrusters ×${assets.thrusters}`);
	return parts.length > 0 ? parts.join(" + ") : "nothing";
}
