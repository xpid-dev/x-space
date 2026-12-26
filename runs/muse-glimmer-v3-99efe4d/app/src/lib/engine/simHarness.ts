/** Deterministic simulation harness (not a test file): full matches
 *  through the pure engine with injected RNGs, per-step invariants,
 *  a trade policy, and forced auctions. Split from `simulation.test.ts`. */

import { type AiContext, chooseAiAction, chooseAuctionBid } from "./ai";
import {
	type AuctionState,
	auctionIncrement,
	auctionIsTerminal,
	closeAuction,
	dropOut,
	openingBid,
	placeAuctionBid,
	startAuction,
} from "./auction";
import { drawCard } from "./cards";
import {
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	mortgageProperty,
	payRent,
	sellUpgrade,
	takeoverProperty,
	turnLimitWinner,
	winnerId,
} from "./economy";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import { nextNonBankruptIndex } from "./players";
import {
	type AiProfileId,
	type GameModifiers,
	normalizeModifiers,
	type PlayerConfig,
} from "./setup";
import { evaluateAiTrade, executeTrade, type TradeOffer, validateTrade } from "./trading";
import type { GameState, LandingInfo, RollResult } from "./types";

/** Deterministic PRNG (mulberry32) — same seed, same match, every run. */
export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Harness-only fail-fast ceiling (rolls). Not a game rule, never a
 *  legitimate outcome: hitting it fails the test loudly. */
export const MAX_ROLLS = 5000;

export interface SimOutcome {
	rolls: number;
	rounds: number;
	winner: number | null;
	turnLimitDecided: boolean;
	modifiers: GameModifiers;
	initialProperties: number;
	auctions: number;
	tradesExecuted: number;
	tradeAttempts: number;
	invalidRejected: number;
}

export const IDENTITIES: [string, string, PlayerConfig["icon"]][] = [
	["Nova", "#22d3ee", "rocket"],
	["Vega", "#f472b6", "satellite"],
	["Orion", "#fbbf24", "orbiter"],
	["Lyra", "#a3e635", "comet"],
];

export function seat(
	index: number,
	controller: "human" | "ai",
	profile: AiProfileId | null = null,
): PlayerConfig {
	const [name, color, icon] = IDENTITIES[index % IDENTITIES.length];
	return { name, color, icon, controller, aiProfile: profile };
}

/** Invariants that must hold after every engine transition. */
export function assertStateInvariants(state: GameState): void {
	const inRange = (v: number, min: number, max: number): boolean =>
		Number.isInteger(v) && v >= min && v <= max;
	if (
		!inRange(state.currentPlayerIndex, 0, state.players.length - 1) ||
		!inRange(state.round, 1, Number.POSITIVE_INFINITY)
	)
		throw new Error("currentPlayerIndex or round out of range");
	for (const player of state.players) {
		if (!Number.isFinite(player.credits) || player.credits < 0)
			throw new Error(`${player.name} credits ${player.credits}`);
		if (!Number.isInteger(player.position) || player.position < 0 || player.position > 27)
			throw new Error(`${player.name} position ${player.position}`);
		if (new Set(player.heldCards).size !== player.heldCards.length)
			throw new Error(`${player.name} holds duplicate cards`);
	}
	for (const [index, prop] of Object.entries(state.properties)) {
		const spaceIndex = Number(index);
		if (
			!inRange(spaceIndex, 0, 27) ||
			!inRange(prop.ownerId, 0, state.players.length - 1) ||
			!inRange(prop.tier, 0, 4)
		)
			throw new Error(`bad property ${index}`);
	}
	const survivors = state.players.filter((p) => !p.bankrupt);
	if (survivors.length === 1 && winnerId(state) !== survivors[0]?.id)
		throw new Error("winnerId disagrees with sole survivor");
	if (survivors.length !== 1 && winnerId(state) !== null)
		throw new Error("winnerId set without sole survivor");
}

/** AI liquidation retry loop: re-ask after every step; declare
 *  bankruptcy only when the engine has no move. */
function aiLiquidate(
	state: GameState,
	playerId: number,
	landing: Extract<LandingInfo, { kind: "rent" }>,
	aiRng: () => number,
): { state: GameState; bankrupt: boolean } {
	for (let attempt = 0; attempt < 64; attempt++) {
		const retry = payRent(state, playerId, landing.spaceIndex);
		if (retry.ok) return { state: retry.state, bankrupt: false };
		const decision = chooseAiAction(
			state,
			{
				kind: "debt",
				spaceIndex: landing.spaceIndex,
				ownerId: landing.ownerId,
				amount: landing.amount,
			},
			aiRng,
		);
		if (decision.kind === "pay-debt") {
			const paid = payRent(state, playerId, landing.spaceIndex);
			if (paid.ok) return { state: paid.state, bankrupt: false };
			break;
		}
		if (decision.kind === "liquidate") {
			const step =
				decision.action === "sell"
					? sellUpgrade(state, playerId, decision.spaceIndex)
					: mortgageProperty(state, playerId, decision.spaceIndex);
			if (!step.ok) break;
			state = step.state;
			continue;
		}
		if (decision.kind === "bankrupt") {
			const bank = declareBankruptcy(state, playerId, landing.ownerId);
			if (bank.ok) return { state: bank.state, bankrupt: true };
		}
		break;
	}
	const bank = declareBankruptcy(state, playerId, landing.ownerId);
	return { state: bank.ok ? bank.state : state, bankrupt: bank.ok };
}

/** Human greedy policy: buy/upgrade/takeover whenever offered, passing
 *  on thin reserves (forcing an auction) sometimes; liquidate
 *  highest-tier first, then mortgage. */
function humanSettle(
	state: GameState,
	result: RollResult,
	deckRng: () => number,
	passRng: () => number,
	counters: { auctions: number },
): { state: GameState; bankrupt: boolean } {
	const playerId = result.playerId;
	const landing = result.landing;
	if (landing.kind === "buy") {
		const player = state.players[playerId];
		if (player && player.credits < landing.price + 200 && passRng() < 0.35) {
			counters.auctions += 1;
			return { state: runAuction(state, landing, passRng), bankrupt: false };
		}
		const r = buyProperty(state, playerId, landing.spaceIndex);
		if (!r.ok) {
			counters.auctions += 1;
			return { state: runAuction(state, landing, () => 0.5), bankrupt: false };
		}
		return { state: r.state, bankrupt: false };
	}
	if (landing.kind === "upgrade")
		return { state: buildUpgrade(state, playerId, landing.spaceIndex).state, bankrupt: false };
	if (landing.kind === "takeover")
		return { state: takeoverProperty(state, playerId, landing.spaceIndex).state, bankrupt: false };
	if (landing.kind === "card")
		return { state: drawCard(state, playerId, landing.deck, deckRng).state, bankrupt: false };
	if (landing.kind !== "rent") return { state, bankrupt: false };
	const paid = payRent(state, playerId, landing.spaceIndex);
	if (paid.ok) return { state: paid.state, bankrupt: false };
	for (let attempt = 0; attempt < 64; attempt++) {
		const retry = payRent(state, playerId, landing.spaceIndex);
		if (retry.ok) return { state: retry.state, bankrupt: false };
		const mine = Object.entries(state.properties)
			.filter(([, p]) => p.ownerId === playerId)
			.map(([index, p]) => ({ index: Number(index), ...p }));
		const sale = mine.filter((p) => p.tier > 0 && !p.mortgaged).sort((a, b) => b.tier - a.tier)[0];
		const mortgage = mine.find((p) => p.tier === 0 && !p.mortgaged);
		const step = sale
			? sellUpgrade(state, playerId, sale.index)
			: mortgage
				? mortgageProperty(state, playerId, mortgage.index)
				: null;
		if (!step?.ok) break;
		state = step.state;
	}
	const bank = declareBankruptcy(state, playerId, landing.ownerId);
	return { state: bank.ok ? bank.state : state, bankrupt: bank.ok };
}

function aiSettle(
	state: GameState,
	result: RollResult,
	aiRng: () => number,
	deckRng: () => number,
	counters: { auctions: number },
): { state: GameState; bankrupt: boolean } {
	const playerId = result.playerId;
	const landing = result.landing;
	if (landing.kind === "rent") {
		const paid = payRent(state, playerId, landing.spaceIndex);
		if (paid.ok) return { state: paid.state, bankrupt: false };
		return aiLiquidate(state, playerId, landing, aiRng);
	}
	if (landing.kind === "card") {
		return { state: drawCard(state, playerId, landing.deck, deckRng).state, bankrupt: false };
	}
	const context: AiContext = { kind: "landing", landing };
	const decision = chooseAiAction(state, context, aiRng);
	switch (decision.kind) {
		case "buy":
		case "build":
		case "takeover": {
			if (!("spaceIndex" in landing)) return { state, bankrupt: false };
			const r =
				decision.kind === "buy"
					? buyProperty(state, playerId, landing.spaceIndex)
					: decision.kind === "build"
						? buildUpgrade(state, playerId, landing.spaceIndex)
						: takeoverProperty(state, playerId, landing.spaceIndex);
			return { state: r.ok ? r.state : state, bankrupt: false };
		}
		default:
			if (decision.kind === "pass" && landing.kind === "buy") {
				counters.auctions += 1;
				return { state: runAuction(state, landing, aiRng), bankrupt: false };
			}
			return { state, bankrupt: false };
	}
}

export function runAuction(
	state: GameState,
	landing: Extract<LandingInfo, { kind: "buy" }>,
	_aiRng: () => number, // call-site symmetry; bidding is deterministic, no RNG needed
): GameState {
	const auction0 = startAuction(state, landing.spaceIndex, state.currentPlayerIndex);
	if (!auction0) return state;
	let auction: AuctionState = auction0;
	for (let step = 0; step < 200; step++) {
		if (auctionIsTerminal(auction)) break;
		const bidder = state.players[auction.participants[auction.currentBidderIndex] as number];
		if (!bidder) break;
		let result: { auction: AuctionState; ok: boolean };
		if (bidder.controller === "ai") {
			const decision = chooseAuctionBid(state, auction, bidder);
			result =
				decision.kind === "bid"
					? placeAuctionBid(state, auction, bidder.id, decision.amount)
					: dropOut(state, auction, bidder.id);
		} else {
			const cap = Math.min(bidder.credits - 150, Math.floor(auction.listPrice * 0.5));
			const next =
				auction.currentBid === 0
					? openingBid(auction.listPrice)
					: auction.currentBid + auctionIncrement(auction.currentBid);
			result =
				next <= cap
					? placeAuctionBid(state, auction, bidder.id, next)
					: dropOut(state, auction, bidder.id);
		}
		if (!result.ok) break;
		auction = result.auction;
	}
	if (!auctionIsTerminal(auction)) {
		for (let step = 0; step < 10; step++) {
			if (auctionIsTerminal(auction)) break;
			const bidderId = auction.participants[auction.currentBidderIndex];
			if (bidderId === undefined) break;
			const result = dropOut(state, auction, bidderId);
			if (!result.ok) break;
			auction = result.auction;
		}
	}
	return closeAuction(state, auction).state;
}

interface TradeCounters {
	tradesExecuted: number;
	tradeAttempts: number;
	invalidRejected: number;
}

/** Deterministic trade driver: occasionally offers ¢50 for a partner's
 *  tier-0 unmortgaged space (or the reverse), gated through
 *  `evaluateAiTrade`/`validateTrade`, and probes an invalid offer expecting rejection. */
function maybeTrade(state: GameState, rng: () => number, counters: TradeCounters): GameState {
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer || proposer.bankrupt) return state;
	const recipientId = nextNonBankruptIndex(state, state.currentPlayerIndex);
	if (recipientId === null || recipientId === proposer.id) return state;
	const recipient = state.players[recipientId];
	if (!recipient || recipient.bankrupt) return state;

	// Invalid-offer probe: an upgraded or mortgaged space can never trade.
	const badEntry = Object.entries(state.properties).find(
		([, p]) => p.ownerId === recipientId && (p.tier > 0 || p.mortgaged),
	);
	if (badEntry) {
		const probe: TradeOffer = {
			proposerId: proposer.id,
			recipientId,
			proposerGives: { credits: 10, spaces: [], thrusters: 0 },
			recipientGives: { credits: 0, spaces: [Number(badEntry[0])], thrusters: 0 },
		};
		counters.tradeAttempts += 1;
		if (!validateTrade(state, probe).ok) counters.invalidRejected += 1;
	}

	if (rng() > 0.18) return state;
	const tradable = (ownerId: number): number | undefined =>
		Object.entries(state.properties)
			.filter(([, p]) => p.ownerId === ownerId && p.tier === 0 && !p.mortgaged)
			.map(([index]) => Number(index))
			.sort((a, b) => a - b)[0];
	const recipientSpace = tradable(recipientId);
	const proposerSpace = tradable(proposer.id);
	const offer: TradeOffer | null =
		recipientSpace !== undefined && recipient.credits >= 50
			? {
					proposerId: proposer.id,
					recipientId,
					proposerGives: { credits: 50, spaces: [], thrusters: 0 },
					recipientGives: { credits: 0, spaces: [recipientSpace], thrusters: 0 },
				}
			: proposerSpace !== undefined && proposer.credits >= 50
				? {
						proposerId: proposer.id,
						recipientId,
						proposerGives: { credits: 0, spaces: [proposerSpace], thrusters: 0 },
						recipientGives: { credits: 50, spaces: [], thrusters: 0 },
					}
				: null;
	if (!offer) return state;
	counters.tradeAttempts += 1;
	if (!validateTrade(state, offer).ok) {
		counters.invalidRejected += 1;
		return state;
	}
	if (proposer.controller === "ai" && !evaluateAiTrade(state, offer)) return state;
	const result = executeTrade(state, offer);
	if (result.ok) {
		counters.tradesExecuted += 1;
		return result.state;
	}
	counters.invalidRejected += 1;
	return state;
}

export function playMatch(
	seed: number,
	playerCount: 2 | 3 | 4,
	players?: PlayerConfig[],
	// Boolean form (legacy call sites) enables Hostile Takeover only;
	// an object enables any Fast-Pace modifier combination.
	modifiers: boolean | Partial<GameModifiers> = false,
): SimOutcome {
	const normalizedModifiers = normalizeModifiers(
		typeof modifiers === "boolean" ? { hostileTakeover: modifiers } : modifiers,
	);
	const diceRng = mulberry32(seed);
	const aiRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
	const deckRng = mulberry32((seed + 1009) >>> 0);
	const tradeRng = mulberry32((seed ^ 0x51ed270b) >>> 0);
	const roller = (): [number, number] => [
		1 + Math.floor(diceRng() * 6),
		1 + Math.floor(diceRng() * 6),
	];
	let state: GameState = createGame(playerCount, undefined, {
		modifiers: normalizedModifiers,
		rng: deckRng,
		players,
	});
	const initialProperties = Object.keys(state.properties).length;
	const counters = { auctions: 0, tradesExecuted: 0, tradeAttempts: 0, invalidRejected: 0 };
	assertStateInvariants(state);
	let rolls = 0;
	while (rolls < MAX_ROLLS) {
		// Turn Limit decides at round 21 via endTurn, which then no-ops — break on either decision.
		if (winnerId(state) !== null || turnLimitWinner(state) !== null) break;
		const active = state.players[state.currentPlayerIndex];
		if (!active || active.bankrupt) {
			state = endTurn(state);
			continue;
		}
		if (active.inBlackHole) {
			const payFuel =
				active.controller === "ai"
					? chooseAiAction(state, { kind: "trapped" }, aiRng).kind === "pay-fuel"
					: active.blackHoleTurns >= 1 && active.credits >= 50;
			if (payFuel) {
				const paid = payBlackHoleEscape(state);
				if (paid.paid) state = paid.state;
			}
		}
		const { state: moved, result } = rollDiceAndMove(state, roller);
		state = moved;
		rolls += 1;
		assertStateInvariants(state);
		const settled =
			active.controller === "ai"
				? aiSettle(state, result, aiRng, deckRng, counters)
				: humanSettle(state, result, deckRng, tradeRng, counters);
		state = settled.state;
		assertStateInvariants(state);
		if (settled.bankrupt) continue; // declareBankruptcy already advanced the turn
		if (winnerId(state) !== null || turnLimitWinner(state) !== null) break;
		state = maybeTrade(state, tradeRng, counters);
		assertStateInvariants(state);
		state = endTurn(state);
		if (winnerId(state) !== null || turnLimitWinner(state) !== null) break;
	}
	return {
		rolls,
		rounds: state.round,
		winner: winnerId(state),
		turnLimitDecided: turnLimitWinner(state) !== null,
		modifiers: normalizedModifiers,
		initialProperties,
		...counters,
	};
}
