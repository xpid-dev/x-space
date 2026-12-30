/**
 * Milestone 7 — Orbital Auctions & Direct Asset Trading E2E
 * (docs/8-milestone-trading-auctions.md §5).
 *
 * Covers: pass-on-claim → auction with a winning bid (ownership + credits + dispatch
 * log), the all-drop no-sale path, human↔human trade accept/decline through the
 * composer + verdict dialogs, a human→AI Pilot proposal resolved synchronously by
 * the engine evaluator, and mid-auction / mid-trade reload persistence (pending
 * sessions live in the engine state, so resume restores the exact dialog).
 *
 * Determinism: `?seed=20` pins P0's first roll onto Ceres (idx 8, list 140 CR →
 * auction opens at 14 CR). Reduced motion collapses the choreography. Both
 * Playwright projects (desktop + 390×844 mobile touch) run this spec.
 */
import { expect, type Page, test } from "@playwright/test";

const SEED_GROWTH = 20;

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, opts: { seat1Ai?: boolean } = {}): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	if (opts.seat1Ai === true) {
		await page.getByTestId("seat-1-controller-ai").click();
	}
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** Seat credits as rendered on the fleet chip ("1,486 CR" / "OUT"). */
function chipCredits(page: Page, seat: number) {
	return page.getByTestId(`fleet-chip-${seat}`).locator(".chip-cr");
}

/** Roll P0 onto Ceres and open the Orbital Auction via the claim prompt's pass. */
async function openAuctionFromClaim(page: Page): Promise<void> {
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-pass").click(); // ENTER AUCTION
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
}

test("passing on a claim runs the auction; the last bidder standing wins the sector", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await launch(page);

	await openAuctionFromClaim(page);
	await expect(page.getByTestId("dialog-space")).toHaveText("Ceres");
	await expect(page.getByTestId("auction-current-bid")).toContainText("NO BIDS");

	// P0 (landing commander) drops; the gavel passes to P1, who bids the opening 14 CR
	// (10% of the 140 CR list) — one bidder remains, so the hammer falls immediately.
	await page.getByTestId("auction-drop").click();
	await page.getByTestId("auction-bid").click();

	await expect(page.getByTestId("auction-dialog")).toBeHidden();
	// Ceres flies the CASSINI-2 livery; P1 paid exactly the 14 CR bid.
	await expect(page.locator('[data-testid="tile-8"]')).toHaveAttribute("data-owner", "1");
	await expect(chipCredits(page, 1)).toContainText("1,486 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("AUCTION HAMMER");
	// The landing commander's turn resumes at awaiting-end.
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	expect(errors).toEqual([]);
});

test("an all-drop auction leaves the sector unowned and the turn continues", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page);

	await openAuctionFromClaim(page);
	await page.getByTestId("auction-drop").click(); // P0 out
	await page.getByTestId("auction-drop").click(); // P1 out → no sale

	await expect(page.getByTestId("auction-dialog")).toBeHidden();
	await expect(page.locator('[data-testid="tile-8"]')).not.toHaveAttribute("data-owner", /.+/);
	await expect(page.getByTestId("dispatch-log")).toContainText("closes unsold");
	// Credits untouched on both bridges.
	await expect(chipCredits(page, 0)).toContainText("1,500 CR");
	await expect(chipCredits(page, 1)).toContainText("1,500 CR");
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	expect(errors).toEqual([]);
});

test("human↔human trade: composer draft, verdict dialog, atomic accept", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page);

	// Before rolling: open the TRADE commission (human bridge, awaiting-roll).
	await page.getByTestId("trade-button").click();
	await expect(page.getByTestId("trade-composer")).toBeVisible();
	await page.getByTestId("trade-counterparty-1").click();
	await page.getByTestId("composer-from-credits").fill("100");
	await page.getByTestId("composer-submit").click();

	// P1 is a human recipient → the verdict dialog takes the offer.
	await expect(page.getByTestId("trade-dialog")).toBeVisible();
	await expect(page.getByTestId("trade-proposer")).toContainText("VANGUARD-1");
	await expect(page.getByTestId("trade-proposer")).toContainText("CASSINI-2");
	await expect(page.getByTestId("trade-gives-credits")).toContainText("100 CR");
	await expect(page.getByTestId("trade-leg-gets")).toContainText("nothing");

	await page.getByTestId("trade-accept").click();
	await expect(page.getByTestId("trade-dialog")).toBeHidden();
	// Atomic transfer: 100 CR moved, phase still awaiting-roll on P0's bridge.
	await expect(chipCredits(page, 0)).toContainText("1,400 CR");
	await expect(chipCredits(page, 1)).toContainText("1,600 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("TRADE EXECUTED");
	await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	expect(errors).toEqual([]);
});

test("human recipient can decline a trade with no side effects", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page);

	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-counterparty-1").click();
	await page.getByTestId("composer-from-credits").fill("100");
	await page.getByTestId("composer-submit").click();
	await expect(page.getByTestId("trade-dialog")).toBeVisible();

	await page.getByTestId("trade-decline").click();
	await expect(page.getByTestId("trade-dialog")).toBeHidden();
	await expect(chipCredits(page, 0)).toContainText("1,500 CR");
	await expect(chipCredits(page, 1)).toContainText("1,500 CR");
	await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	expect(errors).toEqual([]);
});

test("an AI Pilot recipient evaluates the proposal synchronously — no verdict dialog", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await launch(page, { seat1Ai: true });

	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-counterparty-1").click();
	await page.getByTestId("composer-from-credits").fill("200");
	await page.getByTestId("composer-submit").click();

	// The engine evaluator accepts a straight 200 CR gift inside the same commit:
	// the verdict dialog never opens, credits move, and the log records the exchange.
	await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
	await expect(chipCredits(page, 0)).toContainText("1,300 CR");
	await expect(chipCredits(page, 1)).toContainText("1,700 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("TRADE EXECUTED");
	await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	expect(errors).toEqual([]);
});

test("a mid-auction reload resumes into the exact auction state", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page);

	await openAuctionFromClaim(page);
	// P0 drops once, then the page reloads mid-auction (P1 on the gavel).
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// The pending auction survived: Ceres is still on the block, unowned, P1 acting.
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await expect(page.getByTestId("dialog-space")).toHaveText("Ceres");
	await expect(page.locator('[data-testid="tile-8"]')).not.toHaveAttribute("data-owner", /.+/);
	// Resolving from here works identically (P1 bids → hammer).
	await page.getByTestId("auction-bid").click();
	await expect(page.getByTestId("auction-dialog")).toBeHidden();
	await expect(page.locator('[data-testid="tile-8"]')).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});

test("a mid-trade reload resumes into the exact verdict state", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page);

	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-counterparty-1").click();
	await page.getByTestId("composer-from-credits").fill("100");
	await page.getByTestId("composer-submit").click();
	await expect(page.getByTestId("trade-dialog")).toBeVisible();

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// The pending offer survived the reload — the recipient still reviews it.
	await expect(page.getByTestId("trade-dialog")).toBeVisible();
	await expect(page.getByTestId("trade-gives-credits")).toContainText("100 CR");
	await expect(chipCredits(page, 0)).toContainText("1,500 CR");
	await page.getByTestId("trade-accept").click();
	await expect(page.getByTestId("trade-dialog")).toBeHidden();
	await expect(chipCredits(page, 0)).toContainText("1,400 CR");
	await expect(chipCredits(page, 1)).toContainText("1,600 CR");
	expect(errors).toEqual([]);
});
