import { describe, expect, it } from "vitest";
import dialogSource from "./AuctionDialog.svelte?raw";

/**
 * REV-3 regression pin (Milestone 7 round 1 code review): the auction dialog
 * must DERIVE its bid floor and quick increment from the engine's exported
 * rules (auctionOpeningBid / AUCTION_INCREMENT from $lib/engine/auction),
 * never re-implement them locally. The old duplication (`Math.max(10,
 * Math.floor(price * 0.1))` and a literal +10) diverged by construction: if
 * an engine constant ever changed, the Bid button stayed enabled for amounts
 * the engine rejects, and auction.svelte.ts bid() swallowed the rejection —
 * an enabled-but-dead control with no user feedback.
 *
 * This is the view↔engine boundary check for the auction rule set (the engine
 * itself is pinned pure by ai.test.ts; this pins the consumer side).
 */

const source = dialogSource;
/** Strip comments first: docblocks legitimately discuss the forbidden literals. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("AuctionDialog derives its bid rules from the engine", () => {
	it("imports the opening-bid rule and the increment from $lib/engine/auction", () => {
		expect(code).toMatch(
			/import\s*\{[^}]*\bauctionOpeningBid\b[^}]*\}\s*from\s*"\$lib\/engine\/auction"/,
		);
		expect(code).toMatch(
			/import\s*\{[^}]*\bAUCTION_INCREMENT\b[^}]*\}\s*from\s*"\$lib\/engine\/auction"/,
		);
	});

	it("never re-implements the opening-bid formula or the increment locally", () => {
		for (const forbidden of ["Math.max(10", "* 0.1", "+ 10", "+10"]) {
			expect(
				code.includes(forbidden),
				`AuctionDialog.svelte must not re-implement the engine rule (found "${forbidden}")`,
			).toBe(false);
		}
	});
});
