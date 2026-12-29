import { describe, expect, it } from "vitest";
import { aiProfileFor } from "./ai";
import aiSource from "./ai?raw";
import aiProfilesSource from "./ai-profiles?raw";
import { asAI, baseState, decide, mulberry32, own, setPlayer, withDebt } from "./ai-test-utils";
import type { LandingDecision } from "./types";

/**
 * AI decision engine unit tests (docs/7-milestone-ai-opponents.md §2/§5):
 * every action branch, Conservative-vs-Aggressive dial divergence, the
 * profile resolver, determinism, and engine purity (zero Svelte/DOM imports,
 * zero state mutation). The M7 auction/trade-valuation suites live in
 * ai-auction.test.ts; shared fixtures live in ai-test-utils.ts. Fixtures are
 * built from createGame plus surgical state patches — the engine functions
 * under test are pure readers.
 */

describe("chooseAiAction — precedence", () => {
	it("ends the turn immediately once a winner exists", () => {
		const state = { ...baseState(), winnerId: "p1", endReason: "elimination" as const };
		expect(decide(state, { kind: "buy", spaceIndex: 1 }, false)).toEqual({ kind: "end-turn" });
	});

	it("resolves debt before the landing prompt", () => {
		const state = asAI(own(baseState(), 8, "p1"), "conservative");
		const inDebt = withDebt(state, 300);
		// A buy decision is pending, but liquidation wins the precedence order.
		const action = decide(inDebt, { kind: "buy", spaceIndex: 1 }, true);
		expect(action.kind).toBe("mortgage");
	});

	it("answers the landing prompt over a rolled end-turn", () => {
		const state = asAI(baseState(), "conservative");
		expect(decide(state, { kind: "buy", spaceIndex: 1 }, true)).toEqual({ kind: "buy" });
	});

	it("rolls at turn start with no prompt", () => {
		expect(decide(asAI(baseState(), "conservative"), null, false)).toEqual({ kind: "roll" });
	});

	it("ends the turn after rolling with nothing pending", () => {
		expect(decide(asAI(baseState(), "conservative"), null, true)).toEqual({ kind: "end-turn" });
	});
});

describe("turn start — redemption and Black Hole escapes", () => {
	it("conservative redeems only with the 200 slack (Ceres: cost 100)", () => {
		// redeemCostOf(180) = ceil(floor(90) * 1.1) = 100 (float 99.000…1 ceils up).
		const poor = asAI(own(baseState(), 8, "p1", { mortgaged: true }), "conservative");
		const broke = setPlayer(poor, 0, { credits: 299 });
		expect(decide(broke, null, false)).toEqual({ kind: "roll" });
		const rich = setPlayer(poor, 0, { credits: 300 });
		expect(decide(rich, null, false)).toEqual({ kind: "redeem", spaceIndex: 8 });
	});

	it("aggressive redeems with the tighter 50 slack", () => {
		const state = asAI(own(baseState(), 8, "p1", { mortgaged: true }), "aggressive");
		const broke = setPlayer(state, 0, { credits: 149 });
		expect(decide(broke, null, false)).toEqual({ kind: "roll" });
		const rich = setPlayer(state, 0, { credits: 150 });
		expect(decide(rich, null, false)).toEqual({ kind: "redeem", spaceIndex: 8 });
	});

	it("redeem targets the first BOARD-order mortgaged estate", () => {
		let state = asAI(baseState(), "conservative");
		state = own(state, 5, "p1", { mortgaged: true });
		state = own(state, 1, "p1", { mortgaged: true });
		state = setPlayer(state, 0, { credits: 5000 });
		expect(decide(state, null, false)).toEqual({ kind: "redeem", spaceIndex: 1 });
	});

	it("conservative rides out the Black Hole even when rich", () => {
		const trapped = asAI(baseState(), "conservative");
		const rich = setPlayer(trapped, 0, {
			inBlackHole: true,
			credits: 5000,
			heldCards: ["anomaly-thruster"],
		});
		expect(decide(rich, null, false)).toEqual({ kind: "roll" });
	});

	it("aggressive burns thrusters first when trapped", () => {
		const trapped = setPlayer(asAI(baseState(), "aggressive"), 0, {
			inBlackHole: true,
			heldCards: ["anomaly-thruster"],
			credits: 5000,
		});
		expect(decide(trapped, null, false)).toEqual({ kind: "escape-thrusters" });
	});

	it("aggressive buys fuel above the 200 buffer, rolls below it", () => {
		const base = asAI(baseState(), "aggressive");
		const rich = setPlayer(base, 0, { inBlackHole: true, credits: 300 });
		expect(decide(rich, null, false)).toEqual({ kind: "escape-fuel" });
		const poor = setPlayer(base, 0, { inBlackHole: true, credits: 299 });
		expect(decide(poor, null, false)).toEqual({ kind: "roll" });
	});
});

describe("buy decisions — reserve divergence", () => {
	it("conservative buys Mercury (60) only with the 100 reserve", () => {
		const state = asAI(baseState(), "conservative");
		const decision: LandingDecision = { kind: "buy", spaceIndex: 1 };
		expect(decide(setPlayer(state, 0, { credits: 159 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
		expect(decide(setPlayer(state, 0, { credits: 160 }), decision, true)).toEqual({
			kind: "buy",
		});
	});

	it("aggressive buys Mercury only with the 40 reserve", () => {
		const state = asAI(baseState(), "aggressive");
		const decision: LandingDecision = { kind: "buy", spaceIndex: 1 };
		expect(decide(setPlayer(state, 0, { credits: 99 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
		expect(decide(setPlayer(state, 0, { credits: 100 }), decision, true)).toEqual({
			kind: "buy",
		});
	});

	it("aggressive completes pairs at zero reserve; conservative never does", () => {
		const withMercury = asAI(own(baseState(), 1, "p1"), "aggressive");
		const decision: LandingDecision = { kind: "buy", spaceIndex: 2 }; // Venus, pair mate
		expect(decide(setPlayer(withMercury, 0, { credits: 100 }), decision, true)).toEqual({
			kind: "buy",
		});
		expect(decide(setPlayer(withMercury, 0, { credits: 99 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
		const cautious = asAI(own(baseState(), 1, "p1"), "conservative");
		expect(decide(setPlayer(cautious, 0, { credits: 100 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
	});

	it("aggressive galaxy reserve shrinks with fleet synergy (bounded −20)", () => {
		const decision: LandingDecision = { kind: "buy", spaceIndex: 3 }; // Andromeda, 200
		const none = asAI(baseState(), "aggressive");
		expect(decide(setPlayer(none, 0, { credits: 239 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
		expect(decide(setPlayer(none, 0, { credits: 240 }), decision, true)).toEqual({ kind: "buy" });
		const one = own(none, 10, "p1"); // Whirlpool owned → reserve 30
		expect(decide(setPlayer(one, 0, { credits: 230 }), decision, true)).toEqual({ kind: "buy" });
		const two = own(one, 17, "p1"); // + Sombrero → reserve 20
		expect(decide(setPlayer(two, 0, { credits: 220 }), decision, true)).toEqual({ kind: "buy" });
		expect(decide(setPlayer(two, 0, { credits: 219 }), decision, true)).toEqual({
			kind: "pass-buy",
		});
	});

	it("defensively passes a buy decision on a non-buyable space", () => {
		const state = asAI(baseState(), "aggressive");
		expect(decide(state, { kind: "buy", spaceIndex: 4 }, true)).toEqual({ kind: "pass-buy" });
	});
});

describe("upgrade decisions — build reserves and starbase gating", () => {
	const upgrade: LandingDecision = { kind: "upgrade", spaceIndex: 8 }; // Ceres

	it("conservative builds an outpost at the 150 reserve", () => {
		const state = asAI(own(baseState(), 8, "p1"), "conservative");
		expect(decide(setPlayer(state, 0, { credits: 249 }), upgrade, true)).toEqual({
			kind: "skip-upgrade",
		});
		expect(decide(setPlayer(state, 0, { credits: 250 }), upgrade, true)).toEqual({
			kind: "build",
			structure: "outpost",
		});
	});

	it("aggressive builds an outpost at the 50 reserve", () => {
		const state = asAI(own(baseState(), 8, "p1"), "aggressive");
		expect(decide(setPlayer(state, 0, { credits: 149 }), upgrade, true)).toEqual({
			kind: "skip-upgrade",
		});
		expect(decide(setPlayer(state, 0, { credits: 150 }), upgrade, true)).toEqual({
			kind: "build",
			structure: "outpost",
		});
	});

	it("conservative upgrades to a starbase only with the 250 reserve", () => {
		let state = asAI(baseState(), "conservative");
		state = own(state, 8, "p1", { outposts: 3 });
		state = own(state, 9, "p1"); // pair mate enables the starbase
		expect(decide(setPlayer(state, 0, { credits: 649 }), upgrade, true)).toEqual({
			kind: "skip-upgrade",
		});
		expect(decide(setPlayer(state, 0, { credits: 650 }), upgrade, true)).toEqual({
			kind: "build",
			structure: "starbase",
		});
	});

	it("aggressive upgrades to a starbase at the 100 reserve", () => {
		let state = asAI(baseState(), "aggressive");
		state = own(state, 8, "p1", { outposts: 3 });
		state = own(state, 9, "p1");
		expect(decide(setPlayer(state, 0, { credits: 499 }), upgrade, true)).toEqual({
			kind: "skip-upgrade",
		});
		expect(decide(setPlayer(state, 0, { credits: 500 }), upgrade, true)).toEqual({
			kind: "build",
			structure: "starbase",
		});
	});

	it("skips when neither structure is legal (no pair, outposts maxed)", () => {
		const state = asAI(own(baseState(), 8, "p1", { outposts: 3 }), "aggressive");
		expect(decide(setPlayer(state, 0, { credits: 5000 }), upgrade, true)).toEqual({
			kind: "skip-upgrade",
		});
	});
});

describe("takeover decisions — slack divergence", () => {
	const takeover: LandingDecision = {
		kind: "takeover",
		spaceIndex: 23,
		ownerId: "p2",
		price: 200,
	};

	it("conservative accepts only with 600 slack", () => {
		const state = asAI(baseState(), "conservative");
		expect(decide(setPlayer(state, 0, { credits: 799 }), takeover, true)).toEqual({
			kind: "takeover-decline",
		});
		expect(decide(setPlayer(state, 0, { credits: 800 }), takeover, true)).toEqual({
			kind: "takeover-accept",
		});
	});

	it("aggressive accepts with 50 slack", () => {
		const state = asAI(baseState(), "aggressive");
		expect(decide(setPlayer(state, 0, { credits: 249 }), takeover, true)).toEqual({
			kind: "takeover-decline",
		});
		expect(decide(setPlayer(state, 0, { credits: 250 }), takeover, true)).toEqual({
			kind: "takeover-accept",
		});
	});
});

describe("liquidation ordering", () => {
	it("sells structures before mortgaging bare estates", () => {
		let state = asAI(own(baseState(), 8, "p1", { outposts: 1 }), "conservative");
		state = own(state, 1, "p1"); // bare, mortgageable
		const action = decide(withDebt(state, 100), null, true);
		expect(action).toEqual({ kind: "sell", spaceIndex: 8 });
	});

	it("conservative mortgages in BOARD order even through an intact pair", () => {
		let state = asAI(baseState(), "conservative");
		state = own(state, 1, "p1");
		state = own(state, 2, "p1"); // intact inner-rock pair
		state = own(state, 8, "p1");
		expect(decide(withDebt(state, 100), null, true)).toEqual({ kind: "mortgage", spaceIndex: 1 });
	});

	it("aggressive mortgages pair-safe estates first (Ceres over the pair)", () => {
		let state = asAI(baseState(), "aggressive");
		state = own(state, 1, "p1");
		state = own(state, 2, "p1"); // intact pair → +1000 impact each
		state = own(state, 8, "p1"); // no mate owned → impact 180
		expect(decide(withDebt(state, 100), null, true)).toEqual({ kind: "mortgage", spaceIndex: 8 });
	});

	it("declares bankruptcy when nothing is liquidatable", () => {
		const state = asAI(baseState(), "conservative");
		expect(decide(withDebt(state, 100), null, true)).toEqual({ kind: "bankrupt" });
	});
});

describe("aiProfileFor", () => {
	it("returns the active AI seat's profile", () => {
		expect(aiProfileFor(asAI(baseState(), "aggressive"))).toBe("aggressive");
		expect(aiProfileFor(asAI(baseState(), "conservative"))).toBe("conservative");
	});

	it("falls back to conservative for human seats, whatever their stored profile", () => {
		const human = setPlayer(baseState(), 0, { controller: "human", aiProfile: "aggressive" });
		expect(aiProfileFor(human)).toBe("conservative");
	});
});

describe("purity and determinism", () => {
	it("never mutates the state it reads", () => {
		let state = asAI(baseState(), "aggressive");
		state = own(state, 8, "p1", { outposts: 2 });
		state = own(state, 1, "p1", { mortgaged: true });
		state = withDebt(state, 300);
		const before = structuredClone(state);
		decide(state, { kind: "buy", spaceIndex: 2 }, true);
		decide(state, null, false);
		expect(state).toEqual(before);
	});

	it("replays identically under a seeded rng", () => {
		let state = asAI(baseState(), "aggressive");
		state = own(state, 8, "p1", { outposts: 1 });
		state = withDebt(state, 300);
		const first = decide(state, null, true, mulberry32(99));
		for (let i = 0; i < 5; i += 1) {
			expect(decide(state, null, true, mulberry32(99))).toEqual(first);
		}
	});

	it("imports nothing from the view layer (svelte/DOM/persistence)", () => {
		// Strip comments first: the header docblocks legitimately mention the
		// forbidden words while promising their absence. Both AI modules are
		// scanned: ai.ts (decisions) and ai-profiles.ts (dials/evaluation).
		for (const [label, raw] of [
			["ai.ts", aiSource],
			["ai-profiles.ts", aiProfilesSource],
		] as const) {
			const source = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
			for (const forbidden of [
				'"svelte"',
				"$app/",
				"$lib/stores",
				"$lib/components",
				"window.",
				"document.",
				"localStorage",
				"setTimeout",
			]) {
				expect(source.includes(forbidden), `${label} must not contain ${forbidden}`).toBe(false);
			}
		}
	});
});
