import { describe, expect, it } from "vitest";
import {
	aiActorId,
	chooseAiAction,
	evaluateTrade,
	normalizeSeatConfig,
	THRUSTER_VALUE,
} from "./ai";
import aiSource from "./ai.ts?raw";
import { createGame } from "./game";
import type { AuctionState, GameState, LandingPrompt, PlayerCount, TradeProposal } from "./types";

/**
 * Milestone 6 — the pure AI Pilot brain. Every decision point is pinned per
 * profile, the two profiles must diverge on identical states, and the module
 * must stay pure (no Svelte, DOM, or localStorage — enforced by a source-level
 * boundary check at the bottom of this file).
 */

/** Deterministic tie-break rng (mid-bucket for any 2-way pick). */
const rng: () => number = () => 0.5;

/** A fresh 2-player match, all defaults. */
function base(): GameState {
	return createGame(2, { dealRng: rng });
}

/** Patches the active player (currentPlayerIndex) immutably. */
function withActive(state: GameState, patch: Partial<GameState["players"][number]>): GameState {
	const idx = state.currentPlayerIndex;
	return {
		...state,
		players: state.players.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
	};
}

/** Sets ownership for the active player without touching anyone else. */
function own(state: GameState, index: number, upgrades: 0 | 1 | 2 | 3 | "starbase" = 0): GameState {
	const id = state.currentPlayerIndex;
	return {
		...state,
		ownership: { ...state.ownership, [index]: { ownerId: id, upgrades, mortgaged: false } },
	};
}

function decide(
	state: GameState,
	profile: "conservative" | "aggressive",
	prompt: LandingPrompt | null = null,
) {
	return chooseAiAction(state, { profile, rng, prompt });
}

describe("AI — turn sequencing", () => {
	it("rolls on a fresh turn and ends a rolled turn", () => {
		const s = base();
		expect(decide(s, "conservative")).toEqual({ kind: "roll" });
		expect(decide({ ...s, dice: [3, 4] }, "conservative")).toEqual({ kind: "end-turn" });
		expect(decide({ ...s, dice: [3, 4] }, "aggressive")).toEqual({ kind: "end-turn" });
	});

	it("never acts once the match is decided", () => {
		const s = {
			...base(),
			phase: "victory" as const,
			winnerId: 0,
			victoryBy: "elimination" as const,
		};
		expect(decide(s, "aggressive")).toEqual({ kind: "end-turn" });
	});

	it("continues a drawn card under both profiles", () => {
		const card: LandingPrompt = { kind: "card", deck: "anomaly", cardId: "gravity-surge" };
		expect(decide(base(), "conservative", card)).toEqual({ kind: "continue-card" });
		expect(decide(base(), "aggressive", card)).toEqual({ kind: "continue-card" });
	});
});

describe("AI — Buy / Pass", () => {
	// Mercury = idx 1, price 60 (inner-rock pair with Venus = idx 2, price 80).
	const buyMercury: LandingPrompt = { kind: "buy", spaceIndex: 1 };

	it("passes when the price is unaffordable, regardless of profile", () => {
		const broke = withActive(base(), { credits: 50 });
		expect(decide(broke, "conservative", buyMercury)).toEqual({ kind: "pass" });
		expect(decide(broke, "aggressive", buyMercury)).toEqual({ kind: "pass" });
	});

	it("diverges on the same state: the reserve decides buy vs pass", () => {
		// 250 CR − 60 = 190 left: below the Conservative's 200 reserve (pass),
		// above the Aggressive's 60 (buy).
		const thin = withActive(base(), { credits: 250 });
		expect(decide(thin, "conservative", buyMercury)).toEqual({ kind: "pass" });
		expect(decide(thin, "aggressive", buyMercury)).toEqual({ kind: "buy" });
		// 300 CR − 60 = 240 left clears both reserves.
		const flush = withActive(base(), { credits: 300 });
		expect(decide(flush, "conservative", buyMercury)).toEqual({ kind: "buy" });
		expect(decide(flush, "aggressive", buyMercury)).toEqual({ kind: "buy" });
	});

	it("a color-pair completion lowers the Conservative's effective reserve", () => {
		// Owns Venus already: Mercury completes the inner-rock pair (+80 bonus).
		const s = own(withActive(base(), { credits: 250 }), 2);
		expect(decide(s, "conservative", buyMercury)).toEqual({ kind: "buy" });
		// Same state without the pair half stays a pass for the Conservative.
		expect(decide(withActive(base(), { credits: 250 }), "conservative", buyMercury)).toEqual({
			kind: "pass",
		});
	});

	it("weighs galaxies: the Aggressive buys, the Conservative waits", () => {
		// Andromeda = idx 3, price 200. 350 − 200 = 150 left.
		const s = withActive(base(), { credits: 350 });
		const buyGalaxy: LandingPrompt = { kind: "buy", spaceIndex: 3 };
		expect(decide(s, "conservative", buyGalaxy)).toEqual({ kind: "pass" });
		expect(decide(s, "aggressive", buyGalaxy)).toEqual({ kind: "buy" });
	});
});

describe("AI — Upgrades", () => {
	// Jupiter = idx 12, price 180 → upgrade cost 90.
	const upgradeJupiter: LandingPrompt = { kind: "upgrade", spaceIndex: 12 };

	it("builds only while the post-build buffer stays safe for the profile", () => {
		// 200 − 90 = 110 left: below the Conservative's 250, above the 80.
		const s = own(withActive(base(), { credits: 200 }), 12);
		expect(decide(s, "conservative", upgradeJupiter)).toEqual({ kind: "decline-upgrade" });
		expect(decide(s, "aggressive", upgradeJupiter)).toEqual({ kind: "upgrade" });
		// A wide buffer builds under both profiles.
		const rich = own(withActive(base(), { credits: 600 }), 12);
		expect(decide(rich, "conservative", upgradeJupiter)).toEqual({ kind: "upgrade" });
		expect(decide(rich, "aggressive", upgradeJupiter)).toEqual({ kind: "upgrade" });
	});
});

describe("AI — Black Hole escape", () => {
	it("diverges: the Conservative burns fuel, the Aggressive gambles on doubles", () => {
		// Trapped with 300 CR: 300 − 50 = 250 headroom ≥ 100 (Conservative pays),
		// but < 600 (Aggressive only pays when flush).
		const trapped = withActive(base(), { inBlackHole: true, credits: 300 });
		expect(decide(trapped, "conservative")).toEqual({ kind: "fuel" });
		expect(decide(trapped, "aggressive")).toEqual({ kind: "roll" });
	});

	it("the Aggressive burns fuel only when absolutely flush", () => {
		const flush = withActive(base(), { inBlackHole: true, credits: 700 });
		expect(decide(flush, "aggressive")).toEqual({ kind: "fuel" });
	});

	it("nobody burns fuel they cannot afford", () => {
		const broke = withActive(base(), { inBlackHole: true, credits: 40 });
		expect(decide(broke, "conservative")).toEqual({ kind: "roll" });
		expect(decide(broke, "aggressive")).toEqual({ kind: "roll" });
	});
});

describe("AI — Hostile Takeover", () => {
	// A synthetic 300 CR offer (the decision reads the prompt, not the board).
	const offer: LandingPrompt = { kind: "takeover", spaceIndex: 22, price: 300, ownerId: 1 };

	it("a pair completion is seized under both profiles", () => {
		// Owns Eris (idx 23): seizing Pluto (idx 22) completes the Kuiper pair.
		const s = own(withActive(base(), { credits: 500 }), 23);
		expect(decide(s, "conservative", offer)).toEqual({ kind: "takeover", accept: true });
		expect(decide(s, "aggressive", offer)).toEqual({ kind: "takeover", accept: true });
	});

	it("otherwise the post-buyout buffer decides: 500 − 300 = 200 left", () => {
		const s = withActive(base(), { credits: 500 });
		expect(decide(s, "conservative", offer)).toEqual({ kind: "takeover", accept: false });
		expect(decide(s, "aggressive", offer)).toEqual({ kind: "takeover", accept: true });
	});
});

describe("AI — Liquidation", () => {
	it("settles the moment credits cover the debt", () => {
		const s = withActive(base(), { credits: 500 });
		const withDebt = { ...s, debt: { amount: 100, creditorId: null } };
		expect(decide(withDebt, "conservative")).toEqual({ kind: "settle" });
		expect(decide(withDebt, "aggressive")).toEqual({ kind: "settle" });
	});

	it("sells the lowest-refund upgrade tier before mortgaging anything", () => {
		// Mercury (60) built to 1 Outpost: refund 15 — the cheapest tier on the board.
		const s = own(withActive(base(), { credits: 100 }), 1, 1);
		const withDebt = { ...s, debt: { amount: 300, creditorId: null } };
		expect(decide(withDebt, "conservative")).toEqual({ kind: "sell-upgrade", index: 1 });
	});

	it("mortgages the cheapest upgrade-free world, protecting owned color pairs", () => {
		// Owns the Mercury+Venus pair (30/40 mortgage each, +1000 pair penalty)
		// and Ceres (140, single, 70 mortgage). Ceres is the only safe target.
		let s = own(withActive(base(), { credits: 50 }), 1);
		s = own(s, 2);
		s = own(s, 8);
		const withDebt = { ...s, debt: { amount: 200, creditorId: 1 } };
		expect(decide(withDebt, "conservative")).toEqual({ kind: "mortgage", index: 8 });
	});

	it("declares bankruptcy only when nothing can be raised", () => {
		const s = withActive(base(), { credits: 0 });
		const withDebt = { ...s, debt: { amount: 200, creditorId: null } };
		expect(decide(withDebt, "conservative")).toEqual({ kind: "bankrupt" });
		expect(decide(withDebt, "aggressive")).toEqual({ kind: "bankrupt" });
	});

	it("liquidation is a terminating sequence: sell, then mortgage, then settle", () => {
		// Mercury at 3 Outposts (refund 15 per tier) + a 60 CR debt, 0 credits.
		let s = own(withActive(base(), { credits: 0 }), 1, 3);
		const withDebt = { ...s, debt: { amount: 60, creditorId: null } };
		expect(decide(withDebt, "aggressive")).toEqual({ kind: "sell-upgrade", index: 1 });
		// Simulate the sale: 15 CR back, tier down to 2.
		s = {
			...s,
			ownership: { ...s.ownership, 1: { ownerId: 0, upgrades: 2, mortgaged: false } },
			players: s.players.map((p) => (p.id === 0 ? { ...p, credits: 15 } : p)),
		};
		expect(decide({ ...s, debt: withDebt.debt }, "aggressive")).toEqual({
			kind: "sell-upgrade",
			index: 1,
		});
		// After everything is exhausted, bankruptcy is the only exit.
		const empty = { ...s, ownership: {}, players: s.players.map((p) => ({ ...p, credits: 0 })) };
		expect(decide({ ...empty, debt: withDebt.debt }, "aggressive")).toEqual({ kind: "bankrupt" });
	});

	it("breaks equal-value mortgage ties with the injected rng (deterministically)", () => {
		// Whirlpool (10) and Sombrero (17) are both galaxies at 200 CR → 100 mortgage.
		let s = own(withActive(base(), { credits: 0 }), 10);
		s = own(s, 17);
		const withDebt = { ...s, debt: { amount: 50, creditorId: null } };
		const first = decide(withDebt, "conservative");
		const second = decide(withDebt, "conservative");
		expect(first).toEqual(second); // same rng → same pick
		expect(first.kind).toBe("mortgage");
		expect([10, 17]).toContain((first as { index: number }).index);
	});
});

describe("AI — determinism & purity", () => {
	it("the same state and rng always yield the same decision", () => {
		const s = own(withActive(base(), { credits: 250 }), 2);
		const prompt: LandingPrompt = { kind: "buy", spaceIndex: 1 };
		for (let i = 0; i < 25; i++) {
			expect(decide(s, "conservative", prompt)).toEqual(decide(s, "conservative", prompt));
		}
	});

	it("ai.ts imports nothing from Svelte, the DOM, or localStorage", () => {
		// Strip comments so prose about purity cannot trip the scan itself.
		const source = aiSource.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
		const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1] as string);
		for (const spec of imports) {
			expect(
				spec.startsWith("svelte") || spec.includes("dom") || spec.includes("localStorage"),
			).toBe(false);
		}
		expect(source).not.toMatch(/Math\.random/);
		expect(source).not.toMatch(/document|window|localStorage|setTimeout/);
	});
});

describe("AI — Orbital Auctions (Milestone 7)", () => {
	/** Mars = idx 5, price 100 → opening bid 10. */
	const MARS = 5;

	function auctionState(overrides: Partial<AuctionState> = {}): GameState {
		const state = base();
		const auction: AuctionState = {
			spaceIndex: MARS,
			listPrice: 100,
			minBid: 10,
			increment: 10,
			highBid: 0,
			highBidderId: null,
			eligible: [0, 1],
			pointer: 0,
			...overrides,
		};
		return { ...state, auction };
	}

	function patch(
		state: GameState,
		id: number,
		patchObj: Partial<GameState["players"][number]>,
	): GameState {
		return {
			...state,
			players: state.players.map((p) => (p.id === id ? { ...p, ...patchObj } : p)),
		};
	}

	it("aiActorId names the bidder, the recipient, or the active pilot", () => {
		const plain = base();
		expect(aiActorId(plain)).toBe(0);
		const auction = auctionState({ eligible: [1, 2], pointer: 1 });
		expect(aiActorId(auction)).toBe(2);
		const trade: TradeProposal = {
			proposerId: 0,
			recipientId: 1,
			creditsA: 10,
			creditsB: 0,
			spacesA: [],
			spacesB: [],
			thrusters: 0,
		};
		expect(aiActorId({ ...plain, pendingTrade: trade })).toBe(1);
	});

	it("auction decisions outrank the turn loop", () => {
		// An auction in flight owns the decision even with dice rolled.
		const state = { ...auctionState(), dice: [3, 4] as const };
		expect(decide(state, "conservative")).toEqual({ kind: "auction-bid" });
	});

	it("conservative pilots bid only with reserve headroom; aggressive digs deeper", () => {
		// Mars opens at 10. Conservative buy reserve = 200, aggressive = 60.
		const rich = auctionState();
		expect(decide(rich, "conservative")).toEqual({ kind: "auction-bid" });
		expect(decide(rich, "aggressive")).toEqual({ kind: "auction-bid" });

		// 100 CR: conservative ceiling −100 → drops; aggressive ceiling 40 → bids.
		const thin = patch(auctionState(), 0, { credits: 100 });
		expect(decide(thin, "conservative")).toEqual({ kind: "auction-drop" });
		expect(decide(thin, "aggressive")).toEqual({ kind: "auction-bid" });

		// 65 CR: aggressive ceiling 5 < 10 → drops too.
		const broke = patch(auctionState(), 0, { credits: 65 });
		expect(decide(broke, "aggressive")).toEqual({ kind: "auction-drop" });
	});

	it("an AI pilot never bids past its credits (ceiling ≤ credits)", () => {
		// Exactly nextBid + aggressive reserve (60) → bids; one CR less → drops.
		const flush = patch(auctionState(), 0, { credits: 70 });
		expect(decide(flush, "aggressive")).toEqual({ kind: "auction-bid" });
		const short = patch(auctionState(), 0, { credits: 69 });
		expect(decide(short, "aggressive")).toEqual({ kind: "auction-drop" });
		// Even a flush pilot drops when the next bid exceeds credits.
		const over = patch(auctionState({ highBid: 100, highBidderId: 1 }), 0, { credits: 105 });
		// nextBid = 110 > 105 credits → must drop whatever the profile.
		expect(decide(over, "aggressive")).toEqual({ kind: "auction-drop" });
		expect(decide(over, "conservative")).toEqual({ kind: "auction-drop" });
	});

	it("pair completion raises the ceiling (System Bonus appetite)", () => {
		// Bidder owns Phobos (6); Mars (5) completes the red-frontier pair. With
		// highBid 100 the next bid is 110. Conservative reserve = 200, pair bonus
		// = 80: without the pair the ceiling is min(100, 310−200) = 100 < 110 →
		// drop; with the pair it is min(100+80, 110) = 110 ≥ 110 → bid.
		const auction = auctionState({ highBid: 100, highBidderId: 1 });
		const owning: GameState = {
			...patch(auction, 0, { credits: 310 }),
			ownership: { ...base().ownership, 6: { ownerId: 0, upgrades: 0, mortgaged: false } },
		};
		expect(decide(owning, "conservative")).toEqual({ kind: "auction-bid" });
		const plain = patch(auction, 0, { credits: 310 });
		expect(decide(plain, "conservative")).toEqual({ kind: "auction-drop" });
	});
});

describe("AI — trade valuation (Milestone 7)", () => {
	function tradeProposal(overrides: Partial<TradeProposal> = {}): TradeProposal {
		return {
			proposerId: 0,
			recipientId: 1,
			creditsA: 0,
			creditsB: 0,
			spacesA: [],
			spacesB: [],
			thrusters: 0,
			...overrides,
		};
	}

	function patch(
		state: GameState,
		id: number,
		patchObj: Partial<GameState["players"][number]>,
	): GameState {
		return {
			...state,
			players: state.players.map((p) => (p.id === id ? { ...p, ...patchObj } : p)),
		};
	}

	it("pure gifts are accepted under both profiles", () => {
		const state = base();
		expect(evaluateTrade(state, tradeProposal({ creditsA: 300 }), "conservative")).toBe(true);
		expect(evaluateTrade(state, tradeProposal({ creditsA: 300 }), "aggressive")).toBe(true);
		// A thruster is worth its fuel bill (50 CR) — a gift of one is fair.
		const withThruster = patch(state, 0, { keptCards: ["escape-thrusters-a"] });
		expect(evaluateTrade(withThruster, tradeProposal({ thrusters: 1 }), "conservative")).toBe(true);
		expect(THRUSTER_VALUE).toBe(50);
	});

	it("lopsided demands are rejected", () => {
		const state = base();
		// "Give me 1000 CR for nothing" — nothing offered.
		expect(evaluateTrade(state, tradeProposal({ creditsB: 1000 }), "aggressive")).toBe(false);
		// A 100 CR world asked at 500 CR is lopsided even for the Aggressive.
		const offering: GameState = {
			...state,
			ownership: { ...state.ownership, 5: { ownerId: 0, upgrades: 0, mortgaged: false } },
		};
		expect(
			evaluateTrade(offering, tradeProposal({ spacesA: [5], creditsB: 500 }), "aggressive"),
		).toBe(false);
		// …but the same world at 50 CR is fair.
		expect(
			evaluateTrade(offering, tradeProposal({ spacesA: [5], creditsB: 50 }), "conservative"),
		).toBe(true);
	});

	it("a credit demand must keep the recipient above its reserve", () => {
		// Recipient holds 100 CR (below the Conservative 200-CR buy reserve) and
		// is asked to co-fund a balanced 40/40 credit swap: postCredits stays 100,
		// which Conservative rejects (100 < 200) while Aggressive accepts (≥ 60).
		const poor = patch(base(), 1, { credits: 100 });
		const deal = tradeProposal({ creditsA: 40, creditsB: 40 });
		expect(evaluateTrade(poor, deal, "conservative")).toBe(false);
		expect(evaluateTrade(poor, deal, "aggressive")).toBe(true);
		// Pure gifts never fail the reserve gate, even below it.
		expect(evaluateTrade(poor, tradeProposal({ creditsA: 10 }), "conservative")).toBe(true);
	});

	it("worlds the recipient gives up count against the deal", () => {
		// P1 owns Phobos (120). P0 offers 200 CR for it → fair (200 ≥ 120).
		// P0 offering only 60 CR → lopsided.
		const state: GameState = {
			...base(),
			ownership: { ...base().ownership, 6: { ownerId: 1, upgrades: 0, mortgaged: false } },
		};
		const deal = tradeProposal({ creditsA: 200, spacesB: [6] });
		expect(evaluateTrade(state, deal, "conservative")).toBe(true);
		expect(
			evaluateTrade(state, tradeProposal({ creditsA: 60, spacesB: [6] }), "conservative"),
		).toBe(false);
	});

	it("invalid or self-directed proposals never evaluate true", () => {
		const state = base();
		expect(
			evaluateTrade(state, tradeProposal({ proposerId: 1, recipientId: 1 }), "aggressive"),
		).toBe(false);
		expect(evaluateTrade(state, tradeProposal({ creditsA: 99999 }), "aggressive")).toBe(false);
		expect(evaluateTrade(state, tradeProposal(), "aggressive")).toBe(false);
	});

	it("chooseAiAction answers a pending trade with a trade-response", () => {
		const state = { ...base(), pendingTrade: tradeProposal({ creditsA: 300 }) };
		expect(decide(state, "conservative")).toEqual({ kind: "trade-response", accept: true });
		const lopsided = { ...base(), pendingTrade: tradeProposal({ creditsB: 1000 }) };
		expect(decide(lopsided, "aggressive")).toEqual({ kind: "trade-response", accept: false });
	});
});

describe("AI — normalizeSeatConfig", () => {
	it("defaults every missing seat to Human / Conservative", () => {
		expect(normalizeSeatConfig(undefined, undefined, 3)).toEqual({
			controllers: ["human", "human", "human"],
			aiProfiles: ["conservative", "conservative", "conservative"],
		});
		expect(normalizeSeatConfig(["ai"], undefined, 2)).toEqual({
			controllers: ["ai", "human"],
			aiProfiles: ["conservative", "conservative"],
		});
	});

	it("repairs unrecognized values and truncates to the crew size", () => {
		const result = normalizeSeatConfig(
			["ai", "nonsense" as unknown as "ai", "human", "ai"],
			["aggressive", "weird" as unknown as "aggressive"],
			3,
		);
		expect(result.controllers).toEqual(["ai", "human", "human"]);
		expect(result.aiProfiles).toEqual(["aggressive", "conservative", "conservative"]);
	});

	it("is deterministic for every player count", () => {
		for (const count of [2, 3, 4] as PlayerCount[]) {
			expect(normalizeSeatConfig(undefined, undefined, count).controllers).toHaveLength(count);
		}
	});
});
