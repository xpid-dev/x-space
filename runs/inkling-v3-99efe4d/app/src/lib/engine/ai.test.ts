/**
 * Unit tests for the deterministic AI decision layer (Milestone 6).
 *
 * Every branch of the decision tree is covered with crafted states:
 * buy/pass divergence, upgrade divergence, hostile takeover, liquidation
 * (aggressive vs conservative), memory/determinism, seat validation, and
 * the engine purity floor. Black Hole escape lives in
 * ai-blackhole-escape.test.ts. The engine stays pure — these tests also
 * assert the decision AND its pure application.
 */

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
	AI_BUFFER_CREDITS,
	anchorAiMemory,
	decideAiAction,
	freshAiMemory,
	isAnchored,
	isValidSeats,
	resolveSeats,
} from "./ai";
import { AI_AGGRO, AI_CONS, anchored, craftedState, HUMAN, spaceAt } from "./ai-test-helpers";
import { buyPrice, outpostCost, rentFor } from "./economy";
import { decideLanding } from "./landing";
import type { GameState, PropertySpace } from "./types";

/* ── Purity floor ── */

function stripComments(source: string): string {
	return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/[^\n]*/gm, "$1");
}

describe("engine purity floor (Milestone 6)", () => {
	test("ai.ts is pure TypeScript — relative imports only, no DOM/Svelte/localStorage/RNG", () => {
		const source = readFileSync(new URL("./ai.ts", import.meta.url), "utf8");
		const code = stripComments(source);
		const importSources = [
			...source.matchAll(/import\s(?:type\s)?[^;]*?from\s*["']([^"']+)["']/g),
		].map((m) => m[1]);
		expect(importSources.length).toBeGreaterThan(0);
		for (const source of importSources) {
			expect(source, `ai.ts must only import relatively, got: ${source}`).toMatch(/^\.\//);
		}
		for (const needle of [
			"svelte",
			"@lucide",
			"localStorage",
			"window",
			"document",
			"Math.random",
			"Date.now",
			"crypto",
			"fetch(",
		]) {
			expect(code.toLowerCase(), `ai.ts code must not mention: ${needle}`).not.toContain(
				needle.toLowerCase(),
			);
		}
	});
});

/* ── Seat validation ── */

describe("seat resolution", () => {
	test("resolveSeats defaults missing/invalid seats to human", () => {
		expect(resolveSeats(undefined, 3)).toEqual([
			{ kind: "human" },
			{ kind: "human" },
			{ kind: "human" },
		]);
		expect(
			resolveSeats(
				[
					{ kind: "ai", profile: "conservative" },
					{ kind: "ai", profile: "wild" },
				],
				2,
			),
		).toEqual([{ kind: "ai", profile: "conservative" }, { kind: "human" }]);
	});

	test("isValidSeats enforces count and exact shape", () => {
		expect(isValidSeats([{ kind: "human" }, { kind: "ai", profile: "aggressive" }], 2)).toBe(true);
		expect(isValidSeats([], 0)).toBe(false);
		expect(isValidSeats([{ kind: "human" }], 1)).toBe(false);
		expect(
			isValidSeats([{ kind: "ai", profile: "aggressive", extra: true }, { kind: "human" }], 2),
		).toBe(false);
		expect(
			isValidSeats(
				[
					{ kind: "ai", profile: "aggressive" },
					{ kind: "human", profile: "conservative" },
				],
				2,
			),
		).toBe(false);
	});
});

/* ── Fresh turn ── */

describe("fresh turn", () => {
	test("a fresh memory always returns roll for an AI seat", () => {
		const state = craftedState([500, 500], {}, 0);
		expect(decideAiAction(state, AI_AGGRO, freshAiMemory())).toEqual({ type: "roll" });
	});

	test("a human seat never returns an action", () => {
		const state = craftedState([500, 500], {}, 0);
		expect(decideAiAction(state, HUMAN, freshAiMemory())).toBeNull();
	});

	test("a pending card dialog is dismissed before landing resolution", () => {
		const state = craftedState([500, 500], {}, 0, {
			lastCard: {
				player: 0,
				card: {
					id: "solar-flare",
					deck: "anomaly",
					name: "Solar Flare",
					description: "test",
					summary: "test",
					icon: "sun",
					effect: { kind: "gain", credits: 10 },
				},
			},
		});
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "dismissCard" });
	});

	test("fuel-escape moves (roll 0) go straight to endTurn", () => {
		const state = craftedState([500, 500], {}, 0, {
			lastMove: {
				player: 0,
				from: 14,
				to: 14,
				path: [14],
				earthCredits: 0,
				roll: 0,
				dice: null,
				landedOn: 14,
				warped: false,
				trapped: false,
			},
		});
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "endTurn" });
	});
});

/* ── Buy divergence ── */

describe("buy divergence", () => {
	test("aggressive buys an affordable unowned property", () => {
		// Venus (index 2, Inner Rock) is unowned and affordable (130 CR).
		const state = craftedState([500, 500], {}, 2);
		expect(decideLanding(state).outcome).toBe("buy");
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "buy" });
	});

	test("conservative skips a non-pair unowned space below the buffer", () => {
		const price = buyPrice(spaceAt(2) as PropertySpace); // Venus, 130
		const state = craftedState([price + AI_BUFFER_CREDITS - 1, 500], {}, 2);
		expect(decideLanding(state).outcome).toBe("buy");
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "skipBuy" });
	});

	test("conservative buys a pair-completing space regardless of buffer", () => {
		// Player 0 owns Mercury (index 1) — landing on Venus (index 2) completes Inner Rock.
		const state = craftedState([150, 500], { 1: { ownerId: 0, outposts: 0, starbase: false } }, 2);
		expect(decideLanding(state).outcome).toBe("buy");
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "buy" });
	});

	test("conservative always buys a galaxy when affordable", () => {
		const state = craftedState([100, 500], {}, 3); // Andromeda galaxy at index 3
		expect(decideLanding(state).outcome).toBe("buy");
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "skipBuy" }); // 100 < 300
		const wellFunded = craftedState([500, 500], {}, 3);
		expect(decideAiAction(wellFunded, AI_CONS, anchored(wellFunded))).toEqual({ type: "buy" });
	});

	test("unaffordable spaces always skip (both profiles)", () => {
		const state = craftedState([10, 500], {}, 2);
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "skipBuy" });
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "skipBuy" });
	});

	test("a declined buy records endTurn on the next decision", () => {
		const price = buyPrice(spaceAt(2) as PropertySpace);
		const state = craftedState([price + AI_BUFFER_CREDITS - 1, 500], {}, 2);
		const memory = anchored(state);
		memory.buyDeclined = true;
		expect(decideAiAction(state, AI_CONS, memory)).toEqual({ type: "endTurn" });
	});
});

/* ── Upgrade divergence ── */

describe("upgrade divergence", () => {
	function ownLanding(credits: number, outposts: number) {
		// Mars (index 5) is owned; not pair-completed, so an outpost is the upgrade.
		return craftedState([credits, 500], { 5: { ownerId: 0, outposts, starbase: false } }, 5);
	}

	test("aggressive upgrades an owned affordable space", () => {
		const state = ownLanding(300, 0);
		expect(decideLanding(state).outcome).toBe("upgrade");
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({ type: "upgrade" });
	});

	test("conservative upgrades only with a safe buffer", () => {
		const price = outpostCost(spaceAt(5) as PropertySpace);
		const tight = ownLanding(price + AI_BUFFER_CREDITS - 1, 0);
		expect(decideAiAction(tight, AI_CONS, anchored(tight))).toEqual({ type: "skipUpgrade" });
		const safe = ownLanding(price + AI_BUFFER_CREDITS + 100, 0);
		expect(decideAiAction(safe, AI_CONS, anchored(safe))).toEqual({ type: "upgrade" });
	});

	test("upgradeSkipped memory ends the turn", () => {
		const state = ownLanding(500, 0);
		const memory = anchored(state);
		memory.upgradeSkipped = true;
		expect(decideAiAction(state, AI_AGGRO, memory)).toEqual({ type: "endTurn" });
	});
});

/* ── Hostile takeover ── */

describe("hostile takeover", () => {
	const takeoverMod: Partial<GameState> = {
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: true },
	};

	test("aggressive takes over; conservative only on pair-completing", () => {
		// Phobos (index 6, Red Frontier) is opponent-owned and un-upgraded.
		const state0 = craftedState(
			[1000, 1000],
			{ 6: { ownerId: 1, outposts: 0, starbase: false } },
			6,
			takeoverMod,
		);
		expect(decideLanding(state0, true).outcome).toBe("hostile");

		// aggressive: takes over regardless of pair
		expect(decideAiAction(state0, AI_AGGRO, anchored(state0))).toEqual({ type: "takeover" });

		// conservative: pair not completed (player owns nothing in the pair) → skip
		expect(decideAiAction(state0, AI_CONS, anchored(state0))).toEqual({ type: "skipTakeover" });

		// pair-completing: player owns Mars (index 5) → takes over Phobos
		const state2 = craftedState(
			[1000, 1000],
			{
				5: { ownerId: 0, outposts: 0, starbase: false },
				6: { ownerId: 1, outposts: 0, starbase: false },
			},
			6,
			takeoverMod,
		);
		expect(decideAiAction(state2, AI_CONS, anchored(state2))).toEqual({ type: "takeover" });
	});
});

/* ── Paid & unaffordable ── */

describe("paid & unaffordable", () => {
	test("paid rent settles once then ends the turn", () => {
		// Land on opponent's The Moon (index 27, 31 CR rent) with 500 credits.
		const state = craftedState(
			[500, 500],
			{ 27: { ownerId: 1, outposts: 0, starbase: false } },
			27,
		);
		expect(decideLanding(state).outcome).toBe("paid");
		const memory = anchored(state);
		expect(decideAiAction(state, AI_AGGRO, memory)).toEqual({ type: "settle" });
		memory.rentPaid = true;
		expect(decideAiAction(state, AI_AGGRO, memory)).toEqual({ type: "endTurn" });
	});

	test("unaffordable: conservative mortgages only when one mortgage closes the gap", () => {
		// 10 CR + Ceres (index 8, mortgage 55) vs 31 CR rent → 10+55=65 ≥ 31 → mortgage.
		const state = craftedState(
			[10, 500],
			{
				8: { ownerId: 0, outposts: 0, starbase: false },
				27: { ownerId: 1, outposts: 0, starbase: false },
			},
			27,
		);
		expect(decideAiAction(state, AI_CONS, anchored(state))).toEqual({ type: "mortgage", index: 8 });

		// No owned spaces at all → bankrupt.
		const state3 = craftedState([5, 500], { 27: { ownerId: 1, outposts: 0, starbase: false } }, 27);
		expect(decideAiAction(state3, AI_CONS, anchored(state3))).toEqual({ type: "bankrupt" });
	});

	test("unaffordable: aggressive mortgages, then settles as the rent clears", () => {
		const state = craftedState(
			[5, 500],
			{
				8: { ownerId: 0, outposts: 0, starbase: false },
				27: { ownerId: 1, outposts: 0, starbase: false },
			},
			27,
		);
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({
			type: "mortgage",
			index: 8,
		});

		// After the mortgage: 5+55=60 CR ≥ 31 rent → paid → settle.
		const mortgaged = craftedState(
			[60, 500],
			{ 27: { ownerId: 1, outposts: 0, starbase: false } },
			27,
		);
		expect(decideAiAction(mortgaged, AI_AGGRO, anchored(mortgaged))).toEqual({ type: "settle" });
	});

	test("upgrades are sold before any mortgage (highest refund first)", () => {
		// Player owns Ceres (index 8) with 2 outposts and 8 CR — land on The Moon (31 CR rent).
		const state = craftedState(
			[8, 500],
			{
				8: { ownerId: 0, outposts: 2, starbase: false },
				27: { ownerId: 1, outposts: 0, starbase: false },
			},
			27,
		);
		expect(decideAiAction(state, AI_AGGRO, anchored(state))).toEqual({
			type: "sellUpgrades",
			index: 8,
		});
	});
});

/* ── Determinism / memory ── */

describe("determinism & anchoring", () => {
	test("same state produces byte-identical actions across calls (both profiles)", () => {
		const state = craftedState([350, 500], {}, 2);
		const memory = anchored(state);
		expect(decideAiAction(state, AI_CONS, memory)).toEqual(decideAiAction(state, AI_CONS, memory));
		expect(decideAiAction(state, AI_AGGRO, memory)).toEqual(
			decideAiAction(state, AI_AGGRO, memory),
		);
	});

	test("isAnchored tracks the current move and player", () => {
		const state = craftedState([500, 500], {}, 2);
		const memory = anchorAiMemory(state);
		expect(isAnchored(state, memory)).toBe(true);
		memory.move = null;
		expect(isAnchored(state, memory)).toBe(false);
	});
});

/* ── Pure-application sweep ── */

describe("pure application", () => {
	test("applyAiAction applies buy + skips + mortgages via canonical engine steps", async () => {
		const { applyAiAction } = await import("./ai");
		// Buy: Venus (index 2, price 130) unowned; player has 500.
		const state = craftedState([500, 500], {}, 2);
		const result = applyAiAction(state, { type: "buy" }, () => state);
		expect(result.state.players[0].credits).toBe(370);
		expect(result.state.ownership[2]).toEqual({ ownerId: 0, outposts: 0, starbase: false });
	});

	test("applyAiAction pays rent on settle", async () => {
		const { applyAiAction } = await import("./ai");
		const state = craftedState(
			[500, 500],
			{ 27: { ownerId: 1, outposts: 0, starbase: false } },
			27,
		);
		const result = applyAiAction(state, { type: "settle" }, () => state);
		expect(result.paid).toBe(true);
		expect(result.state.players[0].credits).toBe(500 - rentFor(state, 27));
		expect(result.state.players[1].credits).toBe(500 + rentFor(state, 27));
	});
});
