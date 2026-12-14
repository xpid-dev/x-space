/**
 * Space Monopoly — deterministic balance simulation suite.
 *
 * 60 seeded standard matches (30 two-player + 30 four-player, all optional
 * Speed Modifiers OFF) run through the real engine via the shared simulation
 * helper. The match statistics (median turns/rounds) are printed so tuning
 * regressions are visible in the test output.
 */
import { describe, expect, it } from "vitest";
import { playMatch, type SimResult, summarize } from "./simulation";

describe("balance simulation — standard matches (modifiers OFF)", () => {
	const seeds2 = Array.from({ length: 30 }, (_, i) => 1000 + i);
	const seeds4 = Array.from({ length: 30 }, (_, i) => 5000 + i);

	it("30 seeded 2-player matches complete by elimination without caps", {
		timeout: 120_000,
	}, () => {
		const results: SimResult[] = [];
		for (const seed of seeds2) {
			const r = playMatch(seed, 2);
			expect(r.finished, `2-player seed ${seed} stalled at turn ${r.turns}`).toBe(true);
			expect(r.reason).toBe("last-standing");
			results.push(r);
		}
		const summary = summarize(results);
		// eslint-disable-next-line no-console
		console.log("2P —", JSON.stringify(summary));
	});

	it("30 seeded 4-player matches complete by elimination without caps", {
		timeout: 180_000,
	}, () => {
		const results: SimResult[] = [];
		for (const seed of seeds4) {
			const r = playMatch(seed, 4);
			expect(r.finished, `4-player seed ${seed} stalled at turn ${r.turns}`).toBe(true);
			expect(r.reason).toBe("last-standing");
			results.push(r);
		}
		const summary = summarize(results);
		// eslint-disable-next-line no-console
		console.log("4P —", JSON.stringify(summary));
	});
});
