import { expect, type Page, test } from "@playwright/test";
import { expectCredits, tile, trackErrors } from "./helpers";

/**
 * Milestone 7 E2E — Orbital Auctions & Direct Asset Trading (desktop + mobile
 * projects run the same spec). Deterministic landings via the `?dice=` /
 * `?setup=` seams; only `[data-state="open"]` dialogs are matched (bits-ui's
 * presence layer keeps exiting dialogs mounted ~240ms — see helpers.ts).
 *
 * Mars = idx 5 (price 100 → opening bid 10). P0 starts at Earth (0) and rolls
 * [2,3] → lands on unclaimed Mars → Pass opens the auction.
 */

interface Setup {
	credits?: number[];
	positions?: number[];
	own?: [number, number][];
}

/**
 * Launches a fresh 2-player match through the `?dice=` / `?setup=` seams. When
 * `aiSeat` is given, that seat is flipped to an AI Pilot (Conservative) before
 * launch — the setup seam carries economy only, so the controller is a UI
 * interaction, exactly as ai.spec.ts drives it.
 */
async function startMatch(
	page: Page,
	dice: string,
	setup: Setup,
	aiSeat?: number,
): Promise<string[]> {
	const errors = trackErrors(page);
	const qs = new URLSearchParams({ dice });
	qs.set("setup", JSON.stringify(setup));
	await page.goto(`/?${qs.toString()}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("count-2").click();
	if (aiSeat !== undefined) {
		await page.getByTestId(`seat-ai-${aiSeat}`).click();
		await page.getByTestId(`profile-${aiSeat}-conservative`).click();
	}
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

const auctionOpen = (page: Page) =>
	page.locator('[data-testid="auction-dialog"][data-state="open"]');
const tradeOpen = (page: Page) => page.locator('[data-testid="trade-dialog"][data-state="open"]');

test("passing on an unclaimed world opens an auction; the last bidder standing wins", async ({
	page,
}) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0] });
	await page.getByTestId("roll").click();

	// Buy prompt → Pass → the auction opens (the passer is eligible too).
	await expect(page.locator('[data-testid="buy-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("pass").click();
	await expect(auctionOpen(page)).toBeVisible();
	await expect(auctionOpen(page)).toContainText(/Orbital Auction — Mars/i);
	await expect(page.getByTestId("auction-high-bid")).toContainText(/No bids yet/i);

	// Bidding starts clockwise after the passer: P1 opens at 10 CR.
	await page.getByTestId("auction-bid").click();
	await expect(page.getByTestId("auction-high-bid")).toContainText(/10 CR/i);

	// P0 drops out → P1 stands alone (with a bid on the table) and wins at 10.
	await page.getByTestId("auction-drop").click();
	await expect(auctionOpen(page)).toHaveCount(0);
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 1, 1490);
	await expectCredits(page, 0, 1500);
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});

test("a custom bid above the increment wins for the custom bidder", async ({ page }) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0] });
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await expect(auctionOpen(page)).toBeVisible();

	// P1 bids a custom 250 CR; P0 cannot cover it and drops.
	await page.getByTestId("auction-custom-input").fill("250");
	await page.getByTestId("auction-custom-bid").click();
	await expect(page.getByTestId("auction-high-bid")).toContainText(/250 CR/i);
	await page.getByTestId("auction-drop").click();

	await expect(auctionOpen(page)).toHaveCount(0);
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 1, 1250);
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});

test("everyone dropping leaves the world unowned", async ({ page }) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0] });
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await expect(auctionOpen(page)).toBeVisible();

	// P1 (first bidder) drops without bidding → eligible shrinks to the passer
	// with zero bids on the table → unowned, not a minBid sale.
	await page.getByTestId("auction-drop").click();
	await expect(auctionOpen(page)).toHaveCount(0);
	await expect(tile(page, 5)).not.toHaveAttribute("data-owner");
	await expectCredits(page, 0, 1500);
	await expectCredits(page, 1, 1500);
	await expect(page.getByTestId("end-turn")).toBeVisible();

	expect(errors).toEqual([]);
});

test("trade offer: a world for credits, accepted by the recipient", async ({ page }) => {
	// P0 owns Mars from the start; offers it to P1 for 100 CR before rolling.
	const errors = await startMatch(page, "2,3", { positions: [0, 0], own: [[0, 5]] });

	await page.getByTestId("trade").click();
	await expect(tradeOpen(page)).toBeVisible();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-offer-5").check(); // offer Mars
	await page.getByTestId("trade-credits-b").fill("100"); // request 100 CR
	await page.getByTestId("trade-send").click();

	// Review mode: the parked offer is summarized; the recipient accepts.
	await expect(tradeOpen(page)).toContainText(/Mars/i);
	await page.getByTestId("trade-accept").click();
	await expect(tradeOpen(page)).toHaveCount(0);

	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 0, 1600); // 1500 + 100
	await expectCredits(page, 1, 1400); // 1500 − 100
	// The turn is free again — the offer blocked roll until resolved.
	await expect(page.getByTestId("roll")).toBeVisible();

	expect(errors).toEqual([]);
});

test("declining a trade offer moves nothing and frees the turn", async ({ page }) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0], own: [[0, 5]] });

	await page.getByTestId("trade").click();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-credits-a").fill("500"); // a lopsided gift ask…
	await page.getByTestId("trade-send").click();
	await page.getByTestId("trade-decline").click();
	await expect(tradeOpen(page)).toHaveCount(0);

	await expect(tile(page, 5)).toHaveAttribute("data-owner", "0");
	await expectCredits(page, 0, 1500);
	await expectCredits(page, 1, 1500);
	await expect(page.getByTestId("roll")).toBeVisible();

	expect(errors).toEqual([]);
});

test("a mid-auction reload resumes the live auction from the save", async ({ page }) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0] });
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await expect(auctionOpen(page)).toBeVisible();
	await page.getByTestId("auction-bid").click(); // P1 leads at 10 CR
	await expect(page.getByTestId("auction-high-bid")).toContainText(/10 CR/i);

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// The auction survived the round trip — same bid, same pointer.
	await expect(auctionOpen(page)).toBeVisible();
	await expect(page.getByTestId("auction-high-bid")).toContainText(/10 CR/i);
	await expect(page.getByTestId("auction-drop")).toBeVisible(); // P0 to act
	// Finish it: P0 drops → P1 wins.
	await page.getByTestId("auction-drop").click();
	await expect(auctionOpen(page)).toHaveCount(0);
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 1, 1490);

	expect(errors).toEqual([]);
});

test("a mid-trade reload resumes the pending offer and accepts cleanly", async ({ page }) => {
	const errors = await startMatch(page, "2,3", { positions: [0, 0], own: [[0, 5]] });

	await page.getByTestId("trade").click();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-offer-5").check();
	await page.getByTestId("trade-credits-b").fill("100");
	await page.getByTestId("trade-send").click();
	await expect(tradeOpen(page)).toContainText(/Mars/i);

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// The offer was parked on the GameState — review mode resumes with it.
	await expect(tradeOpen(page)).toBeVisible();
	await expect(tradeOpen(page)).toContainText(/Mars/i);
	await page.getByTestId("trade-accept").click();
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 0, 1600);
	await expectCredits(page, 1, 1400);

	expect(errors).toEqual([]);
});

// ----- Trade with an AI Pilot (REV-1, M7 round 1) -----
// The Human→AI path (proposeTrade → AiController.actorIsAi → resolveTrade →
// evaluateTrade → locked "AI Pilot is evaluating…" dialog) was only covered by
// Vitest unit tests. These drive it in the browser at desktop AND mobile: a fair
// offer the AI accepts, and a lopsided offer the AI declines. Seat 1 is the AI
// (Conservative); the proposer keeps the human seat 0, so the Trade button stays
// live and the offer is composed by a human before the AI evaluates it.

test("a trade offer to an AI Pilot is evaluated and accepted", async ({ page }) => {
	// P0 owns Mars from the start; offers it to the AI for 50 CR.
	// Conservative values Mars at 100 CR (list) ≥ 50 asked, reserve intact → accept.
	const errors = await startMatch(page, "2,3", { positions: [0, 0], own: [[0, 5]] }, 1);

	await page.getByTestId("trade").click();
	await expect(tradeOpen(page)).toBeVisible();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-offer-5").check(); // offer Mars
	await page.getByTestId("trade-credits-b").fill("50"); // request 50 CR
	await page.getByTestId("trade-send").click();

	// Review mode locks into a spectator view: the AI evaluates, no human
	// Accept/Decline is offered — a human click cannot corrupt the decision.
	await expect(page.getByTestId("dialog-ai-note")).toContainText(/AI Pilot is evaluating/i);
	await expect(page.getByTestId("trade-accept")).toHaveCount(0);
	await expect(page.getByTestId("trade-decline")).toHaveCount(0);

	// The AI accepts on its own pacing: the trade executes atomically.
	await expect(tradeOpen(page)).toHaveCount(0, { timeout: 15_000 });
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "1");
	await expectCredits(page, 0, 1550); // 1500 + 50
	await expectCredits(page, 1, 1450); // 1500 − 50
	// The turn is free again — the offer blocked roll until resolved.
	await expect(page.getByTestId("roll")).toBeVisible();
	await expect(page.getByTestId("activity-log")).toContainText(/Trade sealed/i);

	expect(errors).toEqual([]);
});

test("a lopsided trade offer to an AI Pilot is declined", async ({ page }) => {
	// P0 owns Mars; asks the AI for 500 CR for it — far below its 100 CR value.
	// evaluateTrade: received 100 < given 500 → decline, nothing moves.
	const errors = await startMatch(page, "2,3", { positions: [0, 0], own: [[0, 5]] }, 1);

	await page.getByTestId("trade").click();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-offer-5").check();
	await page.getByTestId("trade-credits-b").fill("500"); // lopsided ask
	await page.getByTestId("trade-send").click();

	await expect(page.getByTestId("dialog-ai-note")).toContainText(/AI Pilot is evaluating/i);

	// The AI declines on its own pacing: no ownership or credits change.
	await expect(tradeOpen(page)).toHaveCount(0, { timeout: 15_000 });
	await expect(tile(page, 5)).toHaveAttribute("data-owner", "0");
	await expectCredits(page, 0, 1500);
	await expectCredits(page, 1, 1500);
	await expect(page.getByTestId("roll")).toBeVisible();
	await expect(page.getByTestId("activity-log")).toContainText(/declines the trade offer/i);

	expect(errors).toEqual([]);
});
