/**
 * Milestone 6 — pure AI decision engine tests (docs/7-milestone-ai-opponents.md §2).
 *
 * Covers every decision branch for both strategy profiles, the profile-divergence
 * acceptance criterion (same state → different actions), the deterministic
 * liquidation ranking, escape-intent flavor, seeded determinism, and the
 * architectural boundary: ai.ts must stay pure TypeScript (zero Svelte/DOM/
 * localStorage imports) — enforced here by a source scan.
 */
import { describe, expect, it } from "vitest";
import {
	AI_PROFILES,
	type AiProfileId,
	decideAiAction,
	describeEscapeIntent,
	HUMAN_SEAT,
	planLiquidation,
} from "./ai";
import aiSource from "./ai.ts?raw";
import auctionSource from "./auction.ts?raw";
import { spaceAt } from "./board";
import { createGame } from "./game";
import { mulberry32 } from "./rng";
import tradingSource from "./trading.ts?raw";
import type { GameState, OwnedTile, Player } from "./types";

const PROFILES: readonly AiProfileId[] = ["conservative", "aggressive"];

function rng(seed: number): () => number {
	return mulberry32(seed);
}

function base(overrides: Partial<GameState> = {}): GameState {
	return { ...createGame(2), ...overrides };
}

/** Patch the active commander (seat 0 by default). */
function withActor(state: GameState, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, ...patch } : player,
		),
	};
}

function own(state: GameState, index: number, outposts: OwnedTile["outposts"] = 0): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[index]: { ownerId: 0, outposts, mortgaged: false },
		},
	};
}

function decide(state: GameState, profile: AiProfileId, seed = 7) {
	return decideAiAction(state, profile, rng(seed));
}

describe("architectural boundary — M7 pure modules stay pure", () => {
	// The engine's M7 surface (auctions + trading) joins ai.ts under the same source
	// scan: relative engine imports only, zero svelte/DOM/timer/localStorage tokens.
	const modules: ReadonlyArray<readonly [string, string]> = [
		["ai.ts", aiSource],
		["auction.ts", auctionSource],
		["trading.ts", tradingSource],
	];
	for (const [name, raw] of modules) {
		it(`${name} imports only relative engine modules (no svelte/DOM/localStorage)`, () => {
			// Strip comments first — the header doc legitimately *mentions* the boundaries
			// it respects; the scan covers executable source only.
			const source = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
			const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1] ?? "");
			expect(imports.length).toBeGreaterThan(0);
			for (const specifier of imports) {
				expect(specifier.startsWith(".")).toBe(true);
			}
			for (const forbidden of ["svelte", "localStorage", "document", "window", "setTimeout"]) {
				expect(source).not.toContain(forbidden);
			}
		});
	}
});

describe("phase-level decisions", () => {
	it("rolls when awaiting-roll and ends turn when awaiting-end", () => {
		expect(decide(base(), "conservative")).toEqual({ kind: "roll" });
		expect(decide(base({ phase: "awaiting-end" }), "aggressive")).toEqual({ kind: "end-turn" });
	});

	it("returns null once the match is frozen", () => {
		expect(decide(base({ winnerId: 0 }), "aggressive")).toBeNull();
	});
});

describe("buy / pass branches", () => {
	// Mercury (01) — inner-rock pair with Venus (02), list price 60.
	const buyPrompt = { kind: "buy", spaceIndex: 1 } as const;

	it("profiles diverge on a thin-margin claim (same state → different actions)", () => {
		const state = withActor(base({ phase: "decision", prompt: buyPrompt }), { credits: 160 });
		expect(decide(state, "conservative")).toEqual({ kind: "pass", spaceIndex: 1 });
		expect(decide(state, "aggressive")).toEqual({ kind: "buy", spaceIndex: 1 });
	});

	it("both profiles claim comfortably", () => {
		const state = withActor(base({ phase: "decision", prompt: buyPrompt }), { credits: 1000 });
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "buy", spaceIndex: 1 });
		}
	});

	it("conservative still claims a pair completion below its reserve", () => {
		const state = withActor(own(base({ phase: "decision", prompt: buyPrompt }), 2), {
			credits: 110,
		});
		expect(decide(state, "conservative")).toEqual({ kind: "buy", spaceIndex: 1 });
	});

	it("never claims what it cannot afford (defensive pass)", () => {
		const state = withActor(base({ phase: "decision", prompt: buyPrompt }), { credits: 30 });
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "pass", spaceIndex: 1 });
		}
	});
});

describe("on-landing upgrade branch", () => {
	const upgradePrompt = { kind: "upgrade", spaceIndex: 1 } as const;

	it("aggressive garrisons on a thin buffer; conservative holds reserves", () => {
		// Mars-class cost = list price 60; buffer 200 > aggressive 100 < conservative 450.
		const state = withActor(own(base({ phase: "decision", prompt: upgradePrompt }), 1), {
			credits: 260,
		});
		expect(decide(state, "aggressive")).toEqual({ kind: "build", spaceIndex: 1 });
		expect(decide(state, "conservative")).toEqual({ kind: "pass", spaceIndex: 1 });
	});

	it("conservative builds with a fat buffer", () => {
		const state = withActor(own(base({ phase: "decision", prompt: upgradePrompt }), 1), {
			credits: 560,
		});
		expect(decide(state, "conservative")).toEqual({ kind: "build", spaceIndex: 1 });
	});
});

describe("card draw branch", () => {
	it("always acknowledges transmissions", () => {
		const state = base({
			phase: "decision",
			prompt: { kind: "draw", deck: "anomaly", cardId: "anomaly-gravity-surge" },
		});
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "resolve-card" });
		}
	});
});

describe("hostile takeover branch", () => {
	const takeover = { kind: "takeover", spaceIndex: 1, price: 120, ownerId: 1 } as const;

	it("profiles diverge: aggressive seizes, conservative refuses non-pair grabs", () => {
		const state = withActor(base({ phase: "decision", prompt: takeover }), { credits: 420 });
		expect(decide(state, "aggressive")).toEqual({ kind: "accept-takeover", spaceIndex: 1 });
		expect(decide(state, "conservative")).toEqual({ kind: "decline-takeover", spaceIndex: 1 });
	});

	it("conservative seizes a pair-completing takeover with a fat reserve", () => {
		const state = withActor(own(base({ phase: "decision", prompt: takeover }), 2), {
			credits: 720,
		});
		expect(decide(state, "conservative")).toEqual({ kind: "accept-takeover", spaceIndex: 1 });
	});

	it("nobody seizes what they cannot afford", () => {
		const state = withActor(base({ phase: "decision", prompt: takeover }), { credits: 100 });
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "decline-takeover", spaceIndex: 1 });
		}
	});
});

describe("liquidation branch & planLiquidation ranking", () => {
	it("pays the debt outright when affordable", () => {
		const state = withActor(
			base({ phase: "decision", prompt: { kind: "liquidation", debt: 100, creditorId: 1 } }),
			{ credits: 150 },
		);
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "pay-debt" });
		}
	});

	it("ranks mortgages non-pair/low-rent first, pair-protected last, then sells lowest tier", () => {
		// Actor 0 holds: Pluto(22) lone kuiper member, Andromeda(03) galaxy, Ceres(08) lone
		// asteroid-belt member, Mercury(01)+Venus(02) inner-rock pair (Venus at 1 outpost),
		// Phobos(06) at 2 outposts.
		let state = base({
			phase: "decision",
			prompt: { kind: "liquidation", debt: 900, creditorId: 1 },
		});
		state = own(state, 22);
		state = own(state, 3);
		state = own(state, 8);
		state = own(state, 1);
		state = own(state, 2, 1);
		state = own(state, 6, 2);
		state = withActor(state, { credits: 10 });

		const plan = planLiquidation(state, rng(3));
		// Mortgages first, ranked by rent loss among unprotected tiles: Ceres (23 CR)
		// < Andromeda (25 CR) < Pluto (63 CR); the pair-protected Mercury ranks last
		// (+10k System-Bonus penalty despite its low 20 CR rent).
		expect(plan.slice(0, 4)).toEqual([
			{ kind: "mortgage", spaceIndex: 8 },
			{ kind: "mortgage", spaceIndex: 3 },
			{ kind: "mortgage", spaceIndex: 22 },
			{ kind: "mortgage", spaceIndex: 1 },
		]);
		// Then upgrades, lowest tier first: Venus (1) before Phobos (2).
		expect(plan.slice(4)).toEqual([
			{ kind: "sell-upgrade", spaceIndex: 2 },
			{ kind: "sell-upgrade", spaceIndex: 6 },
		]);
		// The controller re-plans after each step — the engine actions stay legal.
		expect(decide(state, "conservative")).toEqual(plan[0]);
	});

	it("declares bankruptcy when there is nothing left to liquidate", () => {
		const state = withActor(
			base({ phase: "decision", prompt: { kind: "liquidation", debt: 500, creditorId: null } }),
			{ credits: 0 },
		);
		for (const profile of PROFILES) {
			expect(decide(state, profile)).toEqual({ kind: "declare-bankruptcy" });
		}
	});

	it("planLiquidation is deterministic under a seeded stream", () => {
		let state = base();
		state = own(state, 5);
		state = own(state, 6);
		const first = planLiquidation(state, rng(11));
		const second = planLiquidation(state, rng(11));
		expect(first).toEqual(second);
		expect(first.length).toBe(2);
	});
});

describe("determinism & escape intent", () => {
	it("the same state + seed always produces the same action", () => {
		const state = withActor(
			base({ phase: "decision", prompt: { kind: "liquidation", debt: 900, creditorId: 1 } }),
			{ credits: 0 },
		);
		const withHoldings = own(own(state, 5), 6);
		const action = decide(withHoldings, "aggressive", 99);
		expect(decide(withHoldings, "aggressive", 99)).toEqual(action);
	});

	it("narrates the engine-decided escape priority (flavor only)", () => {
		const trapped = { inBlackHole: true, blackHoleTurns: 0 } as const;
		const withThrusters = withActor(base(), { ...trapped, hand: ["subspace-escape-thrusters"] });
		expect(describeEscapeIntent(withThrusters, "aggressive")).toContain("Escape Thrusters");

		const fuelled = withActor(base(), { ...trapped, credits: 300 });
		expect(describeEscapeIntent(fuelled, "aggressive")).toContain("without hesitation");
		expect(describeEscapeIntent(fuelled, "conservative")).toContain("last resort");

		const holding = withActor(base(), { ...trapped, credits: 10 });
		expect(describeEscapeIntent(holding, "conservative")).toContain("holds at the Event Horizon");

		const final = withActor(base(), { ...trapped, blackHoleTurns: 2, credits: 10 });
		expect(describeEscapeIntent(final, "conservative")).toContain("bank auto-pays");

		const clear = base();
		expect(describeEscapeIntent(clear, "aggressive")).toContain("clear of the Event Horizon");
	});
});

describe("setup copy", () => {
	it("exposes two distinct profiles with labels and blurbs", () => {
		expect(AI_PROFILES).toHaveLength(2);
		expect(AI_PROFILES.map((profile) => profile.id)).toEqual(["conservative", "aggressive"]);
		for (const profile of AI_PROFILES) {
			expect(profile.label.length).toBeGreaterThan(0);
			expect(profile.blurb.length).toBeGreaterThan(10);
		}
		expect(HUMAN_SEAT.controller).toBe("human");
	});
});

// Keep the board-space import honest (used indirectly via prompts above).
expect(spaceAt(1).name).toBe("Mercury");
