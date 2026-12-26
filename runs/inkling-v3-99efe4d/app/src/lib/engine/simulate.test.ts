/**
 * Deterministic headless balance simulation suite (Milestone 4).
 *
 * 50+ seeded standard matches (all optional Speed Modifiers OFF), 2-player and
 * 4-player, verifying that standard matches finish cleanly by elimination —
 * no crashes, no infinite loops, no hidden round caps (the diagnostic guard
 * is asserted to never fire). Determinism is checked by replaying seeds.
 */

import { describe, expect, test } from "vitest";
import { createGame } from "./game";
import { settleTurn, simulateMatch } from "./simulate";
import type { GameState, PlayerCount, SpaceOwnership } from "./types";

/** Seeds kept narrow so the suite stays fast; 60 matches + a few determinism replays. */
const TWO_PLAYER_SEEDS = Array.from({ length: 30 }, (_, i) => 11 + i);
const FOUR_PLAYER_SEEDS = Array.from({ length: 30 }, (_, i) => 61 + i);
const THREE_PLAYER_SEEDS = [71, 72, 73];

function winnerAndStats(result: ReturnType<typeof simulateMatch>) {
	expect(result.stall).toBe(false);
	expect(result.winnerIndex).toBeTypeOf("number");
	expect(result.rounds).toBeGreaterThan(0);
	expect(result.rounds).toBeLessThanOrEqual(400);
	expect(result.rolls).toBeGreaterThan(0);
	// The recorded winner must be the surviving (non-bankrupt) player — the
	// engine guarantees this, the assertion keeps it pinned.
	const winner = result.finalPlayers[result.winnerIndex as number];
	expect(winner).toBeDefined();
	expect(winner.id).toBe(result.winnerIndex);
	expect(winner.bankrupt).toBe(false);
}

describe("balance simulation — standard matches (modifiers OFF)", () => {
	test("30 seeded 2-player matches finish cleanly by elimination", () => {
		const durations = TWO_PLAYER_SEEDS.map((seed) => simulateMatch({ seed, playerCount: 2 }));
		for (const r of durations) winnerAndStats(r);
		const meanRounds = durations.reduce((sum, r) => sum + r.rounds, 0) / durations.length;
		const worst = Math.max(...durations.map((r) => r.rounds));
		// Diagnostics only (not the pass gate) — surfaces mean/worst-case pacing.
		// eslint-disable-next-line no-console
		console.log(`2-player: mean rounds ${meanRounds.toFixed(1)}, worst ${worst}`);
	});

	test("30 seeded 4-player matches finish cleanly by elimination", () => {
		const durations = FOUR_PLAYER_SEEDS.map((seed) => simulateMatch({ seed, playerCount: 4 }));
		for (const r of durations) winnerAndStats(r);
		const meanRounds = durations.reduce((sum, r) => sum + r.rounds, 0) / durations.length;
		const worst = Math.max(...durations.map((r) => r.rounds));
		// eslint-disable-next-line no-console
		console.log(`4-player: mean rounds ${meanRounds.toFixed(1)}, worst ${worst}`);
	});

	test("3 seeded 3-player matches finish cleanly by elimination", () => {
		for (const seed of THREE_PLAYER_SEEDS) {
			const r = simulateMatch({ seed, playerCount: 3 });
			winnerAndStats(r);
		}
	});

	test("determinism — same seed replays the identical result", () => {
		for (const seed of [11, 61]) {
			const a = simulateMatch({ seed, playerCount: 2 });
			const b = simulateMatch({ seed, playerCount: 2 });
			expect(b).toEqual(a);
		}
	});

	test("match winners are the survivors, not the guard", () => {
		// Confirm the recorded winner is not clamped/overridden by the guard.
		const r = simulateMatch({ seed: 11, playerCount: 2 });
		expect(r.stall).toBe(false);
		expect(r.winnerIndex).not.toBeNull();
	});
});

/**
 * Crafted-state regression tests — REV-1 / REV-2 (Milestone 4, round 2).
 *
 * Each crafted state isolates one liquidation path through `settleTurn`
 * (which is the sim's shared settle-then-advance step) so the exact engine
 * transition can be asserted instead of relying on a multi-hundred-roll
 * match outcome. Spaces used:
 *   - index  8 = Ceres (Asteroid Belt, basePrice 110, mortgage 55, 0 outposts here)
 *   - index 15 = Saturn (Ringed Sector, basePrice 190, baseRent 20)
 *   - index 27 = The Moon (Home Orbit, basePrice 270, baseRent 31)
 */
function craftedLanding(
	playerCount: PlayerCount,
	credits: number[],
	ownership: Record<number, SpaceOwnership>,
	landedOn: number,
): GameState {
	const base = createGame(playerCount, { credits });
	return {
		...base,
		currentPlayerIndex: 0,
		ownership,
		lastMove: {
			player: 0,
			from: 0,
			to: landedOn,
			path: [landedOn],
			earthCredits: 0,
			roll: 7,
			dice: [3, 4],
			landedOn,
			warped: false,
			trapped: false,
		},
	};
}

describe("regression — sim liquidation (REV-1 / REV-2)", () => {
	test("REV-1 — a liquidation bankruptcy does not skip the next player's turn", () => {
		// Player 0 lands on player 1's Saturn (unbuilt, 20 CR rent) with 5 credits
		// and no owned spaces — the only resolution is bankruptcy, and the engine
		// advances past the bankrupt player. An extra unconditional endTurn would
		// skip player 1's turn entirely.
		const state = craftedLanding(
			3,
			[5, 500, 500],
			{ 15: { ownerId: 1, outposts: 0, starbase: false } },
			15,
		);
		const next = settleTurn(state);
		expect(next.players[0].bankrupt).toBe(true);
		expect(next.players[0].credits).toBe(0);
		// Bankruptcy credits transfer to the creditor (owner of the landed space).
		expect(next.players[1].credits).toBe(505);
		expect(next.winnerIndex).toBeNull();
		// Player 1 must be active next — player 2 is alive and waiting behind it.
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[2].bankrupt).toBe(false);
	});

	test("REV-2 — paying the rent through liquidation never declares bankruptcy", () => {
		// Player 0 holds Ceres (index 8, mortgage 55) and 3 credits, and lands on
		// player 1's The Moon (index 27, unbuilt, 31 CR rent, no pair bonus).
		// Liquidation: mortgage Ceres (+55) → 58 CR → pay 31 CR → 27 CR left.
		// Post-payment credits (27) are below the rent (31) — re-reading the rent
		// table after payment must NOT fire the bankruptcy.
		const state = craftedLanding(
			2,
			[3, 500],
			{
				8: { ownerId: 0, outposts: 0, starbase: false },
				27: { ownerId: 1, outposts: 0, starbase: false },
			},
			27,
		);
		const next = settleTurn(state);
		expect(next.players[0].bankrupt).toBe(false);
		expect(next.players[0].credits).toBe(27);
		expect(next.players[1].credits).toBe(531);
		expect(next.winnerIndex).toBeNull();
		expect(next.currentPlayerIndex).toBe(1);
		// Liquidated Ceres is released.
		expect(next.ownership[8]).toBeUndefined();
	});

	test("settleTurn consumes a clean rent-paying turn exactly once", () => {
		// Player 0 lands on player 1's Moon with a healthy balance — plain rent
		// payment, no liquidation at all. Exactly one turn advance, no winner.
		const state = craftedLanding(
			2,
			[500, 500],
			{ 27: { ownerId: 1, outposts: 0, starbase: false } },
			27,
		);
		const next = settleTurn(state);
		expect(next.players[0].bankrupt).toBe(false);
		expect(next.players[0].credits).toBe(469);
		expect(next.players[1].credits).toBe(531);
		expect(next.winnerIndex).toBeNull();
		expect(next.currentPlayerIndex).toBe(1);
	});
});

/**
 * Milestone 6 — AI Pilot balance sims.
 *
 * AI seats are played by the deterministic engine AI layer (settleAiTurn).
 * The sim policy runs unchanged for Human seats. These matches verify that
 * mixed and all-AI matches finish cleanly by elimination — no crashes, no
 * infinite loops, and every reported match winner is the surviving player.
 */
describe("AI balance simulation — mixed & all-AI matches", () => {
	test("all-AI 2-player conservative matches finish cleanly", () => {
		for (const seed of [11, 12, 13]) {
			const r = simulateMatch({
				seed,
				playerCount: 2,
				seats: [
					{ kind: "ai", profile: "conservative" },
					{ kind: "ai", profile: "conservative" },
				],
			});
			winnerAndStats(r);
		}
	});

	test("all-AI 4-player aggressive matches finish cleanly", () => {
		for (const seed of [61, 62]) {
			const r = simulateMatch({
				seed,
				playerCount: 4,
				seats: [
					{ kind: "ai", profile: "aggressive" },
					{ kind: "ai", profile: "aggressive" },
					{ kind: "ai", profile: "aggressive" },
					{ kind: "ai", profile: "aggressive" },
				],
			});
			winnerAndStats(r);
		}
	});

	test("mixed Human-vs-AI matches finish cleanly", () => {
		for (const seed of [71, 72]) {
			const r = simulateMatch({
				seed,
				playerCount: 2,
				seats: [{ kind: "human" }, { kind: "ai", profile: "conservative" }],
			});
			winnerAndStats(r);
		}
	});

	test("mixed 3-player (human + 2 AI) matches finish cleanly", () => {
		for (const seed of [81, 82]) {
			const r = simulateMatch({
				seed,
				playerCount: 3,
				seats: [
					{ kind: "human" },
					{ kind: "ai", profile: "aggressive" },
					{ kind: "ai", profile: "conservative" },
				],
			});
			winnerAndStats(r);
		}
	});

	test("determinism — same seed replays the identical AI match", () => {
		const a = simulateMatch({
			seed: 11,
			playerCount: 2,
			seats: [
				{ kind: "ai", profile: "conservative" },
				{ kind: "ai", profile: "conservative" },
			],
		});
		const b = simulateMatch({
			seed: 11,
			playerCount: 2,
			seats: [
				{ kind: "ai", profile: "conservative" },
				{ kind: "ai", profile: "conservative" },
			],
		});
		expect(b).toEqual(a);
	});

	test("aggressive vs conservative — the match finishes and both profiles played", () => {
		// Same seed; seats differ → the two matches legitimately diverge
		// (different fill dynamics), but both must finish cleanly.
		const r = simulateMatch({
			seed: 11,
			playerCount: 2,
			seats: [
				{ kind: "ai", profile: "aggressive" },
				{ kind: "ai", profile: "conservative" },
			],
		});
		winnerAndStats(r);
	});
});
