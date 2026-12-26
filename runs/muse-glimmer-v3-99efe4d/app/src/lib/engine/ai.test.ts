import { describe, expect, it } from "vitest";
import { type AiContext, chooseAiAction, scoreBuy } from "./ai";
import { createGame } from "./game";
import { aiProfileById } from "./setup";
import type { GameState, Player } from "./types";

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function withPlayers(state: GameState, patches: Partial<Player>[]): GameState {
	return { ...state, players: state.players.map((p, i) => ({ ...p, ...(patches[i] ?? {}) })) };
}

/** AI seat 0 with a given profile/credits/position, second seat human. */
function aiState(
	profile: "conservative" | "aggressive",
	credits: number,
	position = 0,
	properties: GameState["properties"] = {},
	extra: Partial<Player> = {},
): GameState {
	const base = createGame(2, undefined, {
		players: [
			{ name: "Bot", color: "#22d3ee", icon: "rocket", controller: "ai", aiProfile: profile },
			{ name: "Human", color: "#f472b6", icon: "satellite", controller: "human", aiProfile: null },
		],
	});
	return { ...withPlayers(base, [{ credits, position, ...extra }, {}]), properties };
}

const zeroRng = () => 0;
const oneRng = () => 1;

describe("chooseAiAction: buy/pass", () => {
	it("buys when the post-buy reserve is safe", () => {
		const state = aiState("conservative", 1500, 1);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "buy", spaceIndex: 1, price: 60 } },
				zeroRng,
			),
		).toEqual({ kind: "buy" });
	});

	it("passes when buying would breach the reserve, outside the borderline band", () => {
		const state = aiState("conservative", 200, 1);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "buy", spaceIndex: 1, price: 60 } },
				zeroRng,
			),
		).toEqual({ kind: "pass" });
	});

	it("diverges by profile on the same state", () => {
		const landing = {
			kind: "landing",
			landing: { kind: "buy", spaceIndex: 1, price: 60 },
		} as AiContext;
		// ¢120 − ¢60 = ¢60 post: below Conservative's ¢300 reserve, above Aggressive's ¢100? No — ¢60 < ¢100 too.
		// Use ¢160: post ¢100 → Aggressive buys exactly at reserve, Conservative passes.
		expect(chooseAiAction(aiState("conservative", 160, 1), landing, zeroRng)).toEqual({
			kind: "pass",
		});
		expect(chooseAiAction(aiState("aggressive", 160, 1), landing, zeroRng)).toEqual({
			kind: "buy",
		});
	});

	it("uses the injected RNG only inside the borderline band", () => {
		const landing = {
			kind: "landing",
			landing: { kind: "buy", spaceIndex: 1, price: 60 },
		} as AiContext;
		// Conservative reserve 300, band ±25: post 280 (credits 340) is borderline.
		const state = aiState("conservative", 340, 1);
		expect(chooseAiAction(state, landing, zeroRng)).toEqual({ kind: "buy" });
		expect(chooseAiAction(state, landing, oneRng)).toEqual({ kind: "pass" });
		// Post 250 (credits 310) is outside the band: RNG must not matter.
		const far = aiState("conservative", 310, 1);
		expect(chooseAiAction(far, landing, zeroRng)).toEqual({ kind: "pass" });
		expect(chooseAiAction(far, landing, oneRng)).toEqual({ kind: "pass" });
	});

	it("buys a pair completion on a thinner reserve", () => {
		// Partner Venus (2) owned; landing on Mercury (1) completes the pair.
		const state = aiState("conservative", 160, 1, { 2: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "buy", spaceIndex: 1, price: 60 } },
				oneRng,
			),
		).toEqual({ kind: "buy" });
	});

	it("passes when it cannot afford the price at all", () => {
		const state = aiState("aggressive", 30, 1);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "buy", spaceIndex: 1, price: 60 } },
				zeroRng,
			),
		).toEqual({ kind: "pass" });
	});

	it("scores pair completions and Galaxies above singletons", () => {
		const withPartner = aiState("aggressive", 1500, 1, {
			2: { ownerId: 0, tier: 0, mortgaged: false },
		});
		expect(scoreBuy(withPartner, 0, 1)).toBeGreaterThan(
			scoreBuy(aiState("aggressive", 1500, 1), 0, 1),
		);
		const galaxyState = aiState("aggressive", 1500, 3, { 3: undefined as never });
		delete (galaxyState.properties as Record<string, unknown>)["3"];
		expect(scoreBuy(galaxyState, 0, 3)).toBeGreaterThan(0);
	});
});

describe("chooseAiAction: upgrades", () => {
	it("builds when the post-build buffer stays safe, skips when thin", () => {
		const rich = aiState("conservative", 1500, 5, { 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(
			chooseAiAction(
				rich,
				{ kind: "landing", landing: { kind: "upgrade", spaceIndex: 5, nextTier: 1, cost: 50 } },
				zeroRng,
			),
		).toEqual({ kind: "build" });
		const poor = aiState("conservative", 260, 5, { 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(
			chooseAiAction(
				poor,
				{ kind: "landing", landing: { kind: "upgrade", spaceIndex: 5, nextTier: 1, cost: 50 } },
				zeroRng,
			),
		).toEqual({ kind: "skip-upgrade" });
	});

	it("diverges on upgrades by profile", () => {
		const ctx = {
			kind: "landing",
			landing: { kind: "upgrade", spaceIndex: 5, nextTier: 1, cost: 50 },
		} as AiContext;
		expect(chooseAiAction(aiState("conservative", 200, 5), ctx, zeroRng)).toEqual({
			kind: "skip-upgrade",
		});
		expect(chooseAiAction(aiState("aggressive", 200, 5), ctx, zeroRng)).toEqual({ kind: "build" });
	});

	it("skips locked Starbases", () => {
		const state = aiState("aggressive", 5000, 5);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "upgrade-locked", spaceIndex: 5, cost: 100 } },
				zeroRng,
			),
		).toEqual({ kind: "skip-upgrade" });
	});
});

describe("chooseAiAction: Black Hole escape", () => {
	it("aggressive pays fuel at once when affordable; conservative waits for a failed roll", () => {
		const trapped = { inBlackHole: true, blackHoleTurns: 0 } as Partial<Player>;
		expect(
			chooseAiAction(aiState("aggressive", 500, 14, {}, trapped), { kind: "trapped" }, zeroRng),
		).toEqual({
			kind: "pay-fuel",
		});
		expect(
			chooseAiAction(aiState("conservative", 200, 14, {}, trapped), { kind: "trapped" }, zeroRng),
		).toEqual({
			kind: "roll",
		});
	});

	it("conservative pays fuel after a failed roll or with a fat treasury", () => {
		expect(
			chooseAiAction(
				aiState("conservative", 500, 14, {}, { inBlackHole: true, blackHoleTurns: 1 }),
				{ kind: "trapped" },
				zeroRng,
			),
		).toEqual({ kind: "pay-fuel" });
		expect(
			chooseAiAction(
				aiState("conservative", 400, 14, {}, { inBlackHole: true, blackHoleTurns: 0 }),
				{ kind: "trapped" },
				zeroRng,
			),
		).toEqual({ kind: "pay-fuel" });
	});

	it("rolls when it cannot afford fuel", () => {
		expect(
			chooseAiAction(
				aiState("aggressive", 40, 14, {}, { inBlackHole: true, blackHoleTurns: 2 }),
				{ kind: "trapped" },
				zeroRng,
			),
		).toEqual({ kind: "roll" });
	});
});

describe("chooseAiAction: takeover", () => {
	it("takes over when the reserve survives, declines when thin", () => {
		const state = aiState("aggressive", 1500, 5);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "takeover", spaceIndex: 5, ownerId: 1, price: 200 } },
				zeroRng,
			),
		).toEqual({ kind: "takeover" });
		const poor = aiState("conservative", 400, 5);
		expect(
			chooseAiAction(
				poor,
				{ kind: "landing", landing: { kind: "takeover", spaceIndex: 5, ownerId: 1, price: 200 } },
				zeroRng,
			),
		).toEqual({ kind: "decline-takeover" });
	});
});

describe("chooseAiAction: debt and liquidation", () => {
	const debt: AiContext = { kind: "debt", spaceIndex: 5, ownerId: 1, amount: 100 };

	it("pays debt directly when affordable", () => {
		expect(chooseAiAction(aiState("aggressive", 150), debt, zeroRng)).toEqual({ kind: "pay-debt" });
	});

	it("sells the lowest-tier development first", () => {
		const state = aiState("aggressive", 10, 5, {
			5: { ownerId: 0, tier: 3, mortgaged: false },
			1: { ownerId: 0, tier: 1, mortgaged: false },
		});
		expect(chooseAiAction(state, debt, zeroRng)).toEqual({
			kind: "liquidate",
			spaceIndex: 1,
			action: "sell",
		});
	});

	it("mortgages non-pair, non-Galaxy cheapest first", () => {
		const state = aiState("aggressive", 10, 5, {
			5: { ownerId: 0, tier: 0, mortgaged: false },
			1: { ownerId: 0, tier: 0, mortgaged: false },
			2: { ownerId: 0, tier: 0, mortgaged: false },
		});
		// 1 and 2 form a pair (protected); 5 is cheapest unprotected.
		expect(chooseAiAction(state, debt, zeroRng)).toEqual({
			kind: "liquidate",
			spaceIndex: 5,
			action: "mortgage",
		});
	});

	it("falls back to mortgaging protected holdings before bankruptcy", () => {
		const state = aiState("aggressive", 10, 5, {
			1: { ownerId: 0, tier: 0, mortgaged: false },
			2: { ownerId: 0, tier: 0, mortgaged: false },
		});
		expect(chooseAiAction(state, debt, zeroRng)).toEqual({
			kind: "liquidate",
			spaceIndex: 1,
			action: "mortgage",
		});
	});

	it("declares bankruptcy only when nothing can be liquidated", () => {
		expect(chooseAiAction(aiState("aggressive", 10, 5), debt, zeroRng)).toEqual({
			kind: "bankrupt",
		});
	});

	it("handles unaffordable rent landings as debt", () => {
		const state = aiState("aggressive", 10, 5);
		expect(
			chooseAiAction(
				state,
				{ kind: "landing", landing: { kind: "rent", spaceIndex: 5, ownerId: 1, amount: 100 } },
				zeroRng,
			),
		).toEqual({ kind: "bankrupt" });
	});
});

describe("chooseAiAction: cards, idle, purity", () => {
	it("dismisses cards and ends idle turns", () => {
		const state = aiState("aggressive", 1500);
		expect(chooseAiAction(state, { kind: "card" }, zeroRng)).toEqual({ kind: "dismiss-card" });
		expect(chooseAiAction(state, { kind: "idle" }, zeroRng)).toEqual({ kind: "end-turn" });
		expect(chooseAiAction(state, { kind: "landing", landing: { kind: "none" } }, zeroRng)).toEqual({
			kind: "end-turn",
		});
	});

	it("is pure: same state and seed give the same decision and do not mutate state", () => {
		const state = aiState("conservative", 340, 1);
		const snapshot = JSON.stringify(state);
		const ctx = {
			kind: "landing",
			landing: { kind: "buy", spaceIndex: 1, price: 60 },
		} as AiContext;
		const first = chooseAiAction(state, ctx, mulberry32(42));
		const second = chooseAiAction(state, ctx, mulberry32(42));
		expect(first).toEqual(second);
		expect(JSON.stringify(state)).toBe(snapshot);
	});

	it("reads profiles from the catalog", () => {
		expect(aiProfileById("conservative").reserveCredits).toBe(300);
		expect(aiProfileById("aggressive").reserveCredits).toBe(100);
		expect(aiProfileById(null).id).toBe("conservative");
		expect(aiProfileById("bogus" as never).id).toBe("conservative");
	});
});
