import { chooseAiAction, evaluateAiTrade } from "./ai";
import { dropOut, placeBid } from "./auction";
import { spaceAt } from "./board";
import { ESCAPE_THRUSTER_ID } from "./card-data";
import { drawAndApplyCard } from "./cards";
import {
	declareBankruptcy,
	declineTakeover,
	mortgageProperty,
	redeemMortgage,
	sellUpgrade,
} from "./debt";
import { buildUpgrade, buySpace, getLandingDecision, passBuy, takeoverSpace } from "./economy";
import {
	createGame,
	DEFAULT_PLAYERS,
	endTurn,
	type GameState,
	type PlayerCount,
	rollDiceAndMove,
} from "./game";
import { evaluateTrade, executeTrade } from "./trade";
import {
	type AiProfileId,
	DEFAULT_MODIFIERS,
	type DiceRoll,
	type GameConfig,
	type PlayerConfig,
	type PlayerController,
	type TradeOffer,
} from "./types";

/**
 * Canonical headless match driver (M8 extraction): the single simulation
 * loop that balance.test.ts and soak.test.ts both consume. Pure engine code
 * — it drives the PURE engine through engine/ai.ts `chooseAiAction` only,
 * never the view stores, and never re-implements a rule.
 *
 * Determinism contract: ONE seeded mulberry32 rng per match feeds deck
 * shuffles, dice, card draws AND every AI tie-break — `chooseAiAction` is
 * called with the seeded rng at every call site, so seeded matches replay
 * state-for-state (the M7 driver leaked tie-breaks to Math.random on
 * aggressive seats; M8 threads the rng through all of them).
 *
 * Turn shape (mirrors the view-layer lifecycle): pre-roll debt →
 * pre-roll redemption → roll (+ card draw on card spaces) → post-roll debt
 * → landing prompt (decision computed ONCE, upgrade chain re-queries with
 * the same fixed decision) → orbital auction → optional trade window →
 * End Turn. The headless driver owns card draws: `drawAndApplyCard` runs on
 * card-space landings between the roll and the landing prompt (the view
 * layer does the same inside GameStore.roll), so ai.ts never needs a draw
 * action.
 *
 * Profile × seat mapping: every seat resolves through chooseAiAction —
 * human seats run the conservative baseline (headless sims have no human
 * hand, so the conservative policy stands in), AI seats run their profile.
 */

/** Test-side infinite-loop guard — NOT an engine rule (the engine has no cap). */
export const TURN_BUDGET = 4000;

/** Small fast deterministic PRNG (mulberry32) — the sim suites' only randomness source. */
export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a += 0x6d2b79f5;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function rollDice(rng: () => number): DiceRoll {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

/** Aggregate counters the soak suites accumulate across a match. */
export interface MatchStats {
	/** Synthesized offers the window considered (legal or not). */
	tradesProposed: number;
	/** Legal synthesized offers executed via executeTrade. */
	tradesExecuted: number;
	/** Synthesized offers evaluateTrade rejected (skipped, never executed). */
	tradesRejected: number;
	/** Legal offers the AI recipient declined via evaluateAiTrade. */
	tradesDeclined: number;
	/** Landing passes that opened an Orbital Auction. */
	auctionsOpened: number;
}

export function emptyStats(): MatchStats {
	return {
		tradesProposed: 0,
		tradesExecuted: 0,
		tradesRejected: 0,
		tradesDeclined: 0,
		auctionsOpened: 0,
	};
}

export interface TurnOptions {
	/**
	 * Trade window invoked after the auction resolves and before End Turn
	 * (soak suites only): synthesize + execute trades. Balance sims omit it.
	 */
	readonly tradeWindow?: (state: GameState, rng: () => number, stats: MatchStats) => GameState;
	readonly stats?: MatchStats;
}

/** Liquidation through the canonical AI path (conservative = BOARD order). */
export function resolveDebt(state: GameState, rng: () => number): GameState {
	let next = state;
	let guard = 0;
	while (next.pendingDebt !== null && next.winnerId === null) {
		if (++guard > 200) throw new Error("liquidation did not converge");
		const action = chooseAiAction({ state: next, decision: null, hasRolled: true }, rng);
		if (action.kind === "sell") next = sellUpgrade(next, action.spaceIndex).state;
		else if (action.kind === "mortgage") next = mortgageProperty(next, action.spaceIndex).state;
		else if (action.kind === "bankrupt") next = declareBankruptcy(next).state;
		else throw new Error(`unexpected liquidation action: ${action.kind}`);
	}
	return next;
}

/**
 * Pre-roll mortgage redemption through the canonical AI path. The query
 * passes hasRolled=false: chooseAiAction only offers `redeem` before the
 * roll, exactly like the extracted bot's redeemWhenRich pass.
 */
export function redeemWhenRich(state: GameState, rng: () => number): GameState {
	let next = state;
	if (next.pendingDebt !== null || next.winnerId !== null) return next;
	let guard = 0;
	while (guard < 40) {
		guard += 1;
		const action = chooseAiAction({ state: next, decision: null, hasRolled: false }, rng);
		if (action.kind !== "redeem") break;
		next = redeemMortgage(next, action.spaceIndex).state;
	}
	return next;
}

/**
 * Resolve an open Orbital Auction through the canonical AI path. The
 * auction outranks every other decision in chooseAiAction, so the loop only
 * ever sees auction-bid / auction-drop. Human seats value the rotation with
 * the conservative proxy (decideAuction) — deterministic.
 */
export function resolveAuction(state: GameState, rng: () => number): GameState {
	let next = state;
	let guard = 0;
	while (next.auction !== null && next.winnerId === null) {
		if (++guard > 200) throw new Error("orbital auction did not converge");
		const action = chooseAiAction({ state: next, decision: null, hasRolled: true }, rng);
		if (action.kind === "auction-bid") next = placeBid(next, action.amount).state;
		else if (action.kind === "auction-drop") next = dropOut(next).state;
		else throw new Error(`unexpected auction action: ${action.kind}`);
	}
	return next;
}

/**
 * The landing prompt through the canonical AI path. The decision is computed
 * once (store lifecycle): buy/pass/takeover resolve it outright; the upgrade
 * chain re-queries with the same fixed decision until the pilot stops
 * building. A pass-buy on an unclaimed world opens an Orbital Auction (M7),
 * which the caller resolves before the turn ends.
 */
export function actOnLanding(state: GameState, rng: () => number): GameState {
	const decision = getLandingDecision(state);
	if (!decision) return state;
	let next = state;
	if (decision.kind === "upgrade") {
		for (let guard = 0; guard < 40; guard += 1) {
			const action = chooseAiAction({ state: next, decision, hasRolled: true }, rng);
			if (action.kind !== "build") break;
			next = buildUpgrade(next, action.structure).state;
		}
		return next;
	}
	const action = chooseAiAction({ state: next, decision, hasRolled: true }, rng);
	if (action.kind === "buy") return buySpace(next, decision.spaceIndex).state;
	if (action.kind === "pass-buy") return passBuy(next).state;
	if (action.kind === "takeover-accept") return takeoverSpace(next, decision.spaceIndex).state;
	if (action.kind === "takeover-decline") return declineTakeover(next).state;
	return next;
}

/** One full turn: the canonical shape documented at the top of this module. */
export function playTurn(state: GameState, rng: () => number, opts: TurnOptions = {}): GameState {
	const stats = opts.stats;
	let next = resolveDebt(state, rng);
	if (next.winnerId !== null) return next;
	next = redeemWhenRich(next, rng);
	next = rollDiceAndMove(next, rollDice(rng)).state;
	const active = next.players[next.currentPlayerIndex];
	const space = spaceAt(active.pos);
	if (space.kind === "card") {
		next = drawAndApplyCard(next, space.deck, rng).state;
	}
	next = resolveDebt(next, rng);
	if (next.winnerId !== null) return next;
	const beforeLanding = next;
	next = actOnLanding(next, rng);
	if (stats && beforeLanding.auction === null && next.auction !== null) {
		stats.auctionsOpened += 1;
	}
	next = resolveAuction(next, rng);
	if (opts.tradeWindow && next.winnerId === null) {
		next = opts.tradeWindow(next, rng, stats ?? emptyStats());
	}
	return endTurn(next).state;
}

/**
 * Play one seeded match to completion. Throws when the turn budget is
 * exceeded (deadlock guard) — callers assert winnerId themselves.
 */
export function playMatchSeed(
	seed: number,
	source: PlayerCount | GameConfig,
	opts: TurnOptions = {},
): GameState {
	const rng = mulberry32(seed);
	// TS overload resolution can't distribute a union across createGame's
	// overloads — branch on the seat-source shape explicitly.
	let state = typeof source === "number" ? createGame(source, rng) : createGame(source, rng);
	for (let turn = 0; state.winnerId === null; turn += 1) {
		if (turn >= TURN_BUDGET) throw new Error(`match seed=${seed} exceeded the turn budget`);
		state = playTurn(state, rng, opts);
	}
	return state;
}

/** Match seat policies: human seats run the conservative proxy headless. */
export interface SeatPolicy {
	readonly controller: PlayerController;
	readonly aiProfile: AiProfileId;
}

export function playMatchWithSeats(
	seed: number,
	seats: readonly SeatPolicy[],
	modifiers?: GameConfig["modifiers"],
	opts: TurnOptions = {},
): GameState {
	const players: readonly PlayerConfig[] = seats.map((seat, i) => ({
		...DEFAULT_PLAYERS[i],
		controller: seat.controller,
		aiProfile: seat.aiProfile,
	}));
	return playMatchSeed(seed, { players, modifiers: modifiers ?? DEFAULT_MODIFIERS }, opts);
}

/** Non-bankrupt player count (the victory condition: last one standing). */
export function solventCount(state: GameState): number {
	return state.players.filter((p) => !p.bankrupt).length;
}

/**
 * One synthesized Direct Asset Trading window (soak suites): AI seats never
 * OPEN trades (the view-layer invariant), so the window only fires on matches
 * with a human seat; the human side proposes, an AI recipient weighs the
 * offer through evaluateAiTrade, and only offers evaluateTrade accepts
 * (null) ever reach executeTrade — a rejected offer is skipped, never forced.
 */
export function synthesizeTradeWindow(
	state: GameState,
	rng: () => number,
	stats: MatchStats,
): GameState {
	if (state.winnerId !== null || state.auction !== null || state.pendingDebt !== null) {
		return state;
	}
	const solvent = state.players.filter((p) => !p.bankrupt);
	if (solvent.length < 2) return state;
	if (!solvent.some((p) => p.controller === "human")) return state;

	const pick = (n: number): number => Math.min(n - 1, Math.floor(rng() * n));
	const fromIndex = pick(solvent.length);
	const from = solvent[fromIndex];
	const to = solvent[(fromIndex + 1) % solvent.length];

	// Un-upgraded estates the proposer could offer (mortgaged allowed — the
	// obligation travels with the estate, as in the bank's rules).
	const tradable: number[] = [];
	for (const [key, own] of Object.entries(state.ownership)) {
		if (own.ownerId !== from.id) continue;
		if (own.outposts > 0 || own.starbase) continue;
		const space = spaceAt(Number(key));
		if (space.kind === "property" || space.kind === "galaxy") tradable.push(Number(key));
	}

	let offer: TradeOffer;
	const roll = rng();
	if (tradable.length > 0 && roll < 0.5) {
		// Estate-for-credits: the proposer sells one world at half price.
		const index = tradable[pick(tradable.length)];
		const space = spaceAt(index);
		const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
		offer = {
			fromId: from.id,
			toId: to.id,
			creditsFrom: 0,
			creditsTo: Math.max(10, Math.floor(price / 2)),
			spacesFrom: [index],
			spacesTo: [],
			thrustersFrom: 0,
			thrustersTo: 0,
		};
	} else if (roll < 0.8) {
		// Credits gift: always legal while the proposer can pay.
		offer = {
			fromId: from.id,
			toId: to.id,
			creditsFrom: 50,
			creditsTo: 0,
			spacesFrom: [],
			spacesTo: [],
			thrustersFrom: 0,
			thrustersTo: 0,
		};
	} else {
		// Thruster-for-credits swap when the proposer holds Escape Thrusters.
		const held = from.heldCards.filter((c) => c === ESCAPE_THRUSTER_ID).length;
		offer =
			held > 0
				? {
						fromId: from.id,
						toId: to.id,
						creditsFrom: 0,
						creditsTo: 0,
						spacesFrom: [],
						spacesTo: [],
						thrustersFrom: 1,
						thrustersTo: 0,
					}
				: {
						fromId: from.id,
						toId: to.id,
						creditsFrom: 25,
						creditsTo: 0,
						spacesFrom: [],
						spacesTo: [],
						thrustersFrom: 0,
						thrustersTo: 0,
					};
	}

	stats.tradesProposed += 1;
	if (evaluateTrade(state, offer) !== null) {
		stats.tradesRejected += 1;
		return state;
	}
	if (!evaluateAiTrade(state, offer, to.aiProfile)) {
		stats.tradesDeclined += 1;
		return state;
	}
	stats.tradesExecuted += 1;
	return executeTrade(state, offer).state;
}
