import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { playMatchSeed, playMatchWithSeats, type SeatPolicy, solventCount } from "./match-driver";

/**
 * Deterministic headless balance simulation (docs/5-milestone-polish.md §4,
 * docs/7-milestone-ai-opponents.md §5).
 *
 * The simulation loop itself lives in engine/match-driver.ts — the single
 * canonical driver the soak suite (soak.test.ts) shares. This suite pins the
 * STANDARD-rule balance: all optional Speed Modifiers OFF, every seat driven
 * through engine/ai.ts `chooseAiAction` with a seeded mulberry32 PRNG feeding
 * deck shuffles, dice, card draws AND AI tie-breaks, so every match replays
 * state-for-state.
 *
 * Profile × seat mapping:
 * - The pinned 2p/4p suites run all-Human seats, which resolve to the
 *   conservative baseline: the extracted M4/M5 greedy bot VERBATIM (reserves
 *   100/150/250/200, BOARD-order liquidation, pre-roll redemption). A parity
 *   harness proved the chooseAiAction loop replays all 100 pinned seeds
 *   state-for-state before this refactor landed.
 * - "Human vs AI" runs seat 1 as the human proxy (conservative baseline —
 *   headless sims have no human hand, so the conservative policy stands in)
 *   against an Aggressive AI pilot.
 * - "All-AI" runs every seat as an AI pilot, alternating profiles.
 *
 * Convergence relies on Deep Orbit Pressure (escalation.ts): after round 10
 * every rent scales +25%/round (cap ×6), so the Mission Grant income can
 * never out-run rent forever. The engine itself still has no round cap.
 *
 * What the suite proves:
 * - 50 seeded 2p + 50 seeded 4p all-Human matches finish by ELIMINATION
 *   (winnerId set, exactly one solvent player) — no crashes, no infinite
 *   loops (the driver's turn budget guards), and no hidden round cap.
 * - 25 seeded Human-vs-AI (2p) and 25 seeded All-AI (4p) matches converge
 *   the same way with mixed pilot policies.
 * - Turn counts land in a range consistent with a fast human match.
 * - Rent/price curves stay proportional across the whole board.
 */

/** Test-side assertion helper: elimination wins leave exactly one solvent crew. */
function assertFinishedByElimination(state: ReturnType<typeof playMatchSeed>, seed: number): void {
	expect(state.winnerId, `seed ${seed}`).not.toBeNull();
	expect(state.endReason, `seed ${seed}`).toBe("elimination");
	expect(solventCount(state), `seed ${seed}`).toBe(1);
}

function turnStats(turns: readonly number[]): { median: number; max: number } {
	const sorted = [...turns].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	const median =
		sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
	return { median, max: sorted[sorted.length - 1] };
}

describe("balance simulation — standard matches (all Speed Modifiers OFF)", () => {
	it("50 seeded 2-player matches finish by elimination without crashes", () => {
		const turns: number[] = [];
		for (let seed = 1; seed <= 50; seed += 1) {
			const state = playMatchSeed(seed * 7919, 2);
			assertFinishedByElimination(state, seed * 7919);
			turns.push(state.turnCount);
		}
		const { median, max } = turnStats(turns);
		// Fast-match target: a hotseat 2p match should stay well clear of
		// grinding territory (10–20 minutes of human play). Observed range
		// across the 50 seeds with M7 auctions live: median 60, max 150 —
		// thresholds carry headroom.
		expect(median, "median 2p turns").toBeLessThanOrEqual(100);
		expect(max, "max 2p turns").toBeLessThanOrEqual(200);
		// No fixed cutoff: results must vary, proving there is no hidden cap.
		expect(new Set(turns).size).toBeGreaterThan(20);
	});

	it("50 seeded 4-player matches finish by elimination without crashes", () => {
		const turns: number[] = [];
		for (let seed = 1; seed <= 50; seed += 1) {
			const state = playMatchSeed(seed * 104729, 4);
			assertFinishedByElimination(state, seed * 104729);
			turns.push(state.turnCount);
		}
		const { median, max } = turnStats(turns);
		// Observed range across the 50 seeds with M7 auctions live: median
		// 132, max 244.
		expect(median, "median 4p turns").toBeLessThanOrEqual(200);
		expect(max, "max 4p turns").toBeLessThanOrEqual(400);
		expect(new Set(turns).size).toBeGreaterThan(20);
	});

	it("is deterministic: the same seed replays identically", () => {
		const a = playMatchSeed(424242, 4);
		const b = playMatchSeed(424242, 4);
		expect(b).toEqual(a);
	});

	it("Human vs AI (2p): conservative proxy vs Aggressive AI converges", () => {
		const turns: number[] = [];
		const seats: readonly SeatPolicy[] = [
			{ controller: "human", aiProfile: "conservative" },
			{ controller: "ai", aiProfile: "aggressive" },
		];
		for (let seed = 1; seed <= 25; seed += 1) {
			const state = playMatchWithSeats(seed * 15485863, seats);
			assertFinishedByElimination(state, seed * 15485863);
			turns.push(state.turnCount);
		}
		const { median, max } = turnStats(turns);
		// Observed across the 25 seeds with M7 auctions live: median 64,
		// max 127 — thresholds carry headroom while still catching deadlock
		// regressions.
		expect(median, "median mixed 2p turns").toBeLessThanOrEqual(100);
		expect(max, "max mixed 2p turns").toBeLessThanOrEqual(180);
		expect(new Set(turns).size).toBeGreaterThan(10);
	});

	it("All-AI (4p): alternating profiles converge without deadlocks", () => {
		const turns: number[] = [];
		const seats: readonly SeatPolicy[] = [
			{ controller: "ai", aiProfile: "conservative" },
			{ controller: "ai", aiProfile: "aggressive" },
			{ controller: "ai", aiProfile: "conservative" },
			{ controller: "ai", aiProfile: "aggressive" },
		];
		for (let seed = 1; seed <= 25; seed += 1) {
			const state = playMatchWithSeats(seed * 32452843, seats);
			assertFinishedByElimination(state, seed * 32452843);
			turns.push(state.turnCount);
		}
		const { median, max } = turnStats(turns);
		// Observed across the 25 seeds with M7 auctions live: median 128,
		// max 169.
		expect(median, "median all-AI 4p turns").toBeLessThanOrEqual(180);
		expect(max, "max all-AI 4p turns").toBeLessThanOrEqual(320);
		expect(new Set(turns).size).toBeGreaterThan(10);
	});

	it("keeps rent curves proportional to prices across the board", () => {
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			const [base, one, two, three, starbase] = space.rentTiers;
			expect(base, space.name).toBeGreaterThanOrEqual(5);
			// Base rent tracks ~10% of price (documented M2 curve).
			expect(base / space.price, space.name).toBeCloseTo(0.1, 1);
			// Tiers climb strictly: outposts then starbase.
			expect(one, space.name).toBeGreaterThan(base);
			expect(two, space.name).toBeGreaterThan(one);
			expect(three, space.name).toBeGreaterThan(two);
			expect(starbase, space.name).toBeGreaterThan(three);
			// A starbase on a full pair is lethal: rent reaches the purchase price.
			expect(starbase, space.name).toBeGreaterThanOrEqual(space.price);
		}
		// Galaxy rents scale with the fleet and stay affordable-ish.
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
	});
});
