import { describe, expect, it } from "vitest";

import { inspectMatch, type MatchReport, playMatch, type SimPolicy } from "./simulate";

/**
 * Automated balance sweep (Milestone 4): a hundred-plus seeded matches,
 * driven headless through the exact transitions the UI calls (roll → answer
 * the offer → end the turn), checking that every match *finishes* — no crash,
 * no stall — and stays inside the fast-match band.
 *
 * The turn ceilings are not arbitrary. A hotseat turn (roll, read the result,
 * take or pass the offer, hand the die over) runs in seconds, and the engine's
 * stalemate rule crowns a winner the moment the 40-round cap wraps into a 41st
 * round — so `41 × seats + 4` rolls is the most any lawful match can spend.
 * A match that needs its circuit breaker is an economy that has stopped
 * resolving, and this sweep fails on the spot rather than logging a stall as
 * "slow but fine".
 *
 * Everything replays bit-identically: dice, card piles and the harness's own
 * coin flips all come from `mulberry32(seed)`, so a failure on one machine is
 * a reproducible failure on every machine.
 */

/** 26 deterministic seeds per sweep — enough spread to catch an unfair board. */
function seeds(count: number, start: number): number[] {
	return Array.from({ length: count }, (_, index) => start + index * 7);
}

function sweep(
	label: string,
	playerCount: 2 | 3 | 4,
	policy: SimPolicy,
	seedList: readonly number[],
): MatchReport[] {
	const reports = seedList.map((seed) => playMatch({ seed, playerCount, policy }));

	const broken = reports.map((report) => inspectMatch(report)).filter((line) => line !== null);
	expect(broken).toEqual([]);

	const lengths = reports.map((report) => report.turns);
	const average = lengths.reduce((total, turns) => total + turns, 0) / lengths.length;
	const byReason = new Map<string, number>();
	for (const report of reports) {
		byReason.set(report.reason, (byReason.get(report.reason) ?? 0) + 1);
	}

	// eslint-disable-next-line no-console
	console.info(
		`[sweep:${label}] ${String(lengths.length)} matches · average ${average.toFixed(1)} turns · ` +
			`max ${String(Math.max(...lengths))} · endings ${JSON.stringify(Object.fromEntries(byReason))}`,
	);

	return reports;
}

/** What every single swept match owes the harness: finished, inside the band. */
function expectResolvable(reports: readonly MatchReport[]): void {
	for (const report of reports) {
		// No crashes and no infinite loops: the engine crowned a winner on its
		// own before the harness's circuit breaker could trip.
		expect(report.finished).toBe(true);
		expect(report.reason).not.toBe("turn-cap");
		// Fast-match band: 40 full rounds plus the wrapping round can never
		// spend more rolls than this per seat. Past it, the economy has stalled.
		expect(report.turns).toBeLessThanOrEqual(41 * report.playerCount + 4);
	}
}

describe("balance sweep: every seeded match finishes on its own", () => {
	it("plays fifty-two 2-player matches to the end", () => {
		expectResolvable(sweep("2p-greedy", 2, "greedy", seeds(26, 1000)));
		expectResolvable(sweep("2p-tourist", 2, "tourist", seeds(26, 2000)));
	});

	it("plays fifty-two 4-player matches to the end", () => {
		expectResolvable(sweep("4p-greedy", 4, "greedy", seeds(26, 3000)));
		expectResolvable(sweep("4p-tourist", 4, "tourist", seeds(26, 4000)));
	});

	it("plays the Fast-Pace Modifiers at every crew size", () => {
		const quickStart = (playerCount: 2 | 3 | 4, policy: SimPolicy, count: number): MatchReport[] =>
			seeds(count, playerCount === 2 ? 5000 : 6000).map((seed) =>
				playMatch({
					seed,
					playerCount,
					policy,
					modifiers: {
						quickStart: true,
						hostileTakeover: true,
						turnLimit: playerCount === 4,
					},
				}),
			);

		expectResolvable(quickStart(2, "greedy", 12));
		expectResolvable(quickStart(3, "greedy", 12));
		// The Turn Limit cap (20 rounds) must drain the board too, not stall in
		// the shorter round budget.
		expectResolvable(
			seeds(12, 7000).map((seed) =>
				playMatch({ seed, playerCount: 4, policy: "tourist", turnCap: 420 }),
			),
		);
	});

	it("replays the same seed with the same match, twice over", () => {
		const once = playMatch({ seed: 4242, playerCount: 4 });
		const twice = playMatch({ seed: 4242, playerCount: 4 });

		expect(twice).toEqual(once);

		const other = playMatch({ seed: 4243, playerCount: 4 });
		// A different seed is a different deal — otherwise the sweep is not
		// actually sampling the board, it is watching one match twenty-six times.
		expect([other.turns, other.winnerId, other.credits.join("/")]).not.toEqual([
			once.turns,
			once.winnerId,
			once.credits.join("/"),
		]);
	});
});
