/**
 * Pure Direct Asset Trading engine (M7, docs/8-milestone-trading-auctions.md §2).
 * The earlier "No Trading" rule is reversed: during the rolling phase the
 * active commander may propose credits + un-upgraded, unmortgaged sectors +
 * kept Escape Thrusters to any other solvent seat. Human recipients answer in
 * the view layer; AI recipients answer through `evaluateAiTrade` — pure,
 * deterministic, never throwing, never stalling.
 *
 * Execution is atomic and derived-state friendly: ownership swaps are plain
 * ownerId reassignments on structure-free holdings, so System Bonus (pair
 * detection) and net worth (modifiers.ts) follow automatically. Proposals
 * themselves never persist — only executed trades and declines touch state.
 *
 * Documented two-way-door defaults:
 *  - Trades open only in the rolling phase (never mid-auction, card, debt,
 *    Black Hole, or liquidation) and only from the active seat.
 *  - Upgraded (outposts/starbase) or mortgaged sectors never trade; the UI
 *    shows them disabled with the reason instead of failing silently.
 *  - AI pilots never initiate trades (Human↔Human and Human↔AI are the
 *    spec'd flows); they only answer proposals.
 */
import { BOARD, getSpace } from "./board";
import { appendLog } from "./log";
import { clonePlayers, findPlayer } from "./players";
import type { AiProfileId, GameState, TradeOffer, TradeSide, TurnOutcome } from "./types";

/** Typed rejection codes — the UI explains each; the engine never mutates. */
export type TradeError =
	| "phaseBlocked"
	| "selfTrade"
	| "offererNotActive"
	| "seatBankrupt"
	| "creditsExceedBalance"
	| "thrustersExceedHoldings"
	| "tileUnowned"
	| "tileNotTradable"
	| "duplicateTile"
	| "emptyOffer";

/** Valuation knobs per AI profile — the whole trading personality. */
export interface TradeValuationKnobs {
	/** Accept when received value ≥ ratio × given value. */
	readonly acceptRatio: number;
	/** CR-equivalent value of one kept Escape Thruster card. */
	readonly thrusterValue: number;
	/** Extra value fraction for a sector completing the owner's color pair. */
	readonly pairPremium: number;
	/** Credits an AI recipient keeps after a trade (refuses cash drains). */
	readonly cashReserve: number;
}

export const TRADE_VALUATION: Readonly<Record<AiProfileId, TradeValuationKnobs>> = {
	conservative: { acceptRatio: 1.1, thrusterValue: 70, pairPremium: 0.5, cashReserve: 150 },
	aggressive: { acceptRatio: 1.0, thrusterValue: 60, pairPremium: 0.2, cashReserve: 40 },
};

/** True when the sector may change hands: owned, structure-free, unmortgaged. */
export function isTileTradable(state: GameState, tile: number, ownerId: number): boolean {
	const space = getSpace(tile);
	if (space.kind !== "property" && space.kind !== "galaxy") return false;
	const holding = state.ownership[tile];
	if (!holding || holding.ownerId !== ownerId) return false;
	return holding.outposts === 0 && !holding.starbase && !holding.mortgaged;
}

function sideErrors(state: GameState, side: TradeSide, ownerId: number): TradeError[] {
	const errors: TradeError[] = [];
	const owner = findPlayer(state.players, ownerId);
	if (!owner || owner.bankrupt) return ["seatBankrupt"];
	if (side.credits < 0 || side.credits > owner.credits) errors.push("creditsExceedBalance");
	if (side.thrusters < 0 || side.thrusters > owner.escapeThrusters) {
		errors.push("thrustersExceedHoldings");
	}
	const seen = new Set<number>();
	for (const tile of side.tiles) {
		if (seen.has(tile)) {
			errors.push("duplicateTile");
			continue;
		}
		seen.add(tile);
		if (!state.ownership[tile]) errors.push("tileUnowned");
		else if (!isTileTradable(state, tile, ownerId)) errors.push("tileNotTradable");
	}
	return errors;
}

/**
 * Full validation of a proposal — every failure mode as a typed code, an
 * empty array meaning the trade may execute. Never mutates state.
 */
export function validateTrade(state: GameState, offer: TradeOffer): TradeError[] {
	const errors: TradeError[] = [];
	if (state.phase !== "rolling") return ["phaseBlocked"];
	if (offer.fromId === offer.toId) return ["selfTrade"];
	const offerer = findPlayer(state.players, offer.fromId);
	const recipient = findPlayer(state.players, offer.toId);
	if (!offerer || !recipient) return ["seatBankrupt"];
	if (state.players[state.currentPlayerIndex]?.id !== offer.fromId) {
		errors.push("offererNotActive");
	}
	if (offerer.bankrupt || recipient.bankrupt) errors.push("seatBankrupt");
	errors.push(...sideErrors(state, offer.give, offer.fromId));
	errors.push(...sideErrors(state, offer.receive, offer.toId));
	const nothingGiven =
		offer.give.credits === 0 && offer.give.tiles.length === 0 && offer.give.thrusters === 0;
	const nothingReceived =
		offer.receive.credits === 0 &&
		offer.receive.tiles.length === 0 &&
		offer.receive.thrusters === 0;
	if (nothingGiven && nothingReceived) errors.push("emptyOffer");
	return [...new Set(errors)];
}

function describeSide(side: TradeSide): string {
	const parts: string[] = [];
	if (side.credits > 0) parts.push(`${side.credits} CR`);
	for (const tile of side.tiles) {
		const space = getSpace(tile);
		parts.push(space.name);
	}
	if (side.thrusters > 0) parts.push(`Escape Thrusters ×${side.thrusters}`);
	return parts.length > 0 ? parts.join(" + ") : "nothing";
}

/**
 * Executes a validated offer atomically: credits, thrusters, and ownership
 * swap in one settled transition. System Bonus and net worth are derived
 * from ownership, so they follow without extra bookkeeping.
 */
export function executeTrade(state: GameState, offer: TradeOffer): TurnOutcome {
	const errors = validateTrade(state, offer);
	if (errors.length > 0) throw new Error(`Trade rejected: ${errors.join(", ")}`);
	const players = clonePlayers(state.players);
	const giver = findPlayer(players, offer.fromId);
	const taker = findPlayer(players, offer.toId);
	if (!giver || !taker) throw new Error("Trade resolved with a missing seat");
	giver.credits -= offer.give.credits;
	taker.credits += offer.give.credits;
	taker.credits -= offer.receive.credits;
	giver.credits += offer.receive.credits;
	giver.escapeThrusters -= offer.give.thrusters;
	taker.escapeThrusters += offer.give.thrusters;
	taker.escapeThrusters -= offer.receive.thrusters;
	giver.escapeThrusters += offer.receive.thrusters;
	const ownership = { ...state.ownership };
	// Validated holdings are structure-free and unmortgaged, so swapping the
	// owner preserves the (empty) structure fields exactly.
	for (const tile of offer.give.tiles) {
		const previous = ownership[tile];
		if (!previous) throw new Error(`Trade references an unowned sector ${tile}`);
		ownership[tile] = { ...previous, ownerId: offer.toId };
	}
	for (const tile of offer.receive.tiles) {
		const previous = ownership[tile];
		if (!previous) throw new Error(`Trade references an unowned sector ${tile}`);
		ownership[tile] = { ...previous, ownerId: offer.fromId };
	}
	const log = appendLog(
		state.log,
		`Trade executed — ${giver.name} gives ${describeSide(offer.give)}, ${taker.name} gives ${describeSide(offer.receive)}`,
	);
	return {
		state: { ...state, players, ownership, log },
		events: [{ type: "tradeExecuted", fromId: offer.fromId, toId: offer.toId }],
	};
}

/**
 * Files a declined proposal in the dispatch log (the proposal itself is
 * view-layer; only the fact of the refusal reaches the state).
 */
export function recordTradeDecline(state: GameState, offer: TradeOffer): GameState {
	const giver = findPlayer(state.players, offer.fromId);
	const taker = findPlayer(state.players, offer.toId);
	return {
		...state,
		log: appendLog(
			state.log,
			`${taker?.name ?? "The recipient"} declines ${giver?.name ?? "the offerer"}'s trade proposal`,
		),
	};
}

/**
 * Value of one side of an offer from `perspectiveId`'s point of view:
 * credits at par, sectors at list price with a pair-completion premium for
 * sectors owned (or completing) that seat, thrusters at their CR equivalent.
 */
function sideValue(
	state: GameState,
	side: TradeSide,
	perspectiveId: number,
	knobs: TradeValuationKnobs,
): number {
	let value = side.credits + side.thrusters * knobs.thrusterValue;
	for (const tile of side.tiles) {
		const space = getSpace(tile);
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		let tileValue = space.price;
		if (space.kind === "property") {
			const partner = findPairPartner(tile);
			if (partner !== null && state.ownership[partner]?.ownerId === perspectiveId) {
				tileValue *= 1 + knobs.pairPremium;
			}
		}
		value += tileValue;
	}
	return value;
}

function findPairPartner(tile: number): number | null {
	const space = getSpace(tile);
	if (space.kind !== "property") return null;
	const partner = BOARD.find(
		(s) => s.kind === "property" && s.group === space.group && s.index !== tile,
	);
	return partner ? partner.index : null;
}

/**
 * Deterministic AI trade valuation for the recipient seat. Accepts fair or
 * strategically useful proposals, refuses lopsided ones, and never throws on
 * a structurally valid offer (invalid offers refuse too). Pure: reads only.
 */
export function evaluateAiTrade(state: GameState, offer: TradeOffer): boolean {
	const errors = validateTrade(state, offer);
	if (errors.length > 0) return false;
	const recipient = findPlayer(state.players, offer.toId);
	if (recipient?.controller !== "ai") return false;
	const knobs = TRADE_VALUATION[recipient.aiProfile ?? "conservative"];
	const giveValue = sideValue(state, offer.receive, offer.toId, knobs);
	const receiveValue = sideValue(state, offer.give, offer.toId, knobs);
	if (giveValue === 0) return true; // A gift toward the AI is always fair.
	if (receiveValue < knobs.acceptRatio * giveValue) return false;
	const creditsAfter = recipient.credits - offer.receive.credits + offer.give.credits;
	if (creditsAfter < knobs.cashReserve) return false;
	return true;
}
