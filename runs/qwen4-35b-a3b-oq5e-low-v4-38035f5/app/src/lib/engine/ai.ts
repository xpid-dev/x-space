/**
 * Space Monopoly — Milestone 6 autonomous AI decision engine (docs/7-milestone-ai-opponents.md §2).
 *
 * Pure, deterministic decision logic over the settled GameState: zero Svelte, DOM, or
 * localStorage imports (pinned by the boundary test below). The AI never mutates state
 * and never duplicates formulas — `decideAiAction` returns only actions the existing
 * ./actions.ts transitions can execute, and every valuation reads ./economy helpers.
 *
 * Determinism contract: given the same state, profile, and RNG stream, the same action
 * comes out forever. The injected `Rng` is used *only* for tie-breaks among equally
 * ranked liquidation candidates, so the dice/deck streams stay untouched (mixed
 * Human/AI matches keep byte-identical dice seeds).
 *
 * Black Hole escapes are engine-decided (doubles → kept thrusters → fuel burn → bank
 * auto-pay, priority pinned by game.test.ts); `describeEscapeIntent` is dispatch-log
 * flavor only — the AI never "chooses" an escape method.
 */

import { minNextBid } from "./auction";
import { sectorPair, spaceAt } from "./board";
import { buildCost, computeRent, countGalaxies, isPurchasable } from "./economy";
import { describeTradeRejection } from "./trading";
import type { AuctionState, GameState, Player, Prompt, Rng, TradeOffer } from "./types";
import { BLACK_HOLE_AUTO_ESCAPE_TURNS, FUEL_COST } from "./types";

/** Who commands a seat: a human at the bridge, or an autonomous AI Pilot. */
export type SeatController = "human" | "ai";

/** The two deterministic strategy profiles (docs/7-milestone-ai-opponents.md §1). */
export type AiProfileId = "conservative" | "aggressive";

/** Per-seat configuration carried in the Setup roster and the v2 save payload. */
export interface AiSeatConfig {
	readonly controller: SeatController;
	readonly profile: AiProfileId;
}

/** Legacy v1 saves (and the default) map every seat to a human commander. */
export const HUMAN_SEAT: AiSeatConfig = { controller: "human", profile: "conservative" };

/** Every action `decideAiAction` can return — a strict subset of the engine's
 * transition vocabulary (see ./actions.ts); the view controller maps 1:1. */
export type AiAction =
	| { readonly kind: "roll" }
	| { readonly kind: "end-turn" }
	| { readonly kind: "buy"; readonly spaceIndex: number }
	| { readonly kind: "pass"; readonly spaceIndex: number }
	| { readonly kind: "build"; readonly spaceIndex: number }
	| { readonly kind: "resolve-card" }
	| { readonly kind: "accept-takeover"; readonly spaceIndex: number }
	| { readonly kind: "decline-takeover"; readonly spaceIndex: number }
	| { readonly kind: "pay-debt" }
	| { readonly kind: "sell-upgrade"; readonly spaceIndex: number }
	| { readonly kind: "mortgage"; readonly spaceIndex: number }
	| { readonly kind: "declare-bankruptcy" }
	| { readonly kind: "auction-bid"; readonly amount: number }
	| { readonly kind: "auction-drop" };

/** Value one tradable sector at list price plus the pilot's synergy premium. */

/** Setup-screen copy for the profile picker (single source for labels/tooltips). */
export const AI_PROFILES: readonly {
	readonly id: AiProfileId;
	readonly label: string;
	readonly blurb: string;
}[] = [
	{
		id: "conservative",
		label: "CONSERVATIVE",
		blurb: "Holds a 250+ CR reserve, only seizes pair-completing takeovers, liquidates carefully.",
	},
	{
		id: "aggressive",
		label: "AGGRESSIVE",
		blurb:
			"Claims every affordable sector, garrisons hard, and buys out rivals without hesitation.",
	},
];

/** Risk tuning per profile — the only behavioral difference between the pilots. */
interface ProfileTuning {
	/** Cash the pilot keeps after a claim (aggressive runs the reserves thin). */
	readonly buyReserve: number;
	/** Cash kept after garrisoning; Starbase runs wait for a fatter buffer. */
	readonly buildReserve: number;
	/** Cash kept after a hostile takeover; conservative pilots also need a pair. */
	readonly takeoverReserve: number;
	/** Conservative pilots only accept takeovers that complete a color pair. */
	readonly takeoverPairOnly: boolean;
}

const PROFILE_TUNING: Readonly<Record<AiProfileId, ProfileTuning>> = {
	conservative: {
		buyReserve: 250,
		buildReserve: 450,
		takeoverReserve: 600,
		takeoverPairOnly: true,
	},
	aggressive: { buyReserve: 0, buildReserve: 100, takeoverReserve: 0, takeoverPairOnly: false },
};

function ownsUnmortgaged(state: GameState, index: number, playerId: number): boolean {
	const owned = state.ownership[index];
	return owned !== undefined && owned.ownerId === playerId && !owned.mortgaged;
}

/** True when claiming `index` would complete (or extend toward) the actor's color pair. */
function completesPair(state: GameState, spaceIndex: number, playerId: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") {
		return false;
	}
	const pair = sectorPair(space.sector);
	if (pair === null) {
		return false;
	}
	return pair.some((index) => index !== spaceIndex && ownsUnmortgaged(state, index, playerId));
}

function decideBuy(
	state: GameState,
	actor: Player,
	tuning: ProfileTuning,
	prompt: Extract<Prompt, { kind: "buy" }>,
): AiAction {
	const space = spaceAt(prompt.spaceIndex);
	const pass: AiAction = { kind: "pass", spaceIndex: prompt.spaceIndex };
	// The engine withholds unaffordable buy prompts; stay defensive anyway.
	if (!isPurchasable(space) || actor.credits < space.price) {
		return pass;
	}
	// A pair completion doubles rent forever — worth it even at zero reserve.
	if (completesPair(state, prompt.spaceIndex, actor.id)) {
		return { kind: "buy", spaceIndex: prompt.spaceIndex };
	}
	return actor.credits - space.price >= tuning.buyReserve
		? { kind: "buy", spaceIndex: prompt.spaceIndex }
		: pass;
}

function decideUpgrade(
	actor: Player,
	tuning: ProfileTuning,
	prompt: Extract<Prompt, { kind: "upgrade" }>,
): AiAction {
	const pass: AiAction = { kind: "pass", spaceIndex: prompt.spaceIndex };
	const space = spaceAt(prompt.spaceIndex);
	if (space.kind !== "property") {
		return pass;
	}
	const cost = buildCost(space);
	return actor.credits - cost >= tuning.buildReserve
		? { kind: "build", spaceIndex: prompt.spaceIndex }
		: pass;
}

function decideTakeover(
	state: GameState,
	actor: Player,
	tuning: ProfileTuning,
	prompt: Extract<Prompt, { kind: "takeover" }>,
): AiAction {
	const decline: AiAction = { kind: "decline-takeover", spaceIndex: prompt.spaceIndex };
	if (actor.credits < prompt.price) {
		return decline;
	}
	if (tuning.takeoverPairOnly && !completesPair(state, prompt.spaceIndex, actor.id)) {
		return decline;
	}
	return actor.credits - prompt.price >= tuning.takeoverReserve
		? { kind: "accept-takeover", spaceIndex: prompt.spaceIndex }
		: decline;
}

interface MortgageCandidate {
	readonly action: AiAction;
	/** Higher = mortgage later (pair-mates protect the System Bonus); jitter tie-break. */
	readonly score: number;
}

interface SellCandidate {
	readonly action: AiAction;
	readonly spaceIndex: number;
	/** Lower tier first: decommissioning an Outpost 1 hurts rent least. */
	readonly outposts: number;
}

/** Deterministic liquidation ranking (docs/7-milestone-ai-opponents.md §2): mortgage
 * structure-free tiles first — non-pair, lowest current rent (least rent lost) first,
 * rng tie-broken among equal scores — then decommission upgrades from the lowest tier.
 * The controller re-checks affordability after every step by re-planning. */
export function planLiquidation(state: GameState, rng: Rng): AiAction[] {
	const actor = state.players[state.currentPlayerIndex];
	if (!actor) {
		return [];
	}
	const mortgages: MortgageCandidate[] = [];
	const sells: SellCandidate[] = [];
	for (const [key, owned] of Object.entries(state.ownership)) {
		if (owned.ownerId !== actor.id) {
			continue;
		}
		const index = Number(key);
		const space = spaceAt(index);
		if (owned.outposts > 0) {
			if (space.kind === "property") {
				sells.push({
					action: { kind: "sell-upgrade", spaceIndex: index },
					spaceIndex: index,
					outposts: owned.outposts,
				});
			}
			continue;
		}
		if (owned.mortgaged || !isPurchasable(space)) {
			continue;
		}
		// Pair-mates cost the System Bonus on two tiles when mortgaged — rank last.
		const pair = space.kind === "property" ? sectorPair(space.sector) : null;
		const protectedPair =
			pair?.some((mate) => mate !== index && ownsUnmortgaged(state, mate, actor.id)) ?? false;
		const rentLoss = computeRent(state.ownership, index, state.round);
		// Draw the tie-break jitter now (index order) so the rng stream stays
		// deterministic regardless of sort stability.
		mortgages.push({
			action: { kind: "mortgage", spaceIndex: index },
			score: (protectedPair ? 10_000 : 0) + rentLoss + rng() * 0.5,
		});
	}
	mortgages.sort((a, b) => a.score - b.score);
	sells.sort((a, b) => a.outposts - b.outposts || a.spaceIndex - b.spaceIndex);
	return [...mortgages.map((c) => c.action), ...sells.map((c) => c.action)];
}

function decideLiquidation(
	state: GameState,
	actor: Player,
	prompt: Extract<Prompt, { kind: "liquidation" }>,
	rng: Rng,
): AiAction {
	if (actor.credits >= prompt.debt) {
		return { kind: "pay-debt" };
	}
	const plan = planLiquidation(state, rng);
	return plan[0] ?? { kind: "declare-bankruptcy" };
}

/**
 * The AI Pilot's full decision contract: one action per call, always legal for the
 * current phase. `awaiting-roll` → roll; `awaiting-end` → end-turn; `decision` →
 * resolve the pending prompt. Returns null only when the match is frozen or the
 * seat has no commander — the controller stops driving in that case.
 */
export function decideAiAction(state: GameState, profile: AiProfileId, rng: Rng): AiAction | null {
	if (state.winnerId !== null) {
		return null;
	}
	const actor = state.players[state.currentPlayerIndex];
	if (!actor || actor.bankrupt) {
		return null;
	}
	if (state.phase === "awaiting-roll") {
		return { kind: "roll" };
	}
	if (state.phase === "awaiting-end") {
		return { kind: "end-turn" };
	}
	const prompt = state.prompt;
	if (prompt === null) {
		// Decision phase without a prompt is unreachable (the engine always pairs
		// them); treat it as "nothing to decide" rather than guessing.
		return null;
	}
	const tuning = PROFILE_TUNING[profile];
	switch (prompt.kind) {
		case "buy":
			return decideBuy(state, actor, tuning, prompt);
		case "upgrade":
			return decideUpgrade(actor, tuning, prompt);
		case "takeover":
			return decideTakeover(state, actor, tuning, prompt);
		case "draw":
			return { kind: "resolve-card" };
		case "liquidation":
			return decideLiquidation(state, actor, prompt, rng);
		case "auction":
			// Auctions are driven by decideAiAuction (any solvent seat may act, not
			// just the landing commander) — the view controller routes them there.
			return null;
	}
}

/**
 * Dispatch-log flavor for a trapped AI Pilot — the escape *mechanism* is decided by
 * the engine (movement.ts priority: doubles → kept thrusters → fuel → bank auto-pay);
 * this only narrates what will happen, never chooses it.
 */
export function describeEscapeIntent(state: GameState, profile: AiProfileId): string {
	const actor = state.players[state.currentPlayerIndex];
	if (!actor?.inBlackHole) {
		return `${actor?.name ?? "The commander"} is clear of the Event Horizon.`;
	}
	const bold = profile === "aggressive";
	if (actor.hand.length > 0) {
		return `${actor.name} breaks the Event Horizon free on a kept Escape Thrusters card.`;
	}
	if (actor.blackHoleTurns >= BLACK_HOLE_AUTO_ESCAPE_TURNS - 1) {
		return `${actor.name} rides out the lock — the bank auto-pays the final fuel burn.`;
	}
	if (actor.credits >= FUEL_COST) {
		return bold
			? `${actor.name} burns ${FUEL_COST} CR thruster fuel without hesitation.`
			: `${actor.name} burns ${FUEL_COST} CR thruster fuel as a last resort.`;
	}
	return `${actor.name} holds at the Event Horizon, waiting for doubles.`;
}

// ——— M7: Orbital Auction bidding & trade valuation (docs/8-milestone-trading-auctions.md) ———

/** Strategic worth of a sector to a pilot: list price + pair-completion premium
 * (50%) + galaxy synergy (25 CR per galaxy already held — rent scales with count). */
function sectorWorth(state: GameState, spaceIndex: number, actor: Player): number {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) {
		return 0;
	}
	let worth = space.price;
	if (space.kind === "property") {
		const pair = sectorPair(space.sector);
		const pairMate = pair?.some(
			(index) => index !== spaceIndex && ownsUnmortgaged(state, index, actor.id),
		);
		if (pairMate) {
			worth += Math.floor(space.price / 2);
		}
	} else {
		worth += countGalaxies(state.ownership, actor.id) * 25;
	}
	return worth;
}

/**
 * The AI Pilot's deterministic auction decision (M7 §1): value the sector, cap the
 * chase at `credits − profile reserve` (never overbidding cash), bid the minimum
 * legal increment while under the cap, and drop out the moment the next raise
 * would cross it. Pure — the same state + profile always yields the same action.
 */
export function decideAiAuction(state: GameState, profile: AiProfileId): AiAction | null {
	const auction: AuctionState | null = state.auction;
	if (state.winnerId !== null || auction === null) {
		return null;
	}
	const actor = state.players.find((player) => player.id === auction.toActId);
	if (!actor || actor.bankrupt || !auction.activeBidders.includes(actor.id)) {
		return null;
	}
	const tuning = PROFILE_TUNING[profile];
	const minimum = minNextBid(auction);
	const worth = sectorWorth(state, auction.spaceIndex, actor);
	// Conservative pilots keep their claim reserve; aggressive pilots run it thin.
	const cap = Math.min(actor.credits, worth - (profile === "conservative" ? tuning.buyReserve : 0));
	if (minimum > cap) {
		return { kind: "auction-drop" };
	}
	return { kind: "auction-bid", amount: minimum };
}

/**
 * The AI Pilot's deterministic trade verdict (M7 §2): receives-side value vs
 * given-side value, both at list price + synergies, with Escape Thrusters priced
 * at 60 CR (they save a 50 CR fuel burn and a trapped turn). AI seats never
 * *initiate* trades — this only answers proposals aimed at them. Conservative
 * pilots demand a surplus; aggressive pilots accept fair-or-better. Never throws:
 * any malformed offer reads as "decline".
 */
export function evaluateTrade(
	state: GameState,
	offer: TradeOffer,
	profile: AiProfileId,
): "accept" | "decline" {
	try {
		if (describeTradeRejection(state, offer) !== null) {
			return "decline";
		}
		const recipient = state.players.find((player) => player.id === offer.toId);
		if (!recipient) {
			return "decline";
		}
		const THRUSTER_WORTH = 60;
		let received = offer.from.credits + offer.from.thrusters * THRUSTER_WORTH;
		for (const index of offer.from.spaceIndices) {
			received += sectorWorth(state, index, recipient);
		}
		let given = offer.to.credits + offer.to.thrusters * THRUSTER_WORTH;
		for (const index of offer.to.spaceIndices) {
			given += sectorWorth(state, index, recipient);
		}
		const net = received - given;
		// Conservative pilots only trade up (a surplus premium covers their reserve);
		// aggressive pilots take anything at or above fair value.
		const threshold = profile === "conservative" ? 100 : 0;
		return net >= threshold ? "accept" : "decline";
	} catch {
		return "decline";
	}
}
