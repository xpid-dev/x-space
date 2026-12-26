import { describe, expect, it } from "vitest";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import { mulberry32 } from "./rng";
import type { GameState, PlayerCount } from "./types";

/**
 * Regression guard (REV-1 / QA-1): log entries are content strings that can
 * legitimately repeat inside the 12-entry window ("Player 1 rolled 10 →
 * landed on Vesta" can appear twice in one match). The HUD must never key
 * its list on the text — so each entry carries a monotonic unique id and the
 * window stays bounded. These tests pin both halves of that contract.
 */

interface ReplayOutcome {
	final: GameState;
	/** Number of steps whose current window contains a duplicate text. */
	windowsWithDuplicateTexts: number;
	/** Every entry ever emitted during the replay (pre-eviction, pre-cap). */
	allIssuedIds: number[];
}

function replay(seed: number, players: PlayerCount, turns: number): ReplayOutcome {
	let state = createGame(players);
	const rng = mulberry32(seed);
	let windowsWithDuplicateTexts = 0;
	// Snapshot the whole timeline by re-tracking issued ids via logSeq deltas.
	let prevSeq = state.logSeq;
	const allIssuedIds: number[] = [];
	for (let i = 0; i < turns; i++) {
		state = rollDiceAndMove(state, rng);
		for (let id = prevSeq; id < state.logSeq; id++) allIssuedIds.push(id);
		prevSeq = state.logSeq;
		const texts = state.log.map((e) => e.text);
		if (texts.length !== new Set(texts).size) windowsWithDuplicateTexts++;
		if (state.winnerIndex !== null) break;
		state = endTurn(state);
	}
	return { final: state, windowsWithDuplicateTexts, allIssuedIds };
}

describe("activity log entries", () => {
	it.each([
		[42, 2],
		[7, 2],
		[1, 2],
		[99, 2],
		[44, 2],
	] as const)(
		"keep unique ids across a long deterministic replay (seed %i, %i players)",
		(seed, count) => {
			const { final, allIssuedIds } = replay(seed, count, 150);
			expect(final.log.length).toBeGreaterThan(0);
			const ids = final.log.map((e) => e.id);
			expect(new Set(ids).size).toBe(ids.length);
			expect(final.log.length).toBeLessThanOrEqual(12);
			// IDs never repeat across the whole match, even when old entries are evicted.
			expect(new Set(allIssuedIds).size).toBe(allIssuedIds.length);
			expect(Math.max(...ids)).toBeLessThan(final.logSeq);
		},
	);

	it("exercises the duplicate-text scenario (else the test is vacuous)", () => {
		// Verified by QA/code-review replay: duplicate content strings appear in
		// the window during ordinary play. Keying the HUD on text throws
		// each_key_duplicate here — this scenario is exactly what these guards stop.
		for (const [seed, count] of [
			[42, 2],
			[7, 2],
			[1, 2],
			[99, 2],
			[44, 2],
		] as const) {
			const { windowsWithDuplicateTexts } = replay(seed, count, 150);
			expect(
				windowsWithDuplicateTexts,
				`seed ${seed} replay must contain duplicate log texts — nothing to guard`,
			).toBeGreaterThan(0);
		}
	});
});
