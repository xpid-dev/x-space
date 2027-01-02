/**
 * M7 deadlock-free simulation (docs/8-milestone-trading-auctions.md §5):
 * 120+ seeded headless matches across Human/AI mixes with Orbital Auctions
 * and Direct Asset Trading switched on — including a Fast-Pace modifier
 * batch (Quick Start + Turn Limit + Hostile Takeover). Every auction
 * resolves through the real engine policies (AI ceiling logic + scripted
 * bidders), every trade proposal goes through validateTrade/executeTrade/
 * evaluateAiTrade, and the harness proves: zero throws, zero negative
 * balances, zero stalls (bounded turn/sub-phase guards), the phase ↔
 * auction cross-field invariant holds on every step, the mechanics actually
 * fire (counters > 0), and a re-run of a seed reproduces the FULL final
 * state (deep-equal, not just the counters).
 */
import { describe, expect, it } from "vitest";
import { applyAiAction, chooseAiAction, chooseAiAuctionAction } from "./ai";
import {
	auctionBidCap,
	auctionMinNextBid,
	auctionOpeningBid,
	claimAuction,
	dropOut,
	placeBid,
} from "./auction";
import { getSpace } from "./board";
import { commitPendingCard, drawPendingCard } from "./cards";
import {
	acceptTakeover,
	build,
	buy,
	declineTakeover,
	pendingAction,
	resolveLanding,
	skipUpgrade,
	takeoverOffer,
} from "./economy";
import { declareBankruptcy, mortgageProperty, sellStructure } from "./economy-liquidation";
import {
	createGame,
	endTurn,
	FUEL_COST_CR,
	resolveBlackHole,
	rollDiceAndMove,
	rollTwoDice,
} from "./game";
import {
	evaluateAiTrade,
	executeTrade,
	isTileTradable,
	recordTradeDecline,
	validateTrade,
} from "./trade";
import type { GameModifiers, GameState, TradeOffer, TradeSide, TurnOutcome } from "./types";

function lcg(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

const BUY_RESERVE_CR = 150;
const OUTPOST_RESERVE_CR = 150;
const STARBASE_RESERVE_CR = 250;
const MAX_TURNS = 1500;
const SUB_PHASE_GUARD = 80;
const AUCTION_GUARD = 80;
const LIQUIDATION_GUARD = 80;
/** Scripted human bidder keeps this light reserve under every bid. */
const BID_RESERVE_CR = 50;
/** Scripted human takeover stance: light reserve mirroring the AI knobs. */
const TAKEOVER_RESERVE_CR = 200;

interface SimStats {
	auctionsOpened: number;
	auctionsWon: number;
	auctionsAllPass: number;
	tradesExecuted: number;
	tradesDeclined: number;
	takeoversExecuted: number;
}

function freshStats(): SimStats {
	return {
		auctionsOpened: 0,
		auctionsWon: 0,
		auctionsAllPass: 0,
		tradesExecuted: 0,
		tradesDeclined: 0,
		takeoversExecuted: 0,
	};
}

function active(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("simulation lost the active commander");
	return player;
}

function assertInvariants(state: GameState, where: string): void {
	for (const player of state.players) {
		if (player.credits < 0) {
			throw new Error(`${where}: negative balance leak — ${player.name} at ${player.credits}`);
		}
	}
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (!state.players[holding.ownerId]) {
			throw new Error(`${where}: holding on tile ${key} references a missing owner`);
		}
	}
	// M7 cross-field invariant: the auction block exists exactly during the
	// awaitingAuction phase — checked on every single settled step.
	if ((state.phase === "awaitingAuction") !== (state.auction !== null)) {
		throw new Error(`${where}: phase/auction cross-field violation (${state.phase})`);
	}
}

function countMechanicEvents(
	state: GameState,
	events: readonly { type: string }[],
	stats: SimStats,
): void {
	if (events.some((e) => e.type === "auctionOpened")) stats.auctionsOpened += 1;
	if (events.some((e) => e.type === "auctionWon")) stats.auctionsWon += 1;
	if (events.some((e) => e.type === "auctionAllPass")) stats.auctionsAllPass += 1;
	if (events.some((e) => e.type === "takeover")) stats.takeoversExecuted += 1;
	void state;
}

/**
 * Mixed-policy auction resolution: AI cursor seats use the engine's AI
 * ceiling policy; human cursor seats bid the minimum raise while their light
 * reserve allows, otherwise drop. The final seat claims when affordable,
 * otherwise drops into the all-pass. Bounded by the guard — every step is a
 * strict improvement (bid ladder or shrinking order).
 */
function resolveAuction(state: GameState, rng: () => number, stats: SimStats): GameState {
	let guard = 0;
	while (state.phase === "awaitingAuction" && state.auction) {
		guard += 1;
		if (guard > AUCTION_GUARD) throw new Error(`auction stall in ${state.phase}`);
		const aiAction = chooseAiAuctionAction(state);
		if (aiAction) {
			const outcome = applyAiAction(state, aiAction, rng);
			countMechanicEvents(outcome.state, outcome.events, stats);
			state = outcome.state;
			continue;
		}
		const auction = state.auction;
		const bidderId = auction.order[auction.cursor];
		const bidder =
			bidderId === undefined ? undefined : state.players.find((p) => p.id === bidderId);
		if (bidderId === undefined || !bidder) throw new Error("empty auction order");
		const space = getSpace(auction.tile);
		const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
		const minimum = auctionMinNextBid(auction);
		const budget = Math.min(auctionBidCap(state, bidderId), bidder.credits - BID_RESERVE_CR);
		let outcome: TurnOutcome;
		if (auction.order.length === 1) {
			const claimPrice = Math.max(auction.currentBid, auctionOpeningBid(price));
			outcome = claimPrice <= budget ? claimAuction(state, bidderId) : dropOut(state, bidderId);
		} else if (minimum <= budget) {
			outcome = placeBid(state, bidderId, minimum);
		} else {
			outcome = dropOut(state, bidderId);
		}
		countMechanicEvents(outcome.state, outcome.events, stats);
		state = outcome.state;
	}
	return state;
}

function tradableTiles(state: GameState, playerId: number): number[] {
	return Object.keys(state.ownership)
		.map(Number)
		.filter((tile) => isTileTradable(state, tile, playerId))
		.sort((a, b) => a - b);
}

/**
 * Seeded trade proposals from human seats only (AI pilots never initiate —
 * the documented M7 scope). Offers are constructed from live state so they
 * are always valid; AI recipients answer through evaluateAiTrade, human
 * recipients accept (the review UI is view-layer).
 */
function maybeProposeTrade(state: GameState, rng: () => number, stats: SimStats): GameState {
	if (state.phase !== "rolling") return state;
	const offerer = active(state);
	if (offerer.controller === "ai") return state;
	if (rng() > 0.35) return state;
	const others = state.players.filter((p) => !p.bankrupt && p.id !== offerer.id);
	if (others.length === 0) return state;
	const recipient = others[Math.floor(rng() * others.length)];
	if (!recipient) return state;

	const giveCredits = Math.min(150, Math.floor(offerer.credits / 4));
	const myTiles = tradableTiles(state, offerer.id);
	const theirTiles = tradableTiles(state, recipient.id);
	const give: TradeSide =
		giveCredits > 0
			? { credits: giveCredits, tiles: [], thrusters: 0 }
			: myTiles.length > 0
				? { credits: 0, tiles: [myTiles[Math.floor(rng() * myTiles.length)] ?? 0], thrusters: 0 }
				: { credits: 0, tiles: [], thrusters: 0 };
	const receive: TradeSide =
		theirTiles.length > 0 && rng() < 0.6
			? {
					credits: 0,
					tiles: [theirTiles[Math.floor(rng() * theirTiles.length)] ?? 0],
					thrusters: 0,
				}
			: {
					credits: Math.min(100, Math.floor(recipient.credits / 4)),
					tiles: [],
					thrusters: 0,
				};
	const proposal: TradeOffer = { fromId: offerer.id, toId: recipient.id, give, receive };
	if (validateTrade(state, proposal).length > 0) return state; // defensive
	if (recipient.controller === "ai" && !evaluateAiTrade(state, proposal)) {
		stats.tradesDeclined += 1;
		return recordTradeDecline(state, proposal);
	}
	stats.tradesExecuted += 1;
	return executeTrade(state, proposal).state;
}

function liquidateUntilSettled(state: GameState): { state: GameState; turnEnded: boolean } {
	let guard = 0;
	while (state.phase === "awaitingLiquidation") {
		guard += 1;
		if (guard > LIQUIDATION_GUARD) throw new Error("liquidation stall");
		const me = active(state);
		const tiles = Object.keys(state.ownership)
			.map(Number)
			.filter((tile) => state.ownership[tile]?.ownerId === me.id)
			.sort((a, b) => a - b);
		let acted = false;
		for (const tile of tiles) {
			const holding = state.ownership[tile];
			if (!holding || holding.mortgaged) continue;
			if (holding.starbase) {
				state = sellStructure(state, tile, "starbase").state;
				acted = true;
				break;
			}
			if (holding.outposts > 0) {
				state = sellStructure(state, tile, "outpost").state;
				acted = true;
				break;
			}
			state = mortgageProperty(state, tile).state;
			acted = true;
			break;
		}
		if (!acted) {
			return { state: declareBankruptcy(state).state, turnEnded: true };
		}
		if (state.phase !== "awaitingLiquidation") break;
	}
	return { state, turnEnded: false };
}

/** Scripted human turn policy (balance-test parity) + M7 trade/auction hooks. */
function playScriptedTurn(state: GameState, rng: () => number, stats: SimStats): GameState {
	if (state.phase !== "rolling") throw new Error(`turn started outside rolling (${state.phase})`);
	state = maybeProposeTrade(state, rng, stats);
	state = rollDiceAndMove(state, rollTwoDice(rng)).state;
	if (state.phase === "rolling") state = resolveLanding(state).state;

	let subGuard = 0;
	while (state.phase !== "rolling" && state.phase !== "gameOver") {
		subGuard += 1;
		if (subGuard > SUB_PHASE_GUARD) throw new Error(`sub-phase stall in ${state.phase}`);
		switch (state.phase) {
			case "awaitingBlackHoleChoice": {
				const me = active(state);
				if (me.escapeThrusters > 0) {
					state = resolveBlackHole(state, "thruster").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else if (me.credits >= FUEL_COST_CR) {
					state = resolveBlackHole(state, "fuel").state;
					if (state.phase === "rolling") state = resolveLanding(state).state;
				} else {
					state = resolveBlackHole(state, "hold").state;
					return endTurn(state);
				}
				break;
			}
			case "awaitingCard": {
				state = drawPendingCard(state, rng).state;
				state = commitPendingCard(state).state;
				break;
			}
			case "awaitingLandingAction": {
				const action = pendingAction(state);
				if (action.kind === "buy") {
					const space = getSpace(action.tile);
					const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
					const me = active(state);
					const outcome = me.credits >= price + BUY_RESERVE_CR ? buy(state) : passLanding(state);
					countMechanicEvents(outcome.state, outcome.events, stats);
					state = outcome.state;
				} else if (action.kind === "upgrade") {
					const options = pendingUpgrade(state);
					if (options) state = build(state, options).state;
					state = skipUpgrade(state).state; // always closes the prompt
				} else if (action.kind === "takeover") {
					// Fast-Pace Hostile Takeover: mirror the AI's reserve stance with
					// a light human reserve — liquid seats take the sector, the rest
					// fall back to rent.
					const me = active(state);
					const offer = takeoverOffer(state, action.tile);
					if (offer !== null && me.credits - offer.amount >= TAKEOVER_RESERVE_CR) {
						state = acceptTakeover(state).state;
					} else {
						state = declineTakeover(state).state;
					}
				} else {
					throw new Error(`unexpected landing prompt: ${action.kind}`);
				}
				break;
			}
			case "awaitingAuction": {
				state = resolveAuction(state, rng, stats);
				break;
			}
			case "awaitingLiquidation": {
				const result = liquidateUntilSettled(state);
				state = result.state;
				if (result.turnEnded) return state;
				break;
			}
			default:
				throw new Error(`unknown phase ${state.phase satisfies never}`);
		}
	}
	if (state.phase === "gameOver") return state;
	return endTurn(state);
}

// Local shorthands keeping the scripted policy lean.
function passLanding(state: GameState) {
	// Imported lazily below to keep the import block tidy.
	return passFn(state);
}
function pendingUpgrade(state: GameState): "outpost" | "starbase" | null {
	const opts = upgradeOptionsFn(state, active(state).pos);
	if (!opts) return null;
	const me = active(state);
	if (opts.canStarbase && me.credits >= opts.starbaseCost + STARBASE_RESERVE_CR) return "starbase";
	if (opts.canOutpost && me.credits >= opts.outpostCost + OUTPOST_RESERVE_CR) return "outpost";
	return null;
}

import { pass as passFn, upgradeOptions as upgradeOptionsFn } from "./economy";

/** AI turn policy: the engine's own decisions through applyAiAction. */
function playAiTurn(state: GameState, rng: () => number, stats: SimStats): GameState {
	let guard = 0;
	while (state.phase !== "gameOver") {
		guard += 1;
		if (guard > MAX_TURNS) throw new Error(`ai turn stall in ${state.phase}`);
		if (state.phase === "awaitingAuction") {
			state = resolveAuction(state, rng, stats);
			continue;
		}
		const me = active(state);
		if (me.controller !== "ai") return state;
		const action = chooseAiAction(state, rng);
		const outcome = applyAiAction(state, action, rng);
		countMechanicEvents(outcome.state, outcome.events, stats);
		state = outcome.state;
		if (action.kind === "endTurn") return state;
		if (action.kind === "blackHole" && action.choice === "hold") {
			return endTurn(state);
		}
		if (action.kind === "card") {
			state = commitPendingCard(state).state;
		} else if (action.kind === "roll" || action.kind === "blackHole") {
			if (state.phase === "rolling") state = resolveLanding(state).state;
		}
	}
	return state;
}

interface MatchReport {
	readonly seed: number;
	readonly playerCount: number;
	readonly turns: number;
	readonly stats: SimStats;
	/** Full final state — the determinism test deep-equals it (M8 hardening). */
	readonly state: GameState;
}

function simulateMatch(
	seed: number,
	playerCount: 2 | 4,
	aiSeats: readonly number[],
	modifiers: Partial<GameModifiers> = {},
): MatchReport {
	const rng = lcg(seed);
	const stats = freshStats();
	let state = createGame(playerCount, {
		seats: Array.from({ length: playerCount }, (_, id) => ({
			controller: aiSeats.includes(id) ? ("ai" as const) : ("human" as const),
			aiProfile: aiSeats.includes(id)
				? id % 2 === 0
					? ("conservative" as const)
					: ("aggressive" as const)
				: null,
		})),
		modifiers,
		rng,
	});
	let turns = 0;
	while (state.phase !== "gameOver") {
		turns += 1;
		if (turns > MAX_TURNS) {
			throw new Error(`seed ${seed} (${playerCount}P) stalled past ${MAX_TURNS} turns`);
		}
		const me = active(state);
		state =
			me.controller === "ai" ? playAiTurn(state, rng, stats) : playScriptedTurn(state, rng, stats);
		assertInvariants(state, `seed ${seed} turn ${turns}`);
	}
	return { seed, playerCount, turns, stats, state };
}

function batch(
	seeds: readonly number[],
	playerCount: 2 | 4,
	aiSeats: readonly number[],
	modifiers: Partial<GameModifiers> = {},
) {
	const total = freshStats();
	let matchCount = 0;
	for (const seed of seeds) {
		const report = simulateMatch(seed, playerCount, aiSeats, modifiers);
		matchCount += 1;
		total.auctionsOpened += report.stats.auctionsOpened;
		total.auctionsWon += report.stats.auctionsWon;
		total.auctionsAllPass += report.stats.auctionsAllPass;
		total.tradesExecuted += report.stats.tradesExecuted;
		total.tradesDeclined += report.stats.tradesDeclined;
		total.takeoversExecuted += report.stats.takeoversExecuted;
	}
	expect(matchCount).toBe(seeds.length);
	return total;
}

describe("M7 auction & trade simulations (deadlock-free)", () => {
	it("2-player mixes (1 human + 1 AI) run 40 seeded matches clean", () => {
		const seeds = Array.from({ length: 40 }, (_, i) => 7100 + i * 13);
		const total = batch(seeds, 2, [1]);
		// The mechanics must actually fire across the batch.
		expect(total.auctionsOpened).toBeGreaterThan(0);
		expect(total.auctionsWon + total.auctionsAllPass).toBeGreaterThan(0);
		expect(total.tradesExecuted + total.tradesDeclined).toBeGreaterThan(0);
	});

	it("4-player mixes (2 human + 2 AI) run 30 seeded matches clean", () => {
		const seeds = Array.from({ length: 30 }, (_, i) => 9100 + i * 29);
		const total = batch(seeds, 4, [1, 3]);
		expect(total.auctionsOpened).toBeGreaterThan(0);
		expect(total.auctionsWon + total.auctionsAllPass).toBeGreaterThan(0);
		expect(total.tradesExecuted + total.tradesDeclined).toBeGreaterThan(0);
	});

	it("all-human scripted matches run 30 seeded matches clean", () => {
		const seeds = Array.from({ length: 30 }, (_, i) => 5300 + i * 7);
		const total = batch(seeds, 2, []);
		expect(total.auctionsOpened + total.tradesExecuted).toBeGreaterThan(0);
	});

	it("Fast-Pace modifier batches run 20 seeded matches clean", () => {
		// All three modifiers on: Quick Start deals opening ownership (hostile
		// takeover prompts become routine), Turn Limit bounds the match, and the
		// scripted policy + AI both answer takeover prompts through the engine.
		const modifiers: Partial<GameModifiers> = {
			quickStart: true,
			turnLimit: true,
			hostileTakeover: true,
		};
		const total2p = batch(
			Array.from({ length: 12 }, (_, i) => 3100 + i * 17),
			2,
			[1],
			modifiers,
		);
		const total4p = batch(
			Array.from({ length: 8 }, (_, i) => 6100 + i * 23),
			4,
			[1, 3],
			modifiers,
		);
		for (const total of [total2p, total4p]) {
			// The Fast-Pace mechanics must actually fire across the batch.
			expect(total.auctionsOpened + total.tradesExecuted + total.tradesDeclined).toBeGreaterThan(0);
		}
		expect(total2p.takeoversExecuted + total4p.takeoversExecuted).toBeGreaterThan(0);
	});

	it("re-running a seed reproduces the match exactly (full-state determinism)", () => {
		const first = simulateMatch(4242, 4, [1, 3]);
		const second = simulateMatch(4242, 4, [1, 3]);
		expect(second.turns).toBe(first.turns);
		expect(second.stats).toEqual(first.stats);
		// M8 hardening: deep-equal the ENTIRE final state, not just the counters
		// (GameState is pure JSON-safe data; vitest reports the first diff).
		expect(second.state).toEqual(first.state);
	});
});
