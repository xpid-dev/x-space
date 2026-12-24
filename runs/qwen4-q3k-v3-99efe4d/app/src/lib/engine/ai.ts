import { nextBidFor } from "./auction";
import { getSpace } from "./board";
import { colorPairIndices, mortgageValue, upgradeCost, upgradeSellValue } from "./economy";
import { validateTrade } from "./trade";
import {
	type AiProfile,
	type AuctionState,
	FUEL_COST,
	type GameState,
	type LandingPrompt,
	type Player,
	type Rng,
	type SeatController,
	type TradeProposal,
} from "./types";

/**
 * Milestone 6 — the autonomous AI Pilot brain. Pure TypeScript: no Svelte,
 * no DOM, no localStorage, no clocks. Every decision is a pure function of
 * (state, profile, injected rng) — the view layer (`src/lib/stores/ai.svelte.ts`)
 * owns pacing and dispatch, and the headless simulations drive the exact same
 * code path the browser plays. The AI never mutates state and never duplicates
 * game formulas: it only chooses among the engine's existing transitions.
 */

/** One decision the AI asks the view layer to dispatch. */
export type AiDecision =
	| { readonly kind: "roll" }
	| { readonly kind: "fuel" }
	| { readonly kind: "end-turn" }
	| { readonly kind: "buy" }
	| { readonly kind: "pass" }
	| { readonly kind: "upgrade" }
	| { readonly kind: "decline-upgrade" }
	| { readonly kind: "continue-card" }
	| { readonly kind: "takeover"; readonly accept: boolean }
	| { readonly kind: "sell-upgrade"; readonly index: number }
	| { readonly kind: "mortgage"; readonly index: number }
	| { readonly kind: "settle" }
	| { readonly kind: "bankrupt" }
	/** Milestone 7: bid the next increment in an Orbital Auction. */
	| { readonly kind: "auction-bid" }
	/** Milestone 7: drop out of an Orbital Auction. */
	| { readonly kind: "auction-drop" }
	/** Milestone 7: accept or decline a pending Trade Proposal. */
	| { readonly kind: "trade-response"; readonly accept: boolean };

/** Inputs for `chooseAiAction`. The rng is injected — never Math.random here. */
export interface AiOptions {
	/** The strategy profile driving this pilot's risk appetite. */
	readonly profile: AiProfile;
	/** Deterministic source used only for tie-breaks between equal assets. */
	readonly rng: Rng;
	/** The store's pending landing prompt (null while none is pending). */
	readonly prompt: LandingPrompt | null;
}

/**
 * Profile metadata — the single source of truth for the Setup screen labels
 * and the Help screen copy, so documentation can never drift from policy.
 */
export const AI_PROFILES: readonly {
	readonly id: AiProfile;
	readonly label: string;
	readonly blurb: string;
}[] = [
	{
		id: "conservative",
		label: "Conservative",
		blurb:
			"Hoards a deep credit reserve — buys and builds only with a wide buffer, seizes rivals rarely, and burns Black Hole fuel whenever it is affordable.",
	},
	{
		id: "aggressive",
		label: "Aggressive",
		blurb:
			"Spends down to a thin margin — grabs planets and color-pair completions early, seizes rivals boldly, and only burns fuel when absolutely flush.",
	},
];

/**
 * Per-profile risk reserves (credits kept after the spend). `fuel` is the
 * headroom required AFTER paying the 50 CR fuel bill: the Conservative always
 * escapes when it can afford to, the Aggressive only pays when flush and
 * otherwise gambles on rolling doubles for a free escape.
 */
const RESERVES: Record<
	AiProfile,
	{ buy: number; upgrade: number; takeover: number; fuel: number }
> = {
	conservative: { buy: 200, upgrade: 250, takeover: 300, fuel: 100 },
	aggressive: { buy: 60, upgrade: 80, takeover: 120, fuel: 600 },
};

/** Extra appetite (added to the post-spend buffer) for strategic bonuses. */
const BONUS: Record<AiProfile, { pair: number; galaxy: number }> = {
	conservative: { pair: 80, galaxy: 20 },
	aggressive: { pair: 120, galaxy: 60 },
};

/**
 * What one Escape Thruster is worth to a pilot in a trade valuation: it saves
 * the 50 CR fuel bill and the trapped turns around it. Kept modest so a
 * lopsided credit demand still sinks the deal.
 */
export const THRUSTER_VALUE = FUEL_COST;

/**
 * The seat whose decision the AI is being asked for: the bidder at the
 * auction pointer, the recipient of a pending trade, or otherwise the active
 * pilot. The view layer passes THIS seat's profile into `chooseAiAction`.
 * AI pilots never propose trades — they only evaluate proposals aimed at them
 * (RFC review blocking #3), so a trade decision is always the recipient's.
 */
export function aiActorId(state: GameState): number {
	if (state.auction !== null) {
		return state.auction.eligible[state.auction.pointer] ?? state.currentPlayerIndex;
	}
	if (state.pendingTrade !== null) return state.pendingTrade.recipientId;
	return state.currentPlayerIndex;
}

/**
 * Normalizes a seat configuration to exactly `playerCount` entries: missing
 * slots default to Human / Conservative, and unrecognized values are repaired
 * the same way. Pure — rematch replays and save migration both ride this.
 */
export function normalizeSeatConfig(
	controllers: readonly SeatController[] | undefined,
	aiProfiles: readonly AiProfile[] | undefined,
	playerCount: number,
): { readonly controllers: SeatController[]; readonly aiProfiles: AiProfile[] } {
	const seats: SeatController[] = [];
	const profiles: AiProfile[] = [];
	for (let i = 0; i < playerCount; i++) {
		const controller = controllers?.[i];
		seats.push(controller === "human" || controller === "ai" ? controller : "human");
		const profile = aiProfiles?.[i];
		profiles.push(
			profile === "conservative" || profile === "aggressive" ? profile : "conservative",
		);
	}
	return { controllers: seats, aiProfiles: profiles };
}

/** The active player, defensively typed (the engine guarantees presence). */
function activePlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex] as Player;
}

/** True when the player already owns the other half of `spaceIndex`'s pair. */
function completesPair(state: GameState, player: Player, spaceIndex: number): boolean {
	const space = getSpace(spaceIndex);
	if (space.kind !== "property") return false;
	const pair = colorPairIndices(space);
	if (pair === null) return false;
	return pair.some(
		(index) => index !== spaceIndex && state.ownership[index]?.ownerId === player.id,
	);
}

/**
 * Picks the best candidate by ascending `rank`, breaking exact ties with the
 * injected rng — deterministic under a fixed generator, never Math.random.
 */
function pickTieBest<T>(
	candidates: readonly T[],
	rank: (candidate: T) => number,
	rng: Rng,
): T | null {
	if (candidates.length === 0) return null;
	let best = candidates[0] as T;
	let bestRank = rank(best);
	let ties = 1;
	for (let i = 1; i < candidates.length; i++) {
		const candidate = candidates[i] as T;
		const value = rank(candidate);
		if (value < bestRank) {
			best = candidate;
			bestRank = value;
			ties = 1;
		} else if (value === bestRank) {
			ties += 1;
		}
	}
	if (ties === 1) return best;
	const tied = candidates.filter((candidate) => rank(candidate) === bestRank);
	return tied[Math.floor(rng() * tied.length)] as T;
}

/** Buy / Pass policy: reserves, pair completion, and galaxy appetite. */
function buyDecision(
	state: GameState,
	prompt: Extract<LandingPrompt, { kind: "buy" }>,
	profile: AiProfile,
): AiDecision {
	const player = activePlayer(state);
	const space = getSpace(prompt.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return { kind: "pass" };
	if (player.credits < space.price) return { kind: "pass" };
	const bonus =
		(space.kind === "property" && completesPair(state, player, prompt.spaceIndex)
			? BONUS[profile].pair
			: 0) + (space.kind === "galaxy" ? BONUS[profile].galaxy : 0);
	return player.credits - space.price + bonus >= RESERVES[profile].buy
		? { kind: "buy" }
		: { kind: "pass" };
}

/** Upgrade policy: build only while the post-build buffer stays safe. */
function upgradeDecision(
	state: GameState,
	prompt: Extract<LandingPrompt, { kind: "upgrade" }>,
	profile: AiProfile,
): AiDecision {
	const player = activePlayer(state);
	const space = getSpace(prompt.spaceIndex);
	if (space.kind !== "property") return { kind: "decline-upgrade" };
	return player.credits - upgradeCost(space) >= RESERVES[profile].upgrade
		? { kind: "upgrade" }
		: { kind: "decline-upgrade" };
}

/**
 * Hostile Takeover policy: a pair completion is always worth the 2× buyout;
 * otherwise the pilot seizes only when the post-buyout buffer stays safe for
 * its profile (the Aggressive's thin margin makes it a far likelier seizing).
 */
function takeoverDecision(
	state: GameState,
	prompt: Extract<LandingPrompt, { kind: "takeover" }>,
	profile: AiProfile,
): AiDecision {
	const player = activePlayer(state);
	if (completesPair(state, player, prompt.spaceIndex)) return { kind: "takeover", accept: true };
	return player.credits - prompt.price >= RESERVES[profile].takeover
		? { kind: "takeover", accept: true }
		: { kind: "takeover", accept: false };
}

/**
 * Liquidation policy — one action per call, so the controller can loop and
 * watch the state settle. Sell the top tier of the lowest-refund-value asset
 * first (least impact), then mortgage the cheapest upgrade-free world,
 * preferring worlds outside an owned color pair (protect the System Bonus).
 * Settle the moment credits cover the debt; declare bankruptcy only when
 * nothing left can be raised.
 */
function debtDecision(state: GameState, rng: Rng): AiDecision {
	const player = activePlayer(state);
	const debt = state.debt;
	if (debt === null) return { kind: "end-turn" };
	if (player.credits >= debt.amount) return { kind: "settle" };

	const owned = Object.entries(state.ownership)
		.filter(([, record]) => record.ownerId === player.id)
		.map(([key, record]) => ({ index: Number(key), record, space: getSpace(Number(key)) }));

	// Sell the top tier of the lowest-refund-value asset first — the least
	// valuable world gives up its upgrade, preserving richer holdings.
	const sellable = owned.flatMap(({ index, record, space }) =>
		space.kind === "property" && !record.mortgaged && record.upgrades !== 0
			? [{ index, refund: upgradeSellValue(space) }]
			: [],
	);
	const sellTarget = pickTieBest(sellable, (candidate) => candidate.refund, rng);
	if (sellTarget !== null) return { kind: "sell-upgrade", index: sellTarget.index };

	// Mortgage the cheapest upgrade-free world, preferring worlds outside an
	// owned color pair (protect the System Bonus) — rank, then value.
	const mortgageable = owned.flatMap(({ index, record, space }) => {
		if (record.mortgaged || record.upgrades !== 0) return [];
		if (space.kind === "galaxy") return [{ index, value: mortgageValue(space), inPair: false }];
		if (space.kind === "property") {
			const pair = colorPairIndices(space);
			const inPair = pair?.some((i) => i !== index && state.ownership[i]?.ownerId === player.id);
			return [{ index, value: mortgageValue(space), inPair }];
		}
		return [];
	});
	const mortgageTarget = pickTieBest(
		mortgageable,
		(candidate) => (candidate.inPair ? 1000 : 0) + candidate.value,
		rng,
	);
	if (mortgageTarget !== null) return { kind: "mortgage", index: mortgageTarget.index };

	return { kind: "bankrupt" };
}

/**
 * Auction policy: raise while the next bid stays inside BOTH the world's worth
 * to this pilot (list price plus any pair/galaxy appetite it completes) AND
 * the pilot's reserve ceiling (credits minus the profile's buy reserve). The
 * value cap is what keeps bidding wars bounded — without it, two aggressive
 * pilots would run a 100 CR planet to 1400+ CR; with it every auction settles
 * fast, and the ceiling is ≤ credits, so an AI can never overbid its cash.
 * When a ceiling is breached the pilot drops — drops irreversibly shrink
 * `eligible`, which is what guarantees the auction terminates.
 */
function auctionDecision(state: GameState, auction: AuctionState, profile: AiProfile): AiDecision {
	const bidderId = auction.eligible[auction.pointer];
	const player = state.players[bidderId];
	if (player === undefined) return { kind: "auction-drop" };
	const space = getSpace(auction.spaceIndex);
	const pairBonus =
		space.kind === "property" && completesPair(state, player, auction.spaceIndex)
			? BONUS[profile].pair
			: 0;
	const galaxyBonus = space.kind === "galaxy" ? BONUS[profile].galaxy : 0;
	// What the world is worth to this pilot: list price plus synergy appetite.
	const value =
		space.kind === "property" || space.kind === "galaxy"
			? space.price + pairBonus + galaxyBonus
			: 0;
	const ceiling = Math.min(value, player.credits - RESERVES[profile].buy);
	return nextBidFor(auction) <= ceiling ? { kind: "auction-bid" } : { kind: "auction-drop" };
}

/**
 * Trade valuation for the recipient: what the proposal delivers (credits,
 * worlds at list price plus pair/galaxy appetite, thrusters at fuel value)
 * must be worth at least what it asks, and a credit demand may not push the
 * recipient below its profile reserve. Pure gifts (no credits asked) are
 * always accepted when fair. Rejected proposals can never be executed.
 */
export function evaluateTrade(
	state: GameState,
	proposal: TradeProposal,
	profile: AiProfile,
): boolean {
	if (validateTrade(state, proposal).ok === false) return false;
	const recipient = state.players[proposal.recipientId];
	if (recipient === undefined) return false;

	const worldValue = (index: number): number => {
		const space = getSpace(index);
		if (space.kind === "property" || space.kind === "galaxy") {
			const pairBonus =
				space.kind === "property" && completesPair(state, recipient, index)
					? BONUS[profile].pair
					: 0;
			const galaxyBonus = space.kind === "galaxy" ? BONUS[profile].galaxy : 0;
			return space.price + pairBonus + galaxyBonus;
		}
		return 0;
	};

	let received = proposal.creditsA + proposal.thrusters * THRUSTER_VALUE;
	for (const index of proposal.spacesA) received += worldValue(index);
	let given = proposal.creditsB;
	for (const index of proposal.spacesB) given += worldValue(index);

	if (received < given) return false;
	// A credit demand must keep the recipient above its reserve buffer; pure
	// gifts (creditsB === 0) never fail this gate.
	const postCredits = recipient.credits - proposal.creditsB + proposal.creditsA;
	return proposal.creditsB === 0 || postCredits >= RESERVES[profile].buy;
}

/**
 * The AI's next action. Priority mirrors the engine's turn sequencing:
 * auctions and trade replies outrank the turn loop (their actor is the bidder
 * / recipient, not necessarily the active pilot), then debt owns the turn,
 * then the pending landing prompt, then the pre-roll choice (fuel escape or
 * roll), then End Turn.
 */
export function chooseAiAction(state: GameState, opts: AiOptions): AiDecision {
	const { profile, rng, prompt } = opts;
	if (state.phase !== "playing") return { kind: "end-turn" };

	// Milestone 7: negotiations outrank the turn loop.
	if (state.auction !== null) return auctionDecision(state, state.auction, profile);
	if (state.pendingTrade !== null) {
		return {
			kind: "trade-response",
			accept: evaluateTrade(state, state.pendingTrade, profile),
		};
	}

	const player = activePlayer(state);

	if (state.debt !== null) return debtDecision(state, rng);

	if (prompt !== null) {
		switch (prompt.kind) {
			case "buy":
				return buyDecision(state, prompt, profile);
			case "upgrade":
				return upgradeDecision(state, prompt, profile);
			case "takeover":
				return takeoverDecision(state, prompt, profile);
			case "card":
				return { kind: "continue-card" };
		}
	}

	if (state.dice === null) {
		// Black Hole escape: burn fuel when the profile's headroom allows,
		// otherwise gamble on rolling doubles for a free escape.
		if (player.inBlackHole && player.credits >= FUEL_COST) {
			return player.credits - FUEL_COST >= RESERVES[profile].fuel
				? { kind: "fuel" }
				: { kind: "roll" };
		}
		return { kind: "roll" };
	}

	return { kind: "end-turn" };
}
