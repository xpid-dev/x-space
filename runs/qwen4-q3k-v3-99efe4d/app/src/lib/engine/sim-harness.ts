import {
	applyRent,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	acceptTakeover as engineAcceptTakeover,
	mortgageProperty,
	passProperty,
	sellUpgrade,
	settleDebt,
} from "./actions";
import { type AiDecision, aiActorId, chooseAiAction } from "./ai";
import { dropBidder, nextBidFor, openAuction, placeBid } from "./auction";
import { getSpace } from "./board";
import { applyCardEffect, createGame, endTurn, payFuel } from "./game";
import { declineTrade, executeTrade } from "./trade";
import { deriveLandingPrompt, resolveLanding, resolveRoll } from "./turn";
import {
	type AiProfile,
	BOARD_SIZE,
	type GameState,
	type LandingPrompt,
	type Modifiers,
	type PlayerCount,
	type TradeProposal,
} from "./types";

/**
 * Shared headless match harness — the deterministic engine path both the
 * balance suite (`ai-simulation.test.ts`) and the Milestone 8 stress suite
 * (`stress.test.ts`) drive. Seats run the *real* engine turn path through
 * `chooseAiAction` (the exact helper the view-layer controller dispatches), so
 * the suites validate the policies players actually watch. Pure TypeScript:
 * no Svelte, no DOM, deterministic under the seeded rng.
 *
 * Negotiation layer (M7): passing on an unowned world opens an Orbital Auction
 * every bidder settles, and human seats script trade proposals AI seats answer
 * through the real trade-response decision. The AI never proposes — proposals
 * are injected. Human seats use the standard baseline bot (buy/build when
 * affordable, liquidate greedily).
 */

/** A seat is either a Human (baseline bot) or one of the two AI profiles. */
export type Seat = "human" | AiProfile;

/** mulberry32 — a tiny, fast, seedable PRNG for deterministic matches. */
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

/** Writes a one-line stats summary to stdout (test logging only). */
export function logStats(line: string): void {
	const globals = globalThis as { process?: { stdout?: { write(chunk: string): void } } };
	globals.process?.stdout?.write(`${line}\n`);
}

/** Generous stall ceiling: far above any healthy match, far below "infinite". */
export const MAX_STEPS = 8000;

/**
 * Negotiation telemetry — proves the auction/trade paths actually run inside
 * the matches (reset per batch). Zero here would mean they are dead code.
 */
export const negotiationStats = {
	auctionsWon: 0,
	auctionsUnowned: 0,
	tradesSealed: 0,
	tradesDeclined: 0,
};

/** Resets the telemetry counters (called at the start of every batch). */
export function resetNegotiationStats(): void {
	negotiationStats.auctionsWon = 0;
	negotiationStats.auctionsUnowned = 0;
	negotiationStats.tradesSealed = 0;
	negotiationStats.tradesDeclined = 0;
}

function countClose(events: readonly { kind: string }[]): void {
	for (const event of events) {
		if (event.kind === "auction-won") negotiationStats.auctionsWon += 1;
		else if (event.kind === "auction-closed-unowned") negotiationStats.auctionsUnowned += 1;
	}
}

export interface MatchResult {
	readonly seats: readonly Seat[];
	readonly seed: number;
	readonly steps: number;
	readonly rounds: number;
	readonly winnerId: number | null;
	readonly victoryBy: string | null;
	readonly solvent: number;
	/** Deterministic replay fingerprint — identical for identical seeds. */
	readonly digest: string;
}

/** Per-match options: Fast-Pace Modifiers (default all OFF) ride createGame. */
export interface MatchOptions {
	readonly modifiers?: Partial<Modifiers>;
}

/** A compact, deterministic fingerprint of one state — the replay digest unit. */
function signature(state: GameState): string {
	const ships = state.players
		.map((p) => `${p.credits}.${p.position}${p.bankrupt ? "b" : ""}`)
		.join(",");
	const owned = Object.keys(state.ownership).length;
	return [
		state.currentPlayerIndex,
		state.round,
		state.phase,
		ships,
		owned,
		state.dice === null ? "-" : state.dice.join(""),
		state.debt === null ? "-" : state.debt.amount,
		state.auction === null ? "-" : "A",
		state.pendingTrade === null ? "-" : "T",
	].join("|");
}

function checkInvariants(state: GameState, seed: number, steps: number): void {
	const ctx = `seed ${seed}, step ${steps}`;
	for (const player of state.players) {
		if (!Number.isFinite(player.credits) || player.credits < 0) {
			throw new Error(`${ctx}: ${player.name} has invalid credits ${player.credits}`);
		}
		if (
			!Number.isInteger(player.position) ||
			player.position < 0 ||
			player.position >= BOARD_SIZE
		) {
			throw new Error(`${ctx}: ${player.name} has invalid position ${player.position}`);
		}
	}
	if (state.debt !== null && state.debt.amount <= 0) {
		throw new Error(`${ctx}: non-positive debt ${state.debt.amount}`);
	}
	// Milestone 7: an open auction must always be coherent.
	if (state.auction !== null) {
		const auction = state.auction;
		if (auction.eligible.length < 2) {
			throw new Error(`${ctx}: open auction with ${auction.eligible.length} eligible bidders`);
		}
		if (auction.highBidderId !== null && !auction.eligible.includes(auction.highBidderId)) {
			throw new Error(`${ctx}: dropped pilot still leads the auction`);
		}
		if (auction.highBidderId !== null && auction.highBid < auction.minBid) {
			throw new Error(`${ctx}: auction bid ${auction.highBid} below opening bid ${auction.minBid}`);
		}
	}
	if (state.phase === "playing") {
		const solvent = state.players.filter((p) => !p.bankrupt).length;
		if (solvent < 2) throw new Error(`${ctx}: playing match with ${solvent} solvent players`);
	}
}

/** Baseline human bot: buy when affordable, build when affordable, accept takeovers. */
function humanPromptDecision(state: GameState, prompt: LandingPrompt): AiDecision {
	switch (prompt.kind) {
		case "card":
			return { kind: "continue-card" };
		case "buy": {
			const space = getSpace(prompt.spaceIndex);
			const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
			const player = state.players[state.currentPlayerIndex];
			return player !== undefined && player.credits >= price ? { kind: "buy" } : { kind: "pass" };
		}
		case "upgrade":
			return { kind: "upgrade" };
		case "takeover":
			return { kind: "takeover", accept: true };
	}
}

/** Greedy human liquidation: sell tiers, then mortgage, until payable or broke. */
function humanLiquidate(state: GameState): GameState {
	let settled = state;
	for (let guard = 0; settled.debt !== null && guard < 500; guard++) {
		const player = settled.players[settled.currentPlayerIndex];
		if (player === undefined) return settled;
		if (player.credits >= settled.debt.amount) {
			const result = settleDebt(settled);
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
			continue;
		}
		const owned = Object.entries(settled.ownership).filter(
			([, record]) => record.ownerId === player.id,
		);
		const sellable = owned.find(([, record]) => record.upgrades !== 0 && !record.mortgaged);
		const mortgageable = owned.find(([, record]) => record.upgrades === 0 && !record.mortgaged);
		if (sellable !== undefined) {
			const result = sellUpgrade(settled, Number(sellable[0]));
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
		} else if (mortgageable !== undefined) {
			const result = mortgageProperty(settled, Number(mortgageable[0]));
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
		} else {
			return declareBankruptcy(settled).state;
		}
	}
	return settled.debt === null ? settled : declareBankruptcy(settled).state;
}

/**
 * An open auction owns the turn. Every bidder acts until the auction settles —
 * AI seats through their real profile decision, human seats through the
 * baseline bot (raise when affordable and inclined, otherwise drop). Bounded by
 * a guard so a stuck pointer could never hang the match.
 */
function settleAuction(state: GameState, seats: readonly Seat[], rng: () => number): GameState {
	let settled = state;
	for (let guard = 0; settled.auction !== null && guard < 100; guard++) {
		const actor = aiActorId(settled);
		const auction = settled.auction;
		const player = actor === null ? undefined : settled.players[actor];
		if (actor === null || player === undefined || auction === null) break;
		const seat: Seat = seats[actor] ?? "human";
		if (seat !== "human") {
			const decision = chooseAiAction(settled, { profile: seat, rng, prompt: null });
			if (decision.kind === "auction-bid") {
				const bid = placeBid(settled, actor);
				if (bid.events.length > 0) {
					settled = bid.state;
				} else {
					const dropped = dropBidder(settled, actor);
					countClose(dropped.events);
					settled = dropped.state;
				}
			} else if (decision.kind === "auction-drop") {
				const dropped = dropBidder(settled, actor);
				countClose(dropped.events);
				settled = dropped.state;
			} else {
				break; // Unreachable: an open auction only yields bid/drop.
			}
		} else if (player.credits >= nextBidFor(auction) && rng() < 0.6) {
			const bid = placeBid(settled, actor);
			if (bid.events.length > 0) {
				settled = bid.state;
			} else {
				const dropped = dropBidder(settled, actor);
				countClose(dropped.events);
				settled = dropped.state;
			}
		} else {
			const dropped = dropBidder(settled, actor);
			countClose(dropped.events);
			settled = dropped.state;
		}
	}
	return settled;
}

/**
 * Scripted trade proposals. The AI never proposes — when a human seat is about
 * to roll, it may offer credits (and sometimes one bare world) to a solvent AI
 * rival, which answers through the real `chooseAiAction` trade-response path.
 * The proposal is always valid by construction, so the offer resolves this turn
 * and the match never locks on it.
 */
function maybeProposeTrade(state: GameState, seats: readonly Seat[], rng: () => number): GameState {
	if (state.auction !== null || state.pendingTrade !== null || state.debt !== null) return state;
	const proposerIndex = state.currentPlayerIndex;
	if ((seats[proposerIndex] ?? "human") !== "human") return state;
	const proposer = state.players[proposerIndex];
	if (proposer === undefined || proposer.bankrupt || rng() >= 0.25) return state;
	const recipients = state.players.filter(
		(p) => p.id !== proposer.id && !p.bankrupt && (seats[p.id] ?? "human") !== "human",
	);
	const recipient = recipients[Math.floor(rng() * recipients.length)];
	if (recipient === undefined) return state;

	const creditsA = Math.floor(rng() * Math.min(proposer.credits, 150));
	// Sometimes the offer comes with a credit demand — lopsided asks give the
	// AI a reason to decline, exercising the rejection path too.
	const creditsB = rng() < 0.35 ? 10 + Math.floor(rng() * 40) : 0;
	let spacesA: number[] = [];
	if (rng() < 0.4) {
		const bare = Object.entries(state.ownership)
			.filter(
				([, record]) =>
					record.ownerId === proposer.id && record.upgrades === 0 && !record.mortgaged,
			)
			.map(([index]) => Number(index));
		if (bare.length > 0) spacesA = [bare[Math.floor(rng() * bare.length)]];
	}
	const proposal: TradeProposal = {
		proposerId: proposer.id,
		recipientId: recipient.id,
		creditsA,
		creditsB,
		spacesA,
		spacesB: [],
		thrusters: 0,
	};
	const parked: GameState = { ...state, pendingTrade: proposal };
	const recipientSeat = seats[recipient.id] ?? "conservative";
	const decision = chooseAiAction(parked, {
		profile: recipientSeat === "human" ? "conservative" : recipientSeat,
		rng,
		prompt: null,
	});
	if (decision.kind !== "trade-response") return parked;
	if (!decision.accept) {
		negotiationStats.tradesDeclined += 1;
		return declineTrade(parked, proposal).state;
	}
	const executed = executeTrade(parked, proposal);
	// Defensive: an invalid swap (unreachable by construction) declines instead
	// of leaving the offer parked forever.
	if (executed.events.length === 0) {
		negotiationStats.tradesDeclined += 1;
		return declineTrade(parked, proposal).state;
	}
	negotiationStats.tradesSealed += 1;
	return executed.state;
}

/**
 * Applies one decision through the engine helpers — the same transitions the
 * reactive store dispatches for a human click. Returns the settled state and
 * the next pending prompt (null when the turn is ready to end).
 */
function applyDecision(
	state: GameState,
	decision: AiDecision,
	prompt: LandingPrompt | null,
	rng: () => number,
): { state: GameState; prompt: LandingPrompt | null } {
	switch (decision.kind) {
		case "roll": {
			const rolled = resolveRoll(state, { dice: rng, deal: rng });
			return { state: rolled.state, prompt: rolled.prompt };
		}
		case "fuel":
			return { state: payFuel(state), prompt: null };
		case "end-turn":
			return { state: endTurn(state).state, prompt: null };
		case "buy": {
			const bought = buyProperty(state);
			return { state: bought.events.length > 0 ? bought.state : state, prompt: null };
		}
		case "pass": {
			const passed = passProperty(state);
			if (passed.events.length === 0) return { state, prompt: null };
			// Passing on an unowned world opens an Orbital Auction (mirrors the
			// store's `pass()` → `openAuctionFor` orchestration).
			const event = passed.events[0];
			const spaceIndex = event !== undefined && "spaceIndex" in event ? event.spaceIndex : -1;
			const opened = openAuction(passed.state, spaceIndex);
			return { state: opened.events.length > 0 ? opened.state : passed.state, prompt: null };
		}
		case "upgrade": {
			const built = buildUpgrade(state);
			return { state: built.events.length > 0 ? built.state : state, prompt: null };
		}
		case "decline-upgrade":
			return { state, prompt: null };
		case "continue-card": {
			if (prompt?.kind !== "card") return { state, prompt: null };
			const effect = applyCardEffect(state, prompt.cardId);
			if (effect.state.phase !== "playing" || effect.state.debt !== null) {
				return { state: effect.state, prompt: null };
			}
			const landing = resolveLanding(effect.state);
			return { state: landing.state, prompt: landing.prompt };
		}
		case "takeover": {
			if (decision.accept) {
				const taken = engineAcceptTakeover(state);
				return { state: taken.events.length > 0 ? taken.state : state, prompt: null };
			}
			// Declined: rent (or debt) resolves as normal, then re-derive prompts.
			const rent = applyRent(state);
			return { state: rent.state, prompt: deriveLandingPrompt(rent.state) };
		}
		case "sell-upgrade": {
			const sold = sellUpgrade(state, decision.index);
			return { state: sold.events.length > 0 ? sold.state : state, prompt };
		}
		case "mortgage": {
			const mortgaged = mortgageProperty(state, decision.index);
			return { state: mortgaged.events.length > 0 ? mortgaged.state : state, prompt };
		}
		case "settle": {
			const settled = settleDebt(state);
			return { state: settled.events.length > 0 ? settled.state : state, prompt };
		}
		case "bankrupt": {
			const result = declareBankruptcy(state);
			if (result.state.phase === "playing") {
				return { state: endTurn(result.state).state, prompt: null };
			}
			return { state: result.state, prompt: null };
		}
		case "auction-bid": {
			const actor = aiActorId(state);
			if (actor === null) return { state, prompt: null };
			const bid = placeBid(state, actor);
			// Defensive: a refused bid (should be unreachable) must not spin —
			// drop instead so the auction always makes progress.
			return {
				state: bid.events.length > 0 ? bid.state : dropBidder(state, actor).state,
				prompt: null,
			};
		}
		case "auction-drop": {
			const actor = aiActorId(state);
			if (actor === null) return { state, prompt: null };
			return { state: dropBidder(state, actor).state, prompt: null };
		}
		case "trade-response": {
			const pending = state.pendingTrade;
			if (pending === null) return { state, prompt: null };
			return decision.accept
				? { state: executeTrade(state, pending).state, prompt: null }
				: { state: declineTrade(state, pending).state, prompt: null };
		}
	}
}

/**
 * Plays one seeded match to completion. Seats mix "human" and AI profiles;
 * `opts.modifiers` toggles Fast-Pace (default all OFF). Throws on stall or
 * corruption, and records a deterministic replay `digest`.
 */
export function playMatch(
	seats: readonly Seat[],
	seed: number,
	opts: MatchOptions = {},
): MatchResult {
	const count = seats.length;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new Error(`seat count ${count} is not a valid crew size`);
	}
	const rng = mulberry32(seed);
	let state = createGame(count as PlayerCount, { dealRng: rng, modifiers: opts.modifiers });
	let prompt: LandingPrompt | null = null;
	let steps = 0;
	const digestParts: string[] = [];

	while (state.phase === "playing") {
		steps += 1;
		if (steps > MAX_STEPS) {
			throw new Error(`seed ${seed}: match stalled past ${MAX_STEPS} steps`);
		}
		checkInvariants(state, seed, steps);
		digestParts.push(signature(state));

		// 0. Negotiations own the turn — settle any open auction and resolve any
		// parked offer before anything else moves.
		if (state.auction !== null) {
			state = settleAuction(state, seats, rng);
			continue;
		}
		if (state.pendingTrade !== null) {
			const pending = state.pendingTrade;
			const recipientSeat: Seat = seats[pending.recipientId] ?? "human";
			if (recipientSeat !== "human") {
				const decision = chooseAiAction(state, { profile: recipientSeat, rng, prompt: null });
				state =
					decision.kind === "trade-response" && decision.accept
						? executeTrade(state, pending).state
						: declineTrade(state, pending).state;
			} else {
				// Human recipients answer through the UI in a real match; the sim
				// declines so the turn always moves on.
				state = declineTrade(state, pending).state;
			}
			continue;
		}

		const seat: Seat = seats[state.currentPlayerIndex] ?? "human";
		const isAi = seat !== "human";

		// 1. Debt owns the turn: liquidate, settle, or go bankrupt.
		if (state.debt !== null) {
			if (isAi) {
				const decision = chooseAiAction(state, { profile: seat, rng, prompt: null });
				const applied = applyDecision(state, decision, null, rng);
				state = applied.state;
				prompt = applied.prompt;
			} else {
				state = humanLiquidate(state);
				const player = state.players[state.currentPlayerIndex];
				if (state.phase === "playing" && player !== undefined && player.bankrupt) {
					state = endTurn(state).state;
				}
			}
			continue;
		}

		// 2. Resolve the pending landing prompt (card effects re-derive landings).
		if (prompt !== null) {
			const decision = isAi
				? chooseAiAction(state, { profile: seat, rng, prompt })
				: humanPromptDecision(state, prompt);
			const applied = applyDecision(state, decision, prompt, rng);
			state = applied.state;
			prompt = applied.prompt;
			continue;
		}

		// 3. Pre-roll: humans may script a trade offer; an AI may burn fuel to
		// escape; everyone else rolls.
		if (state.dice === null) {
			state = maybeProposeTrade(state, seats, rng);
			if (state.pendingTrade !== null) continue; // resolved inline; defensive only
			if (isAi) {
				const decision = chooseAiAction(state, { profile: seat, rng, prompt: null });
				if (decision.kind === "fuel") {
					state = payFuel(state);
					continue;
				}
			}
			const rolled = resolveRoll(state, { dice: rng, deal: rng });
			state = rolled.state;
			prompt = rolled.prompt;
			continue;
		}

		// 4. Nothing pending: pass the turn.
		state = endTurn(state).state;
	}

	digestParts.push(signature(state));
	const solvent = state.players.filter((p) => !p.bankrupt);
	return {
		seats,
		seed,
		steps,
		rounds: state.round,
		winnerId: state.winnerId,
		victoryBy: state.victoryBy,
		solvent: solvent.length,
		digest: digestParts.join(";"),
	};
}

/** Runs a batch of seeds for one seat config, resetting telemetry first. */
export function runBatch(
	seats: readonly Seat[],
	seeds: readonly number[],
	opts: MatchOptions = {},
): MatchResult[] {
	resetNegotiationStats();
	return seeds.map((seed) => playMatch(seats, seed, opts));
}

/** Median / p90 / max step counts across a batch. */
export function summarize(results: readonly MatchResult[]): {
	median: number;
	p90: number;
	max: number;
} {
	const steps = results.map((r) => r.steps).sort((a, b) => a - b);
	return {
		median: steps[Math.floor(steps.length / 2)] ?? 0,
		p90: steps[Math.min(steps.length - 1, Math.floor(steps.length * 0.9))] ?? 0,
		max: steps[steps.length - 1] ?? 0,
	};
}
