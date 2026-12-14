/**
 * Deterministic, headless unit tests for the Milestone-2 economy: purchase,
 * rent scaling (System Bonus, Galaxies), on-landing upgrades, liquidation,
 * bankruptcy elimination, and victory detection. No DOM, no wall-clock
 * sleeps, no unseeded randomness (docs/ENGINEERING.md §3).
 */

import { describe, expect, test } from "vitest";
import {
	buildTierLabel,
	buildUpgrade,
	canBuild,
	declareBankruptcy,
	declineBuild,
	declinePrompt,
	galaxiesOwned,
	hasSystemBonus,
	mortgageProperty,
	nextBuildCost,
	passProperty,
	payDebt,
	payRentAndPass,
	purchase,
	rentDue,
	sellBuilding,
	winnerId,
} from "./economy";
import { acknowledgeCard, createGame, endTurn, rollDice, rollDiceAndMove } from "./game";
import type { Die, GameState } from "./types";

/* --------------------------------- fixtures --------------------------------- */

/** Seed owned deeds + credits without touching the dice path. */
function fixture(
	opts: {
		credits?: Record<string, number>;
		props?: Record<number, [ownerIndex: number, buildings?: number, mortgaged?: number | boolean]>;
	} = {},
): GameState {
	const s = createGame(2);
	for (const [pid, amount] of Object.entries(opts.credits ?? {})) {
		const p = s.players.find((x) => x.id === pid);
		if (p) p.credits = amount;
	}
	for (const [index, entry] of Object.entries(opts.props ?? {})) {
		const [ownerIndex, buildings = 0, mortgaged = false] = entry;
		s.properties[Number(index)] = {
			ownerId: `p${ownerIndex}`,
			buildings,
			mortgaged: mortgaged === true || mortgaged === 1,
		};
	}
	return s;
}

/** Move the ACTIVE player onto `to` by rolling `dice` (start = to − sum). */
function land(state: GameState, to: number, dice: readonly [Die, Die], payerIndex = 0): GameState {
	const s = structuredClone(state);
	s.currentPlayerIndex = payerIndex;
	s.phase = "roll";
	const ship = s.players[payerIndex] as GameState["players"][number];
	ship.position = (((to - (dice[0] + dice[1])) % 28) + 28) % 28;
	return rollDiceAndMove(s, dice);
}

/* ------------------------------------ rent ---------------------------------- */

describe("rent scaling", () => {
	test("a lone planet charges base rent — the pair partner doubles it", () => {
		const lone = fixture({ props: { 5: [0] } }); // p0 owns only Mars
		expect(rentDue(lone, 5)).toBe(10);
		const pair = fixture({ props: { 5: [0], 6: [0] } }); // full Red Frontier pair
		expect(rentDue(pair, 5)).toBe(20);
		expect(hasSystemBonus(pair, 5)).toBe(true);
	});

	test("Outpost tiers scale rent and multiply with the System Bonus", () => {
		const one = fixture({ props: { 12: [0, 1] } }); // Jupiter + 1 Outpost
		expect(rentDue(one, 12)).toBe(84);
		const built = fixture({ props: { 12: [0, 3], 13: [0] } }); // 3 Outposts + full pair
		expect(rentDue(built, 12)).toBe(1300); // 650 × 2
		const star = fixture({ props: { 12: [0, 4], 13: [0] } }); // Starbase, pair complete
		expect(rentDue(star, 12)).toBe(2250); // 1125 × 2
		const starAlone = fixture({ props: { 12: [0, 4] } }); // Starbase without partner
		expect(rentDue(starAlone, 12)).toBe(1125);
	});

	test("Galaxy rent scales with the owner's warp-gate count (1–4)", () => {
		expect(rentDue(fixture({ props: { 3: [0] } }), 3)).toBe(25);
		expect(rentDue(fixture({ props: { 3: [0], 10: [0] } }), 3)).toBe(50);
		expect(rentDue(fixture({ props: { 3: [0], 10: [0], 24: [0] } }), 3)).toBe(100);
		const four = fixture({ props: { 3: [0], 10: [0], 17: [0], 24: [0] } });
		expect(rentDue(four, 3)).toBe(200);
		expect(galaxiesOwned(four, "p0")).toBe(4);
	});

	test("a mortgaged deed collects nothing", () => {
		const mortgaged = fixture({ props: { 5: [0, 0, true], 6: [0, 2, true] } });
		expect(rentDue(mortgaged, 5)).toBe(0);
		expect(rentDue(mortgaged, 6)).toBe(0);
	});

	test("rent transfers automatically when the payer can cover it", () => {
		const s = land(fixture({ props: { 12: [1, 2] } }), 12, [1, 3]); // p0 → Jupiter
		const p0 = s.players[0] as NonNullable<GameState["players"][number]>;
		const p1 = s.players[1] as NonNullable<GameState["players"][number]>;
		expect(rentDue(s, 12)).toBe(250); // p1 owns Jupiter alone → tier-2 rent 250 (no pair doubling)
		expect(p0.credits).toBe(1500 - 250);
		expect(p1.credits).toBe(1500 + 250);
		expect(s.log.at(-1)?.text).toContain("pays 250 ₡ rent to TANAKA");
	});
});

/* ---------------------------------- buying ---------------------------------- */

describe("property purchase", () => {
	test("landing on an unclaimed property prompts Buy; buying annexes the deed", () => {
		const s = land(createGame(2), 5, [2, 3]); // → Mars (80 ₡)
		expect(s.prompt).toEqual({ kind: "buy", playerId: "p0", spaceIndex: 5 });
		const bought = purchase(s);
		expect(bought.properties[5]).toEqual({ ownerId: "p0", mortgaged: false, buildings: 0 });
		expect(bought.players[0]?.credits).toBe(1500 - 80);
		expect(bought.prompt).toBeNull();
	});

	test("Pass leaves the deed on the open market (and later landings can still buy)", () => {
		const passed = passProperty(land(createGame(2), 5, [2, 3]));
		expect(passed.properties[5]).toBeUndefined();
		expect(passed.prompt).toBeNull();
	});

	test("an unaffordable property sets no prompt", () => {
		const broke = fixture({ credits: { p0: 40 } });
		const s = land(broke, 5, [2, 3]); // Mars costs 80
		expect(s.prompt).toBeNull();
		expect(s.log.at(-1)?.text).toContain("cannot afford");
	});

	test("Galaxies can be bought too", () => {
		const s = land(createGame(2), 3, [1, 2]); // → Andromeda (150 ₡)
		expect(s.prompt?.kind).toBe("buy");
	});
});

/* --------------------------------- on-landing
   upgrades --------------------------------- */

describe("on-landing upgrades", () => {
	test("landing on your own planet offers a Build prompt and builds for ½ price", () => {
		const owned = fixture({ props: { 12: [0] } }); // p0 owns bare Jupiter (160 → outpost 80)
		const s = land(owned, 12, [1, 3]);
		expect(s.prompt).toEqual({ kind: "build", playerId: "p0", spaceIndex: 12 });
		const built = buildUpgrade(s);
		expect(built.properties[12]?.buildings).toBe(1);
		expect(built.players[0]?.credits).toBe(1500 - 80);
		expect(declineBuild(s).properties[12]?.buildings).toBe(0);
	});

	test("the Outpost line caps at three tiers — no fourth Outpost", () => {
		const maxed = fixture({ props: { 12: [0, 3] } }); // 3 Outposts, partner NOT owned
		expect(canBuild(maxed, 12, "p0")).toBe(false);
		expect(nextBuildCost(maxed, 12)).toBe(0);
		const s = land(maxed, 12, [1, 3]);
		expect(s.prompt).toBeNull();
	});

	test("Starbase unlocks exactly at 3 Outposts + the full colour pair", () => {
		const pair = fixture({ props: { 12: [0, 3], 13: [0] } });
		expect(canBuild(pair, 12, "p0")).toBe(true);
		expect(nextBuildCost(pair, 12)).toBe(320); // 2 × Jupiter's price
		expect(buildTierLabel(pair, 12)).toBe("Starbase");
		const s = land(pair, 12, [1, 3]);
		expect(s.prompt?.kind).toBe("build");
		const star = buildUpgrade(s);
		expect(star.properties[12]?.buildings).toBe(4);
		expect(star.players[0]?.credits).toBe(1500 - 320);
	});

	test("an upgrade you cannot afford never prompts", () => {
		const poor = fixture({ credits: { p0: 20 }, props: { 12: [0] } });
		const s = land(poor, 12, [1, 3]);
		expect(s.prompt).toBeNull();
		expect(s.log.at(-1)?.text).toContain("out of reach");
	});
});

/* ------------------------- liquidation & bankruptcy ------------------------- */

describe("liquidation", () => {
	test("rent beyond the payer's credits opens a liquidation prompt with the exact debt", () => {
		// p1 owns a Starbase + bare partner on Europa (Jovian pair complete): 1125 × 2 = 2250.
		const s = land(fixture({ credits: { p0: 60 }, props: { 13: [1, 4], 12: [1] } }), 13, [1, 3]);
		expect(s.prompt).toEqual({ kind: "liquidate", playerId: "p0", debt: 2250, creditorId: "p1" });
	});

	test("scrapping the top building tier refunds exactly 50 % of its cost", () => {
		// p0 lands on p1's bare Mars (tier-3 rent 396) while holding a Starbase on The Moon.
		const s = land(fixture({ credits: { p0: 250 }, props: { 5: [1, 3], 27: [0, 4] } }), 5, [2, 3]);
		expect(s.prompt).toEqual({ kind: "liquidate", playerId: "p0", debt: 396, creditorId: "p1" });
		const sold = sellBuilding(s, 27); // scrap the Moon Starbase: 800 ₡ cost → +400 ₡ back
		expect(sold.properties[27]?.buildings).toBe(3);
		expect(sold.players[0]?.credits).toBe(650);
		const paid = payDebt(sold);
		expect(paid.players[0]?.credits).toBe(254);
		expect(paid.players[1]?.credits).toBe(1500 + 396);
		expect(paid.prompt).toBeNull();
	});

	test("mortgaging a deed refunds 50 %, scraps its towers, and only touches your own deeds", () => {
		// p1 owns towered Saturn; p0 owns pair-mate Titan — the split pair kills the
		// System Bonus (tier-2 rent 300, no doubling) — still 300 ₡ of debt vs 250 ₡ cash.
		const s = land(
			fixture({ credits: { p0: 250 }, props: { 15: [1, 2], 16: [0, 2], 22: [0] } }),
			15,
			[1, 3],
		);
		expect(rentDue(s, 15)).toBe(300);
		expect(s.prompt).toEqual({ kind: "liquidate", playerId: "p0", debt: 300, creditorId: "p1" });
		// You may only mortgage your own deeds — Saturn belongs to the creditor:
		expect(() => mortgageProperty(s, 15)).toThrow(RangeError);

		// Option A — scrap Titan's two Outposts (+48 ₡ each) and pay the creditor in full:
		const sold = payDebt(sellBuilding(sellBuilding(s, 16), 16));
		expect(sold.players[0]?.credits).toBe(250 + 48 + 48 - 300);
		expect(sold.players[1]?.credits).toBe(1500 + 300);

		// Option B — mortgage Titan instead: 95 ₡ deed + 95 ₡ for the scrapped towers.
		const mortgaged = mortgageProperty(s, 16);
		expect(mortgaged.properties[16]).toEqual({ ownerId: "p0", mortgaged: true, buildings: 0 });
		const paid = payDebt(mortgaged);
		expect(paid.players[0]?.credits).toBe(250 + 95 + 95 - 300);
		// A mortgaged estate collects nothing while it sleeps:
		expect(rentDue(paid, 16)).toBe(0);
	});

	test("a broke crew that surrenders hands the pot to the creditor, frees its deeds, and leaves the board", () => {
		// p0 (200 ₡) owns Andromeda + a twin-towered Mars…
		const s = land(
			fixture({ credits: { p0: 200 }, props: { 13: [1, 3], 12: [1], 3: [0], 5: [0, 2] } }),
			13,
			[1, 3],
		);
		expect(s.prompt?.kind).toBe("liquidate");
		const busted = declareBankruptcy(s);
		const p0 = busted.players[0] as NonNullable<GameState["players"][number]>;
		const p1 = busted.players[1] as NonNullable<GameState["players"][number]>;
		expect(busted.prompt).toBeNull();
		expect(p0.bankrupt).toBe(true);
		expect(p0.credits).toBe(0);
		expect(p1.credits).toBe(1500 + 200); // the last 200 ₡ went to the creditor…
		expect(busted.properties[3]).toBeUndefined(); // …and BOTH p0 deeds reverted to unowned
		expect(busted.properties[5]).toBeUndefined();
		expect(busted.properties[13]).toBeDefined(); // the creditor keeps their own estate
		expect(winnerId(busted)).toBe("p1"); // last crew standing ⇒ match decided
		expect(() => rollDiceAndMove(busted, [1, 1])).toThrow(RangeError); // and frozen
	});

	test("turn order skips eliminated crews — for good", () => {
		const s = createGame(3);
		const primed = structuredClone(s);
		const p1 = primed.players[1] as NonNullable<GameState["players"][number]>;
		p1.credits = 10;
		primed.phase = "action";
		primed.prompt = { kind: "liquidate", playerId: "p1", debt: 440, creditorId: "p2" };
		const busted = declareBankruptcy(primed); // p1 eliminated by a direct hit on p2's estate
		expect(winnerId(busted)).toBeNull(); // p0 and p2 still fly
		const next = endTurn(busted); // p0's turn ends…
		expect(next.currentPlayerIndex).toBe(2); // …straight to p2 — p1 is skipped
		const back = endTurn(next);
		expect(back.currentPlayerIndex).toBe(0); // and p1 stays skipped on the wrap-around
	});

	test("a mortgaged estate collects no rent when a rival parks on it", () => {
		const s = land(fixture({ props: { 13: [1, 3, true], 12: [1, 0, true] } }), 13, [1, 3], 0);
		expect(s.prompt).toBeNull();
		expect(s.players[0]?.credits).toBe(1500); // rent waived…
		expect(s.log.at(-1)?.text).toContain("rent waived");
	});
});

/* --------------------------------- full play --------------------------------- */

describe("full-play determinism", () => {
	test("a seeded 4-player match plays itself from Turn 1 to a Victory with zero manual math", () => {
		// Scripted pilot policy (deterministic): always buy, always build, and when
		// caught short, liquidate EVERYTHING to stay solvent — only go bust when the
		// whole estate still cannot cover the debt. Forces rent escalation, drainage,
		// and eliminations, so the match must terminate through the rules alone.
		let s = createGame(4);
		const rng = mulberry32(0xc0ffee);
		let guard = 0;
		const seen = new Set<string>();
		while (guard++ < 1000) {
			const winner = winnerId(s);
			if (winner !== null) break;
			s = rollDiceAndMove(s, rollDice(rng), rng);
			const prompt = s.prompt;
			if (prompt?.kind === "buy") s = purchase(s);
			else if (prompt?.kind === "build") s = buildUpgrade(s);
			else if (prompt?.kind === "liquidate") s = raiseFunds(s);
			else if (prompt?.kind === "takeover") s = payRentAndPass(s);
			else if (prompt?.kind === "card") s = acknowledgeCard(s);
			s = endTurn(s);
			seen.add(
				s.players
					.filter((p) => !p.bankrupt)
					.map((p) => p.id)
					.join("+"),
			);
		}
		expect(winnerId(s)).not.toBeNull();
		expect(seen.size).toBeGreaterThan(1); // the rotation really rotated
		// Eliminated crews are really out:
		expect(s.players.filter((p) => p.bankrupt).length).toBeGreaterThan(0);
	});
});

/** Liquidation-seam driver for the scripted play-through: sell/mortgage all, pay or bust. */
function raiseFunds(state: GameState): GameState {
	let s = state;
	const prompt = s.prompt;
	if (prompt?.kind !== "liquidate") return s;
	const debtorId = prompt.playerId;
	// Scrap every tower on every deed the debtor still owns…
	const built = Object.keys(s.properties)
		.map(Number)
		.filter((i) => (s.properties[i]?.buildings ?? 0) > 0 && s.properties[i]?.ownerId === debtorId);
	for (const i of built) s = sellBuilding(s, i);
	// …then mortgage whatever deeds remain…
	const held = Object.keys(s.properties)
		.map(Number)
		.filter((i) => s.properties[i]?.ownerId === debtorId && s.properties[i]?.mortgaged === false);
	for (const i of held) s = mortgageProperty(s, i);
	const debtor = s.players.find((p) => p.id === debtorId);
	const debt = s.prompt?.kind === "liquidate" ? s.prompt.debt : 0;
	return debt === 0 || (debtor !== undefined && debtor.credits >= debt)
		? payDebt(s)
		: declareBankruptcy(s);
}

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/* ------------------------------- prompt plumbing ------------------------------ */

describe("prompt plumbing", () => {
	test("declinePrompt answers any pending prompt with its decline branch", () => {
		const buy = land(createGame(2), 5, [2, 3]);
		expect(declinePrompt(buy).prompt).toBeNull();
		const build = land(fixture({ props: { 12: [0] } }), 12, [1, 3]);
		expect(declinePrompt(build).prompt).toBeNull();
		const idle = createGame(2);
		expect(declinePrompt(idle)).toBe(idle); // no prompt → untouched instance
	});

	test("economy transitions refuse calls outside their prompt", () => {
		const idle = createGame(2);
		expect(() => purchase(idle)).toThrow(RangeError);
		expect(() => buildUpgrade(idle)).toThrow(RangeError);
		expect(() => payDebt(idle)).toThrow(RangeError);
		expect(() => declareBankruptcy(idle)).toThrow(RangeError);
	});
});
