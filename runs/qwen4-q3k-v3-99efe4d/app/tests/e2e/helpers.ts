import { expect, type Page } from "@playwright/test";

/**
 * Shared E2E helpers. Every assertion here is a web-first check of settled
 * engine state mirrored onto the DOM — the engine settles synchronously, so
 * no sleeps or timers are used anywhere.
 */

export function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/**
 * Milestone 7: passing on an unclaimed world may have opened an Orbital
 * Auction, which owns the turn until it settles. Resolve it deterministically:
 * a human bidder at the pointer drops out (no bid → the auction shrinks toward
 * an unowned close); an AI bidder acts on its own pacing timer, so wait
 * (web-first, no sleeps) for its bid to rotate the pointer to a human or for
 * the auction to settle. Every bid/drop sequence terminates by construction.
 */
export async function settleAuction(page: Page): Promise<void> {
	const auctionOpen = page.locator('[data-testid="auction-dialog"][data-state="open"]');
	for (let guard = 0; guard < 16; guard++) {
		if ((await auctionOpen.count()) === 0) return;
		const dropBtn = page.getByTestId("auction-drop");
		if ((await dropBtn.count()) > 0) {
			await dropBtn.click();
			continue;
		}
		// AI at the pointer: its decision lands within the pacing window — wait
		// for either outcome (pointer rotated to a human, or auction settled).
		await expect
			.poll(
				() =>
					page.evaluate(
						() =>
							document.querySelector('[data-testid="auction-dialog"][data-state="open"]') ===
								null || document.querySelector('[data-testid="auction-drop"]') !== null,
					),
				{ timeout: 20_000, intervals: [100, 250, 500] },
			)
			.toBe(true);
	}
}

/**
 * Resolves any mandatory dialog a landing may have raised (Buy / Upgrade / Card /
 * Takeover / Auction), then clicks End Turn.
 *
 * Only data-state="open" dialogs are matched: bits-ui's presence layer keeps
 * a resolved dialog mounted through its ~240ms fade-out (data-state="closed"
 * + data-ending-style), which Playwright still counts as visible — matching
 * it here would strict-mode-violate against the End Turn button whenever an
 * exiting dialog coexists with it (defect: dialog-exit-transition-contention).
 */
export async function endTurn(page: Page): Promise<void> {
	const endTurnBtn = page.getByTestId("end-turn");
	const buyOpen = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	const upgradeOpen = page.locator('[data-testid="upgrade-dialog"][data-state="open"]');
	const cardOpen = page.locator('[data-testid="card-dialog"][data-state="open"]');
	const takeoverOpen = page.locator('[data-testid="takeover-dialog"][data-state="open"]');
	const auctionOpen = page.locator('[data-testid="auction-dialog"][data-state="open"]');
	for (let guard = 0; guard < 16; guard++) {
		await expect(
			endTurnBtn.or(buyOpen).or(upgradeOpen).or(cardOpen).or(takeoverOpen).or(auctionOpen),
		).toBeVisible();
		if ((await cardOpen.count()) > 0) {
			await page.getByTestId("card-continue").click();
			continue;
		}
		if ((await buyOpen.count()) > 0) {
			await page.getByTestId("pass").click();
			continue;
		}
		if ((await upgradeOpen.count()) > 0) {
			await page.getByTestId("skip-upgrade").click();
			continue;
		}
		if ((await takeoverOpen.count()) > 0) {
			await page.getByTestId("takeover-decline").click();
			continue;
		}
		if ((await auctionOpen.count()) > 0) {
			await settleAuction(page);
			continue;
		}
		break;
	}
	await endTurnBtn.click();
}

export function token(page: Page, id: number) {
	return page.locator(`[data-player="${id}"]`);
}

export function tile(page: Page, index: number) {
	return page.locator(`[data-tile="${index}"]`);
}

export async function expectCredits(page: Page, id: number, credits: number): Promise<void> {
	await expect(token(page, id)).toHaveAttribute("data-credits", String(credits));
}
