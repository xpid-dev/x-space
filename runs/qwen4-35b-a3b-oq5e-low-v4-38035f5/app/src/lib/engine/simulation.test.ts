/**
 * M4 automated balance pass (docs/5-milestone-polish.md §4) + M6 AI-Pilot balance
 * simulations (docs/7-milestone-ai-opponents.md §5).
 *
 * Deterministic headless simulation: 50 seeded standard 2-player and 50 seeded
 * standard 4-player matches (ALL optional Speed Modifiers OFF — `NO_MODIFIERS`),
 * driven by a pure greedy bot policy (no Math.random, no wall-clock) over the
 * injected mulberry32 streams. M6 adds seeded All-AI and Human-vs-AI matches where
 * every AI seat decides through the pure engine (ai.ts decideAiAction) — verifying
 * zero crashes, zero deadlocks, zero hidden round caps, and clean convergence to
 * elimination for mixed controller rosters.
 */
import { expect, test } from "vitest";

// Minimal node typing for the stats seam (@types/node is not a project dep).
declare const process: { stdout: { write(chunk: string): void } };

import {
	type AiProfileId,
	decideAiAction,
	decideAiAuction,
	evaluateTrade,
	type SeatController,
} from "./ai";
import { spaceAt } from "./board";
import { buildCost, isPurchasable } from "./economy";
import {
	acceptTakeover,
	auctionBid,
	auctionDrop,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declinePrompt,
	declineTakeover,
	endTurn,
	executeTrade,
	minNextBid,
	mortgageProperty,
	NO_MODIFIERS,
	openTrade,
	payDebt,
	resolveCard,
	rollDiceAndMove,
	sellUpgrade,
} from "./game";
import { mulberry32 } from "./rng";
import { countThrusters } from "./trading";
import type { GameState, SpeedModifiers, TradeOffer } from "./types";

/** Safety net only — the balance assertions below are the real bound. */
const MAX_TURNS = 20_000;
const SEEDS_PER_COUNT = 50;
/** AI-stream seed constant — mirrors the store's derived-stream formula. */
const AI_STREAM_XOR = 0x51ed270b;
/** M7: trades executed across every seeded simulation (asserted > 0 at the end). */
let tradesInSims = 0;
/** M8: orbital auctions resolved across every seeded simulation (asserted > 0). */
let auctionsInSims = 0;

/** Greedy deterministic bot: always claim, garrison when liquid, answer transmissions,
 * decline takeovers, settle debt by liquidating (sell → mortgage → bankrupt), and play
 * auctions by bidding the minimum while affordable (else dropping). */
function policyStep(state: GameState): GameState {
	const prompt = state.prompt;
	if (!prompt) {
		throw new Error("policy called without a pending prompt");
	}
	const actor = state.players[state.currentPlayerIndex];
	if (!actor) {
		throw new Error("policy called with no active player");
	}
	switch (prompt.kind) {
		case "buy":
			return buyProperty(state);
		case "auction": {
			// Any solvent seat may act — the acting bidder (not the landing commander)
			// decides. Greedy: bid the minimum while affordable, else drop out.
			const auction = state.auction;
			if (auction === null) {
				throw new Error("auction prompt without auction state");
			}
			const bidder = state.players.find((player) => player.id === auction.toActId);
			if (!bidder) {
				throw new Error("auction without an acting bidder");
			}
			const minimum = minNextBid(auction);
			return bidder.credits >= minimum
				? auctionBid(state, bidder.id, minimum)
				: auctionDrop(state, bidder.id);
		}
		case "upgrade": {
			const space = spaceAt(prompt.spaceIndex);
			return space.kind === "property" && actor.credits >= buildCost(space)
				? buildUpgrade(state)
				: declinePrompt(state);
		}
		case "draw":
			return resolveCard(state);
		case "takeover":
			// Decline → standard rent path (or liquidation if unaffordable).
			return declineTakeover(state);
		case "liquidation": {
			if (actor.credits >= prompt.debt) {
				return payDebt(state);
			}
			const holdings = Object.entries(state.ownership)
				.filter(([, owned]) => owned.ownerId === actor.id)
				.map(([key]) => Number(key))
				.sort((a, b) => a - b);
			for (const index of holdings) {
				const owned = state.ownership[index];
				if (owned && owned.outposts > 0) {
					return sellUpgrade(state, index);
				}
			}
			for (const index of holdings) {
				const owned = state.ownership[index];
				const space = spaceAt(index);
				if (owned && !owned.mortgaged && owned.outposts === 0 && isPurchasable(space)) {
					return mortgageProperty(state, index);
				}
			}
			return declareBankruptcy(state);
		}
	}
}

/** M6: resolve one decision under the pure AI engine — every returned action must
 * map to a legal engine transition (a non-decision action here is a controller bug). */
function aiDecisionStep(state: GameState, profile: AiProfileId, aiRng: () => number): GameState {
	const action = decideAiAction(state, profile, aiRng);
	if (action === null) {
		throw new Error("decideAiAction returned null during a live decision");
	}
	switch (action.kind) {
		case "buy":
			return buyProperty(state);
		case "pass":
			return declinePrompt(state);
		case "build":
			return buildUpgrade(state);
		case "resolve-card":
			return resolveCard(state);
		case "accept-takeover":
			return acceptTakeover(state);
		case "decline-takeover":
			return declineTakeover(state);
		case "pay-debt":
			return payDebt(state);
		case "declare-bankruptcy":
			return declareBankruptcy(state);
		case "sell-upgrade":
			return sellUpgrade(state, action.spaceIndex);
		case "mortgage":
			return mortgageProperty(state, action.spaceIndex);
		case "auction-bid":
		case "auction-drop":
			// Unreachable: decideAiAction returns null for auction prompts (the
			// controller and sims route auctions through decideAiAuction).
			throw new Error(`auction action "${action.kind}" from decideAiAction`);
		case "roll":
		case "end-turn":
			// Unreachable: decideAiAction only returns these outside the decision phase.
			throw new Error(`non-decision action "${action.kind}" from decideAiAction`);
	}
}

/** M7: resolve one auction beat for an AI acting bidder (any solvent seat, not just
 * the current one) — mirrors the view controller's auction branch. */
function aiAuctionStep(state: GameState, profile: AiProfileId): GameState {
	const auction = state.auction;
	if (auction === null) {
		throw new Error("auction beat without auction state");
	}
	const action = decideAiAuction(state, profile);
	if (action === null) {
		throw new Error("decideAiAuction returned an illegal action");
	}
	if (action.kind === "auction-drop") {
		return auctionDrop(state, auction.toActId);
	}
	if (action.kind === "auction-bid") {
		return auctionBid(state, auction.toActId, action.amount);
	}
	throw new Error("decideAiAuction returned an illegal action");
}

/** M7 tradable sectors of a seat: owned, un-upgraded, unmortgaged planets/galaxies. */
function tradableSectors(state: GameState, playerId: number): number[] {
	return Object.entries(state.ownership)
		.filter(([, owned]) => owned.ownerId === playerId && owned.outposts === 0 && !owned.mortgaged)
		.map(([key]) => Number(key))
		.filter((index) => isPurchasable(spaceAt(index)))
		.sort((a, b) => a - b);
}

/**
 * M7 trade exercise (seeded, deterministic): the human proposer files one offer per
 * gate — a random tradable sector of theirs (if any) plus a modest credit stake, in
 * exchange for a random tradable sector of the recipient (or more credits). The
 * recipient verdict is deterministic: AI seats use evaluateTrade; bot-human seats use
 * the same pure valuation (conservative profile) so the sim never stalls.
 */
function tryTrade(
	state: GameState,
	rng: () => number,
	seats: readonly SeatPolicy[] | undefined,
): GameState | null {
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer || proposer.bankrupt || proposer.credits < 300) {
		return null;
	}
	const others = state.players.filter((player) => !player.bankrupt && player.id !== proposer.id);
	if (others.length === 0) {
		return null;
	}
	const recipient = others[Math.floor(rng() * others.length)];
	if (!recipient) {
		return null;
	}
	const mine = tradableSectors(state, proposer.id);
	const theirs = tradableSectors(state, recipient.id);
	const giveSector = mine.length > 0 ? mine[Math.floor(rng() * mine.length)] : undefined;
	const askSector = theirs.length > 0 ? theirs[Math.floor(rng() * theirs.length)] : undefined;
	const stake = 100;
	const offer: TradeOffer = {
		fromId: proposer.id,
		toId: recipient.id,
		from: {
			credits: stake,
			spaceIndices: giveSector === undefined ? [] : [giveSector],
			thrusters: 0,
		},
		to: {
			credits: askSector === undefined ? stake / 2 : 0,
			spaceIndices: askSector === undefined ? [] : [askSector],
			thrusters: 0,
		},
	};
	if (giveSector === undefined && askSector === undefined) {
		return null; // nothing to negotiate — skip rather than churn pure credit gifts
	}
	const recipientSeat = seats?.[recipient.id];
	const profile = recipientSeat?.profile ?? "conservative";
	// Bot-human recipients use the same pure valuation (conservative profile) so the
	// sim is deterministic and never stalls on a human seat.
	const verdict = evaluateTrade(state, offer, profile);
	if (verdict !== "accept") {
		return null;
	}
	// Thruster legs exercise the card-hand transfer path when a hand has a kept card.
	const withThrusters: TradeOffer =
		countThrusters(proposer) > 0 ? { ...offer, from: { ...offer.from, thrusters: 1 } } : offer;
	return executeTrade(openTrade(state, withThrusters));
}

/** M7: resolve one decision step — auction beats first (any solvent seat acts, in
 * seat order), then the current seat's prompt via the AI engine or greedy policy. */
function decisionStep(
	state: GameState,
	seats: readonly SeatPolicy[] | undefined,
	aiRng: () => number,
): GameState {
	const auction = state.auction;
	if (auction !== null && state.prompt?.kind === "auction") {
		auctionsInSims += 1;
		const seat = seats?.[auction.toActId];
		if (seat?.controller === "ai") {
			return aiAuctionStep(state, seat.profile);
		}
		return policyStep(state);
	}
	const seat = seats?.[state.currentPlayerIndex];
	if (seat?.controller === "ai") {
		return aiDecisionStep(state, seat.profile, aiRng);
	}
	return policyStep(state);
}

interface SeatPolicy {
	readonly controller: SeatController;
	readonly profile: AiProfileId;
}

interface MatchResult {
	readonly rounds: number;
	readonly winnerId: number;
}

/** M8 invariant sweep: every seat holds finite, non-negative credits after each
 * transition — a NaN/negative leak anywhere in the engine pipeline fails here. */
function assertSolvent(state: GameState, seed: number): void {
	for (const player of state.players) {
		if (!Number.isFinite(player.credits) || player.credits < 0) {
			throw new Error(`seed ${seed}: seat ${player.id} has invalid credits ${player.credits}`);
		}
	}
	if (!Number.isFinite(state.round) || state.round < 0) {
		throw new Error(`seed ${seed}: invalid round ${state.round}`);
	}
}

/** Run one full standard match to elimination. Throws on crash, stall, or illegal
 * finish. When `seats` is provided, AI seats decide through ai.ts; human seats keep
 * the greedy policy above (omitted ⇒ all-human, the M4 byte-identical baseline).
 * M8: `modifiers` activates Fast-Pace Modifiers (turn-limit matches finish on net
 * worth, not elimination) and every transition is solvent-checked. */
function runMatch(
	playerCount: 2 | 4,
	seed: number,
	seats?: readonly SeatPolicy[],
	modifiers: SpeedModifiers = NO_MODIFIERS,
): MatchResult {
	const streamSeed = (seed * 7919 + 13) | 0;
	const dice = mulberry32(streamSeed);
	const deckRng = mulberry32((streamSeed ^ 0x9e3779b9) | 0);
	const aiRng = mulberry32((streamSeed ^ AI_STREAM_XOR) | 0);
	// M7 trade-proposal stream — a fourth derived constant (dice/deck/AI untouched).
	const tradeRng = mulberry32((streamSeed ^ 0x2f6e2b1) | 0);
	let state = createGame(playerCount, undefined, modifiers, deckRng);
	let turns = 0;
	while (state.winnerId === null) {
		turns += 1;
		if (turns > MAX_TURNS) {
			throw new Error(`seed ${seed} (${playerCount}p): no convergence in ${MAX_TURNS} turns`);
		}
		assertSolvent(state, seed);
		if (state.phase === "awaiting-roll") {
			// M7: seeded matches (seats provided) exercise trading — AI seats never
			// initiate, so the proposal gate only runs when a human seat holds the bridge.
			if (
				seats !== undefined &&
				seats[state.currentPlayerIndex]?.controller === "human" &&
				tradeRng() < 0.2
			) {
				const traded = tryTrade(state, tradeRng, seats);
				if (traded !== null) {
					state = traded;
					tradesInSims += 1;
				}
			}
			state = rollDiceAndMove(state, dice).state;
		} else if (state.phase === "decision") {
			let guard = 0;
			while (state.phase === "decision" && state.winnerId === null) {
				guard += 1;
				if (guard > 400) {
					throw new Error(`seed ${seed}: decision failed to resolve (auction/trade deadlock?)`);
				}
				state = decisionStep(state, seats, aiRng);
			}
		} else {
			state = endTurn(state);
		}
	}
	const alive = state.players.filter((player) => !player.bankrupt);
	// Turn-Limit matches finish on net worth with multiple commanders alive; the
	// while-loop exit already guarantees winnerId !== null for every modifier set.
	if (!modifiers.turnLimit && (alive.length !== 1 || alive[0]?.id !== state.winnerId)) {
		throw new Error(`seed ${seed} (${playerCount}p): match did not end by clean elimination`);
	}
	return { rounds: state.round, winnerId: state.winnerId };
}

/** Collected across the chunk tests (Vitest runs a file's tests sequentially). */
const results: Record<"2p" | "4p", MatchResult[]> = { "2p": [], "4p": [] };

function summarize(label: string, list: readonly MatchResult[]): string {
	const rounds = list.map((result) => result.rounds).sort((a, b) => a - b);
	const median = rounds[Math.floor(rounds.length / 2)] ?? 0;
	const max = rounds[rounds.length - 1] ?? 0;
	const min = rounds[0] ?? 0;
	return `${label}: n=${rounds.length} min=${min} median=${median} max=${max}`;
}

for (const count of [2, 4] as const) {
	const key = count === 2 ? "2p" : "4p";
	for (let chunk = 0; chunk < SEEDS_PER_COUNT / 10; chunk += 1) {
		test(`${count}-player standard matches seeds ${chunk * 10}–${chunk * 10 + 9} finish by elimination`, () => {
			for (let seed = chunk * 10; seed < chunk * 10 + 10; seed += 1) {
				results[key].push(runMatch(count, seed));
			}
			expect(results[key].length).toBe((chunk + 1) * 10);
		});
	}
}

test("standard-match balance: elimination-only, bounded rounds, no stalls", () => {
	// Deterministic observed distribution (Deep-Space Tariff active): 2p ≈ 30–86 rounds,
	// 4p ≈ 44–110. Caps carry margin for engine tuning but sit far below the stall
	// regime (>2000 rounds) and the 10–20 minute human-match horizon; every match must
	// converge (no hidden caps, no infinite loops — the per-match guard above throws).
	const two = results["2p"];
	const four = results["4p"];
	expect(two).toHaveLength(SEEDS_PER_COUNT);
	expect(four).toHaveLength(SEEDS_PER_COUNT);

	const twoRounds = two.map((result) => result.rounds).sort((a, b) => a - b);
	const fourRounds = four.map((result) => result.rounds).sort((a, b) => a - b);
	const twoMedian = twoRounds[Math.floor(twoRounds.length / 2)] ?? 0;
	const fourMedian = fourRounds[Math.floor(fourRounds.length / 2)] ?? 0;
	const twoMax = twoRounds[twoRounds.length - 1] ?? 0;
	const fourMax = fourRounds[fourRounds.length - 1] ?? 0;

	process.stdout.write(`\n${summarize("2p standard", two)}\n${summarize("4p standard", four)}\n`);

	expect(twoMedian, `2p median rounds: ${summarize("2p", two)}`).toBeLessThanOrEqual(75);
	expect(fourMedian, `4p median rounds: ${summarize("4p", four)}`).toBeLessThanOrEqual(75);
	expect(twoMax, `2p worst match: ${summarize("2p", two)}`).toBeLessThanOrEqual(160);
	expect(fourMax, `4p worst match: ${summarize("4p", four)}`).toBeLessThanOrEqual(160);
});

// ——— M6: AI-Pilot balance simulations (docs/7-milestone-ai-opponents.md §5) ———
// Seeded All-AI and Human-vs-AI standard matches driven through the pure engine.
// Every match must converge to a clean elimination: zero crashes, zero deadlocks,
// zero hidden round caps (the per-match MAX_TURNS guard throws on stall).

const AI_SEEDS = 20;

/** Collected across the chunk tests (Vitest runs a file's tests sequentially). */
const aiResults: Record<string, MatchResult[]> = {
	"all-ai-2p": [],
	"human-vs-ai-2p": [],
	"all-ai-4p": [],
};

for (let chunk = 0; chunk < AI_SEEDS / 5; chunk += 1) {
	test(`AI-Pilot matches seeds ${chunk * 5}–${chunk * 5 + 4} converge by elimination`, () => {
		for (let seed = chunk * 5; seed < chunk * 5 + 5; seed += 1) {
			// Alternate the profile pairing per seed so both orders are exercised.
			const flip = seed % 2 === 0;
			aiResults["all-ai-2p"]?.push(
				runMatch(2, seed, [
					{ controller: "ai", profile: flip ? "conservative" : "aggressive" },
					{ controller: "ai", profile: flip ? "aggressive" : "conservative" },
				]),
			);
			aiResults["human-vs-ai-2p"]?.push(
				runMatch(2, seed, [
					{ controller: "human", profile: "conservative" },
					{ controller: "ai", profile: flip ? "aggressive" : "conservative" },
				]),
			);
			aiResults["all-ai-4p"]?.push(
				runMatch(4, seed, [
					{ controller: "ai", profile: "conservative" },
					{ controller: "ai", profile: "aggressive" },
					{ controller: "ai", profile: "conservative" },
					{ controller: "ai", profile: "aggressive" },
				]),
			);
		}
		for (const key of Object.keys(aiResults)) {
			expect(aiResults[key]).toHaveLength((chunk + 1) * 5);
		}
	});
}

test("AI-Pilot balance: elimination-only, bounded rounds, no stalls or deadlocks", () => {
	// The Deep-Space Tariff guarantees convergence for any deterministic policy mix;
	// the AI profiles only shift *when* elimination lands, never whether it does.
	// Caps carry generous margin over the observed human baselines (2p/4p ≤ 160).
	for (const key of ["all-ai-2p", "human-vs-ai-2p", "all-ai-4p"] as const) {
		const list = aiResults[key] ?? [];
		expect(list, key).toHaveLength(AI_SEEDS);
		const rounds = list.map((result) => result.rounds).sort((a, b) => a - b);
		const median = rounds[Math.floor(rounds.length / 2)] ?? 0;
		const max = rounds[rounds.length - 1] ?? 0;
		process.stdout.write(`\n${summarize(key, list)}\n`);
		expect(median, `${key} median rounds: ${summarize(key, list)}`).toBeLessThanOrEqual(160);
		expect(max, `${key} worst match: ${summarize(key, list)}`).toBeLessThanOrEqual(220);
		// Winner sanity: exactly one non-bankrupt commander per finished match.
		for (const result of list) {
			expect(result.winnerId).toBeGreaterThanOrEqual(0);
		}
	}
	// M7: the seeded trade exercises must actually fire across the Human/AI mixes
	// (AI seats never initiate, so human-bridge seeds carry the proposals).
	expect(tradesInSims, "no trades executed across the seeded simulations").toBeGreaterThan(0);
	process.stdout.write(`M7 simulations: ${tradesInSims} trades executed\n`);
});

// ——— M8: Architectural Hardening stress (docs/9 §3) ———
// 120 seeded MIXED Human/AI matches (2p/4p) across every Fast-Pace Modifier set,
// driving Orbital Auctions and Asset Trading through the pure engine. Proves the
// pre-v1.0 contract: zero crashes, zero deadlocks, zero negative/NaN balances,
// deterministic replay (same seed ⇒ same outcome), and bounded rounds.

const M8_SEED_BASE = 100;
const M8_SEED_COUNT = 120;

/** Modifier rotation — every set is exercised across the seed range. */
const M8_MODIFIER_SETS: readonly SpeedModifiers[] = [
	NO_MODIFIERS,
	{ ...NO_MODIFIERS, quickStart: true },
	{ ...NO_MODIFIERS, turnLimit: true },
	{ ...NO_MODIFIERS, hostileTakeover: true },
	{ quickStart: true, turnLimit: true, hostileTakeover: true },
];

/** Mixed-roster rotation: even seeds fly 2p, odd seeds fly 4p; controller seats and
 * strategy profiles alternate so every Human/AI mix and both profiles are covered. */
function m8Seats(seed: number, count: 2 | 4): readonly SeatPolicy[] {
	const flip = seed % 2 === 0;
	const profiles: readonly AiProfileId[] = flip
		? ["conservative", "aggressive"]
		: ["aggressive", "conservative"];
	const controllers: readonly SeatController[] =
		count === 2
			? seed % 4 === 0
				? ["human", "ai"]
				: ["ai", "human"]
			: seed % 4 === 0
				? ["human", "human", "ai", "ai"]
				: seed % 4 === 1
					? ["human", "ai", "human", "ai"]
					: ["ai", "human", "ai", "human"];
	return controllers.map((controller, index) => ({
		controller,
		profile: controller === "ai" ? (profiles[index % 2] ?? "conservative") : "conservative",
	}));
}

function m8Modifiers(seed: number): SpeedModifiers {
	return M8_MODIFIER_SETS[seed % M8_MODIFIER_SETS.length] ?? NO_MODIFIERS;
}

function m8PlayerCount(seed: number): 2 | 4 {
	return seed % 2 === 0 ? 2 : 4;
}

/** Collected across the chunk tests (Vitest runs a file's tests sequentially). */
const m8Results: MatchResult[] = [];
const m8TradesBaseline = tradesInSims;

for (let chunk = 0; chunk < M8_SEED_COUNT / 10; chunk += 1) {
	const first = M8_SEED_BASE + chunk * 10;
	const last = first + 9;
	test(`M8 mixed Human/AI matches seeds ${first}–${last} converge cleanly`, () => {
		for (let seed = first; seed <= last; seed += 1) {
			const count = m8PlayerCount(seed);
			const result = runMatch(count, seed, m8Seats(seed, count), m8Modifiers(seed));
			expect(result.winnerId).toBeGreaterThanOrEqual(0);
			expect(Number.isFinite(result.rounds)).toBe(true);
			m8Results.push(result);
		}
		expect(m8Results.length).toBe((chunk + 1) * 10);
	});
}

test("M8 mixed-match balance: bounded rounds, auctions + trades fired, no deadlocks", () => {
	expect(m8Results.length).toBe(M8_SEED_COUNT);
	// Turn-Limit sets close by round 20 (plus the closing scan); elimination sets stay
	// under the M6/M7 AI caps. One bound covers every modifier mix.
	for (const result of m8Results) {
		expect(result.rounds).toBeLessThanOrEqual(220);
	}
	const rounds = m8Results.map((result) => result.rounds).sort((a, b) => a - b);
	const median = rounds[Math.floor(rounds.length / 2)] ?? 0;
	const max = rounds[rounds.length - 1] ?? 0;
	process.stdout.write(`\n${summarize("M8 mixed", m8Results)}\n`);
	process.stdout.write(
		`M8 simulations: ${auctionsInSims} auction beats, ${tradesInSims - m8TradesBaseline} trades executed\n`,
	);
	// The M8 suite must exercise both M7 systems (not just ride the standard path).
	expect(auctionsInSims, "no orbital auctions resolved in the M8 stress suite").toBeGreaterThan(0);
	expect(
		tradesInSims - m8TradesBaseline,
		"no trades executed in the M8 stress suite",
	).toBeGreaterThan(0);
	expect(median).toBeLessThanOrEqual(160);
	expect(max).toBeLessThanOrEqual(220);
});

test("M8 replay determinism: identical seeds reproduce identical outcomes", () => {
	// Same seed ⇒ same streams ⇒ same winner and round count, run-to-run stable —
	// the replayability contract behind ?seed= E2E seams and balance sims.
	for (const seed of [100, 107, 123, 150, 175, 199, 211, 219]) {
		const count = m8PlayerCount(seed);
		const seats = m8Seats(seed, count);
		const modifiers = m8Modifiers(seed);
		const first = runMatch(count, seed, seats, modifiers);
		const replay = runMatch(count, seed, seats, modifiers);
		expect(replay, `seed ${seed} replay diverged`).toEqual(first);
	}
});
