/**
 * M7 shared E2E helper — Orbital Auction drain (docs/8-milestone-trading-auctions.md §1).
 *
 * Passing on a buy prompt now routes the sector to an Orbital Auction instead of
 * leaving it unowned. Legacy specs keep their "decline everything, ownership stays
 * empty" semantics by dropping out of every auction until it resolves: an all-drop
 * auction leaves the sector unclaimed, so the post-turn expectations (empty
 * ownership, END TURN phase, no rent prompts) hold exactly as before M7.
 */
import { expect, type Page } from "@playwright/test";

/** Drop out of any open auction until it resolves (all-drop = no sale, silent).
 * Race-safe: the dialog mounts one reactive flush after the transition that opened
 * it, so we poll for it while bailing out the instant the CTA reports the turn
 * resolved without one (upgrade-prompt passes, liquidations, …). */
export async function drainAuction(page: Page): Promise<void> {
	const auction = page.getByTestId("auction-dialog");
	const cta = page.getByTestId("cta");
	await expect
		.poll(
			async () => {
				if (await auction.isVisible().catch(() => false)) {
					return true;
				}
				const text = (await cta.textContent().catch(() => "")) ?? "";
				// Turn resolved without an auction (or none was ever pending).
				if (text.includes("END TURN") || text.includes("ROLL DICE")) {
					return true;
				}
				// A mandatory decision prompt is open instead (claim/upgrade/
				// liquidation/takeover) — the caller owns that dialog; auctions and
				// action prompts are mutually exclusive engine states.
				return page
					.getByTestId("action-dialog")
					.isVisible()
					.catch(() => false);
			},
			{ timeout: 3_000, intervals: [40] },
		)
		.toBe(true);
	if (!(await auction.isVisible().catch(() => false))) {
		return;
	}
	for (let attempt = 0; attempt < 8; attempt += 1) {
		if (!(await auction.isVisible().catch(() => false))) {
			return;
		}
		await page.getByTestId("auction-drop").click();
	}
	throw new Error("orbital auction did not resolve after repeated drops");
}
