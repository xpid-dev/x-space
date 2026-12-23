/**
 * Headless balance simulation (M4) — deterministic, seeded full-match runs.
 *
 * Pure TypeScript: no Svelte, no DOM, no globals. The driver replays the
 * EXACT transition sequence the view store uses — rollDiceAndMove →
 * settleTurn (the shared settlement sequence in game.ts) → decision
 * resolution → liquidation or bankruptcy → endTurn — so simulation outcomes
 * can never diverge from what players experience. A headless policy makes
 * every human choice (buy/build/seize/liquidate) deterministically from the
 * seeded RNG, which also drives the dice and every card reshuffle.
 *
 * The turn budget here is a TEST-LEVEL stall detector, not engine behavior:
 * the spec targets 10–20 minute human matches, and a standard match that
 * cannot finish by elimination well inside SIM_TURN_BUDGET turns has a
 * broken economy curve, not a slow one.
 */

import {
	applyAiAction,
	chooseAiAction,
	chooseAuctionAction,
	chooseLiquidationAction,
	chooseTradeResponse,
} from "./ai";
import { auctionBid, auctionDrop, passToAuction } from "./auction";
import { BOARD_SIZE } from "./board";
import { hasEscapeThrusters } from "./cards";
import {
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	type LandingDecision,
	mortgageProceeds,
	mortgageProperty,
	outpostCost,
	payRent,
	sellUpgrade,
	sellValue,
	skipUpgrade,
	starbaseCost,
	upgradeLevel,
} from "./economy";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	DEFAULT_MODIFIERS,
	endTurn,
	payFuelAndRelease,
	rollDiceAndMove,
	settleTurn,
} from "./game";
import {
	evaluateTradeFor,
	executeTrade,
	logTradeDecline,
	tradeRejectionText,
	validateTradeOffer,
} from "./trade";
import type {
	AiController,
	AiProfile,
	GameState,
	PlayerCount,
	SetupPlayer,
	TradeOffer,
} from "./types";

/**
 * Stall detector for the standard-match suite (all Speed Modifiers OFF).
 * A healthy elimination match finishes far below this; the ceiling exists so
 * a stalled economy fails fast with a diagnosable seed instead of hanging.
 */
export const SIM_TURN_BUDGET = 150;

/** Pilot identities for simulated matches (colors/icons are view-only). */
const SIM_PILOTS: readonly string[] = ["Nova", "Orion", "Lyra", "Vega"];

/** Deterministic PRNG (mulberry32): seeded, stable across runs and platforms. */
export function createRng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** One completed (or stalled) simulated match, as reported by the suite. */
export interface MatchResult {
	readonly seed: number;
	readonly players: number;
	/** Winner player id, or null when the match stalled inside the budget. */
	readonly winner: number | null;
	/** Completed turns (GameState.turnCount). */
	readonly turns: number;
	/** Completed rounds (GameState.round). */
	readonly rounds: number;
	/** Pilots eliminated during the match. */
	readonly eliminations: number;
	/** True when a winner exists (clean elimination finish). */
	readonly completed: boolean;
	/** The final settled state (diagnostics + determinism checks). */
	readonly state: GameState;
}

function simPlayers(count: PlayerCount): readonly SetupPlayer[] {
	return SIM_PILOTS.slice(0, count).map((name) => ({ name, color: "", icon: "" }));
}

function activePlayer(state: GameState) {
	return state.players[state.currentPlayerIndex];
}

/** Owned ring indices of a player, ascending (deterministic tie-breaks). */
function ownedIndices(state: GameState, playerId: number): number[] {
	return Object.keys(state.owners)
		.map(Number)
		.filter((index) => state.owners[index] === playerId)
		.sort((a, b) => a - b);
}

/** The candidate with the smallest metric; ties break toward the lower index. */
function cheapest(indices: readonly number[], metric: (index: number) => number): number {
	let best = indices[0];
	for (const index of indices) {
		if (metric(index) < metric(best)) best = index;
	}
	return best;
}

/**
 * Deterministic liquidation policy: sell the cheapest upgrade tier first
 * (preserving value), then mortgage the cheapest holding, then — with nothing
 * left to raise — declare bankruptcy. Proceeds pay the debt down automatically
 * (applyProceeds), so the loop simply repeats until the demand clears.
 */
function liquidate(state: GameState): GameState {
	let next = state;
	let guard = 0;
	while (next.liquidation !== null && guard < 4 * BOARD_SIZE) {
		guard += 1;
		const playerId = activePlayer(next).id;
		const holdings = ownedIndices(next, playerId);
		const withUpgrades = holdings.filter((index) => upgradeLevel(next, index) > 0);
		if (withUpgrades.length > 0) {
			const target = cheapest(withUpgrades, (index) => sellValue(index, upgradeLevel(next, index)));
			next = sellUpgrade(next, target);
			continue;
		}
		const mortgageable = holdings.filter(
			(index) => upgradeLevel(next, index) === 0 && next.mortgaged[index] !== true,
		);
		if (mortgageable.length > 0) {
			next = mortgageProperty(next, cheapest(mortgageable, mortgageProceeds));
			continue;
		}
		next = declareBankruptcy(next);
	}
	return next;
}

/** Deterministic build policy: outposts while affordable, starbase when unlocked. */
function buildPolicy(
	state: GameState,
	decision: Extract<LandingDecision, { kind: "upgrade" }>,
): GameState {
	const credits = activePlayer(state).credits;
	if (decision.level < 3 && credits >= outpostCost(decision.index)) {
		return buildUpgrade(state, decision.index, "outpost");
	}
	if (decision.canStarbase && credits >= starbaseCost(decision.index)) {
		return buildUpgrade(state, decision.index, "starbase");
	}
	return skipUpgrade(state, decision.index);
}

/** Applies the view store's decision handling to a settled landing, purely. */
function applyDecision(state: GameState, decision: LandingDecision | null): GameState {
	if (decision === null) return state;
	if (decision.kind === "buy") {
		// M7: a pass (or an unaffordable landing) routes to the Orbital Auction —
		// the caller resolves the gavel through runAuctionHeadless.
		return activePlayer(state).credits >= decision.price
			? buyProperty(state, decision.index)
			: passToAuction(state, decision.index);
	}
	if (decision.kind === "upgrade") return buildPolicy(state, decision);
	// Hostile Takeover is OFF in standard matches; declining (paying rent) is
	// the policy for anything that ever surfaces here.
	if (decision.kind === "takeover") return payRent(state);
	return state;
}

// ---------- M7: headless auctions & the trade session ----------

/**
 * Per-match trade session state the pure engine deliberately keeps OUT of
 * GameState: the one pending offer (the view keeps it in the save envelope;
 * the sim keeps it here) and the per-proposer memo of recipients already
 * approached (bounds AI propose/decline cycles to one beat per pair).
 */
interface SimTradeSession {
	pendingOffer: TradeOffer | null;
	proposedTo: Map<number, number[]>;
}

function createTradeSession(): SimTradeSession {
	return { pendingOffer: null, proposedTo: new Map() };
}

/**
 * Resolves an open auction with the deterministic bot policy for EVERY actor
 * (AI seats and simulated-human seats alike). Terminates structurally: drops
 * shrink the roster and bids climb bounded by cash — the guard is a test-level
 * stall detector, not engine behavior; exhausting it leaves the auction open
 * and the next endTurn throws loudly.
 */
function runAuctionHeadless(state: GameState): GameState {
	let next = state;
	let guard = 0;
	while (next.auction !== null && guard < 500) {
		guard += 1;
		const auction = next.auction;
		const actor = next.players.find((player) => player.id === auction.turnPlayerId);
		if (actor === undefined) break; // unreachable: the roster is seat-validated
		const decision = chooseAuctionAction(next, actor);
		next =
			decision.kind === "auctionBid"
				? auctionBid(next, auction.turnPlayerId, decision.amount)
				: auctionDrop(next, auction.turnPlayerId);
	}
	return next;
}

/** Applies an accept/decline verdict to the pending offer and clears it. */
function applyTradeVerdict(state: GameState, session: SimTradeSession, accept: boolean): GameState {
	const offer = session.pendingOffer;
	if (offer === null) return state;
	session.pendingOffer = null;
	if (!accept) return logTradeDecline(state, offer, "the valuation came up short");
	// Accept re-validates against the live state — a stale offer never executes.
	const rejection = validateTradeOffer(state, offer);
	if (rejection !== null) return logTradeDecline(state, offer, tradeRejectionText(rejection));
	return executeTrade(state, offer);
}

/**
 * Voids a pending offer that can no longer live: the match ended or either
 * party was eliminated. Mirrors the view store's lifecycle rule — a VALID
 * offer stays pending for its recipient (it is never dead weight, and neither
 * side is ever stuck waiting on a ghost).
 */
function voidPendingOffer(state: GameState, session: SimTradeSession): GameState {
	const offer = session.pendingOffer;
	if (offer === null) return state;
	const from = state.players[offer.fromId];
	const to = state.players[offer.toId];
	// A live offer (match ongoing, both parties aboard) waits for its recipient.
	if (state.winner === null && !from.isEliminated && !to.isEliminated) return state;
	session.pendingOffer = null;
	const reason = state.winner !== null ? "the match ended" : "a pilot was eliminated";
	return logTradeDecline(state, offer, reason);
}

/**
 * Plays one full turn with the deterministic policy and returns the state at
 * the start of the next player's turn (or the finished-match state).
 */
function playTurn(state: GameState, rng: () => number, session: SimTradeSession): GameState {
	// M7: void stale offers first, then answer one addressed to this seat
	// (the simulated-human policy: fair trades only — score ≥ 0).
	state = voidPendingOffer(state, session);
	if (session.pendingOffer !== null && session.pendingOffer.toId === activePlayer(state).id) {
		const offer = session.pendingOffer;
		state = applyTradeVerdict(
			state,
			session,
			evaluateTradeFor(state, activePlayer(state).id, offer) >= 0,
		);
	}
	// A trapped pilot pays fuel (or burns thrusters) rather than waiting for
	// the 3rd-turn auto-pay — the rational human play, and deterministic.
	const pilot = activePlayer(state);
	if (
		pilot.inBlackHole &&
		state.liquidation === null &&
		(hasEscapeThrusters(pilot) || pilot.credits >= BLACK_HOLE_FUEL_COST)
	) {
		state = payFuelAndRelease(state);
	}
	// Dice + card draw (the rng drives both), then the shared settlement.
	state = rollDiceAndMove(state, undefined, rng);
	const settled = settleTurn(state);
	state = settled.state;
	if (state.liquidation !== null) {
		state = liquidate(state);
	} else {
		state = applyDecision(state, settled.decision);
	}
	// M7: a pass opened the gavel — resolve it before the turn can end.
	if (state.auction !== null) state = runAuctionHeadless(state);
	// endTurn throws once a winner exists — check first, exactly like the view.
	if (state.winner !== null) return state;
	return endTurn(state);
}

/**
 * Runs one seeded standard match (all optional Speed Modifiers OFF) to a
 * clean elimination finish, a stall past SIM_TURN_BUDGET turns, or — as a
 * last-resort hang-killer — a hard iteration cap. Never throws on game rules.
 */
export function runMatch(seed: number, playerCount: PlayerCount): MatchResult {
	const rng = createRng(seed);
	let state = createGame({ players: simPlayers(playerCount), modifiers: DEFAULT_MODIFIERS }, rng);
	const session = createTradeSession();
	let iterations = 0;
	const iterationCap = (SIM_TURN_BUDGET + 4) * playerCount;
	while (state.winner === null && state.turnCount < SIM_TURN_BUDGET) {
		iterations += 1;
		if (iterations > iterationCap) break;
		state = playTurn(state, rng, session);
	}
	return {
		seed,
		players: playerCount,
		winner: state.winner,
		turns: state.turnCount,
		rounds: state.round,
		eliminations: state.players.filter((player) => player.isEliminated).length,
		completed: state.winner !== null,
		state,
	};
}

// ---------- M6: AI-driven matches ----------

/** One seat of a simulated AI/mixed match (colors/icons stay view-only). */
export interface AiSeatConfig {
	readonly name: string;
	readonly controller: AiController;
	readonly aiProfile: AiProfile;
}

/**
 * Deterministic AI liquidation loop: re-ask the pure engine after every
 * sale/mortgage until the demand clears or the fleet is gone (bankruptcy).
 */
function liquidateWithAi(state: GameState, rng: () => number): GameState {
	let next = state;
	let guard = 0;
	while (next.liquidation !== null && guard < 4 * BOARD_SIZE) {
		guard += 1;
		const action = chooseLiquidationAction(next);
		if (action === null) break;
		next = applyAiAction(next, action, rng);
	}
	return next;
}

/**
 * Plays one full AI seat turn through the PURE engine: the escape decision
 * (fuel vs. doubles while trapped), the optional pair-buyout proposal, the
 * roll, the shared settlement, the AI's buy/build/seize decision, AI
 * liquidation, and the auction gavel — the exact decision sequence the
 * view-layer controller dispatches, minus presentation.
 */
function playAiTurn(state: GameState, rng: () => number, session: SimTradeSession): GameState {
	let next = state;
	const pilot = activePlayer(next);
	// M7: void stale offers first, then answer one addressed to this AI —
	// the verdict comes from the pure engine (chooseTradeResponse).
	next = voidPendingOffer(next, session);
	if (session.pendingOffer !== null && session.pendingOffer.toId === pilot.id) {
		const verdict = chooseTradeResponse(next, pilot, session.pendingOffer);
		next = applyTradeVerdict(next, session, verdict.accept);
	}
	const actor = activePlayer(next);
	// Opening beat: escape fuel / pair-buyout proposal / nothing (the roll
	// below is unconditional, exactly like the view's roll beat).
	if (next.liquidation === null) {
		const beat = chooseAiAction(next, {
			phase: "awaitingRoll",
			pendingDecision: null,
			pendingCard: null,
			pendingTrade: session.pendingOffer,
			proposedTo: session.proposedTo.get(actor.id) ?? [],
		});
		if (beat !== null && beat.kind === "payFuel") {
			next = applyAiAction(next, beat, rng);
		} else if (beat !== null && beat.kind === "proposeTrade") {
			next = applyAiAction(next, beat, rng);
			session.pendingOffer = beat.offer;
			const memo = session.proposedTo.get(actor.id) ?? [];
			session.proposedTo.set(actor.id, [...memo, beat.offer.toId]);
		}
	}
	next = applyAiAction(next, { kind: "roll" }, rng);
	const settled = settleTurn(next);
	next = settled.state;
	if (next.liquidation !== null) {
		next = liquidateWithAi(next, rng);
	} else if (settled.decision !== null) {
		const action = chooseAiAction(next, {
			phase: "resolving",
			pendingDecision: settled.decision,
			pendingCard: null,
			pendingTrade: session.pendingOffer,
			proposedTo: session.proposedTo.get(actor.id) ?? [],
		});
		if (action !== null) next = applyAiAction(next, action, rng);
	}
	// M7: a pass opened the gavel — resolve it (every actor gets the bot policy).
	if (next.auction !== null) next = runAuctionHeadless(next);
	if (next.winner !== null) return next;
	return endTurn(next);
}

/**
 * Runs one seeded match with per-seat Human/AI configuration: AI seats play
 * through the pure decision engine; "human" seats fall back to the standard
 * deterministic policy above (buy-when-affordable, build-when-affordable,
 * decline-takeover) so Human-vs-AI balance tests stay reproducible.
 * Standard modifiers OFF unless the caller overrides them.
 */
export function runAiMatch(
	seed: number,
	seats: readonly AiSeatConfig[],
	modifiers = DEFAULT_MODIFIERS,
): MatchResult {
	const rng = createRng(seed);
	const players: readonly SetupPlayer[] = seats.map((seat) => ({
		name: seat.name,
		color: "",
		icon: "",
		controller: seat.controller,
		aiProfile: seat.aiProfile,
	}));
	let state = createGame({ players, modifiers }, rng);
	const session = createTradeSession();
	let iterations = 0;
	const iterationCap = (SIM_TURN_BUDGET + 4) * seats.length;
	while (state.winner === null && state.turnCount < SIM_TURN_BUDGET) {
		iterations += 1;
		if (iterations > iterationCap) break;
		const seat = seats[state.currentPlayerIndex];
		state =
			seat.controller === "ai" ? playAiTurn(state, rng, session) : playTurn(state, rng, session);
	}
	return {
		seed,
		players: seats.length,
		winner: state.winner,
		turns: state.turnCount,
		rounds: state.round,
		eliminations: state.players.filter((player) => player.isEliminated).length,
		completed: state.winner !== null,
		state,
	};
}
