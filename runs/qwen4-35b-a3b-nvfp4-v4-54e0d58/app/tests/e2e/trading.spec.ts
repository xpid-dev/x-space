import { expect, type Page, test } from "@playwright/test";
import {
	boot,
	creditsOf,
	pendingTrade,
	seamState,
	setOwnership,
	setSeatController,
	startMatch,
	trackErrors,
} from "./helpers";

/**
 * Milestone 7 Direct Asset Trading E2E: the composer → review → verdict
 * lifecycle for human↔human and human↔AI trades, atomic execution (credits,
 * estates, log line), the composer's legality gates (upgraded worlds lock,
 * mortgaged worlds trade), and mid-dialog reload persistence. Desktop AND
 * mobile. Seat names: Nova (p1), Orion (p2); Mercury(1) 60 cr, Venus(2) 100,
 * Pluto(22) 440.
 */

const compose = (page: Page) => page.locator("[data-testid='trade-compose-dialog']");
const review = (page: Page) => page.locator("[data-testid='trade-dialog']");
const result = (page: Page) => page.locator("[data-testid='trade-result-dialog']");

test.describe("direct asset trading (M7)", () => {
	test("a credit-for-estate trade executes atomically (human → human)", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p1", [{ index: 1 }]); // Nova owns Mercury
		await setOwnership(page, "p2", [{ index: 2 }]); // Orion owns Venus

		await expect(page.getByTestId("trade-button")).toBeVisible();
		await page.getByTestId("trade-button").click();
		const comp = compose(page);
		await expect(comp).toBeVisible();

		await comp.getByTestId("trade-recipient-p2").click();
		await comp.getByTestId("trade-credits-from").fill("200");
		await comp.getByTestId("trade-space-to-2").check(); // Orion's Venus
		await comp.getByTestId("trade-submit").click();

		// The human recipient reviews the pending offer.
		await expect(review(page)).toBeVisible();
		expect(await pendingTrade(page)).toMatchObject({
			fromId: "p1",
			toId: "p2",
			creditsFrom: 200,
			spacesTo: [2],
		});
		await review(page).getByTestId("trade-accept").click();

		// Atomic execution: Venus flips to the buyer, credits move, one log line.
		expect((await seamState(page))?.ownership["2"]?.ownerId).toBe("p1");
		expect((await seamState(page))?.ownership["1"]?.ownerId).toBe("p1"); // untouched
		expect(await creditsOf(page, "p1")).toBe(1300);
		expect(await creditsOf(page, "p2")).toBe(1700);
		await expect(result(page)).toBeHidden();
		await expect(page.getByTestId("hud-log")).toContainText("Trade executed");
		expect(errors).toEqual([]);
	});

	test("declining shows the verdict; withdrawing clears the pending offer", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await page.getByTestId("trade-button").click();
		const comp = compose(page);
		await comp.getByTestId("trade-recipient-p2").click();
		await comp.getByTestId("trade-credits-from").fill("100");
		await comp.getByTestId("trade-submit").click();

		await review(page).getByTestId("trade-decline").click();
		const res = result(page);
		await expect(res).toBeVisible();
		await expect(res.getByTestId("trade-result-text")).toContainText("declined");
		await res.getByTestId("trade-result-close").click();
		await expect(res).toHaveCount(0);
		expect(await pendingTrade(page)).toBeNull();

		// Propose again, then pull it back before the recipient answers.
		await page.getByTestId("trade-button").click();
		await comp.getByTestId("trade-credits-from").fill("50");
		await comp.getByTestId("trade-submit").click();
		await expect(review(page)).toBeVisible();
		await review(page).getByTestId("trade-withdraw").click();
		expect(await pendingTrade(page)).toBeNull();
		await expect(review(page)).toHaveCount(0);
	});

	test("AI recipients evaluate instantly: lopsided declined, fair accepted", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await setSeatController(page, 2, "ai"); // setup screen: Orion becomes the AI pilot
		await startMatch(page, 2);
		await setOwnership(page, "p2", [{ index: 2 }]); // Orion (AI) owns Venus

		// Lopsided: 10 cr for Venus (100) — the conservative AI rejects.
		await page.getByTestId("trade-button").click();
		let comp = compose(page);
		await comp.getByTestId("trade-recipient-p2").click();
		await comp.getByTestId("trade-credits-from").fill("10");
		await comp.getByTestId("trade-space-to-2").check();
		await comp.getByTestId("trade-submit").click();
		const res = result(page);
		await expect(res).toBeVisible();
		await expect(res.getByTestId("trade-result-text")).toContainText("declines");
		await res.getByTestId("trade-result-close").click();
		expect((await seamState(page))?.ownership["2"]?.ownerId).toBe("p2"); // untouched

		// Fair: 120 cr for Venus — accepted, ownership flips at once.
		await page.getByTestId("trade-button").click();
		comp = compose(page);
		await comp.getByTestId("trade-recipient-p2").click();
		await comp.getByTestId("trade-credits-from").fill("120");
		await comp.getByTestId("trade-space-to-2").check();
		await comp.getByTestId("trade-submit").click();
		await expect(res).toBeVisible();
		await expect(res.getByTestId("trade-result-text")).toContainText("accepts");
		expect((await seamState(page))?.ownership["2"]?.ownerId).toBe("p1");
		expect(await creditsOf(page, "p1")).toBe(1380);
		expect(await creditsOf(page, "p2")).toBe(1620);
		expect(errors).toEqual([]);
	});

	test("upgraded worlds lock in the composer; mortgaged worlds trade", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p1", [
			{ index: 1, outposts: 1 }, // upgraded Mercury: locked
			{ index: 22, mortgaged: true }, // mortgaged Pluto: tradable
		]);
		await page.getByTestId("trade-button").click();
		const comp = compose(page);
		await comp.getByTestId("trade-recipient-p2").click();

		await expect(comp.getByTestId("trade-space-from-1")).toBeDisabled();
		await expect(comp.getByTestId("trade-space-from-22")).toBeEnabled();
		await comp.getByTestId("trade-space-from-22").check();
		await comp.getByTestId("trade-submit").click();

		await review(page).getByTestId("trade-accept").click();
		// The mortgage travels with the estate.
		expect((await seamState(page))?.ownership["22"]).toMatchObject({
			ownerId: "p2",
			mortgaged: true,
		});
	});

	test("a pending offer survives a reload (the review re-presents)", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await page.getByTestId("trade-button").click();
		const comp = compose(page);
		await comp.getByTestId("trade-recipient-p2").click();
		await comp.getByTestId("trade-credits-from").fill("75");
		await comp.getByTestId("trade-submit").click();
		await expect(review(page)).toBeVisible();
		const before = await pendingTrade(page);
		expect(before).not.toBeNull();

		await page.reload();
		await page
			.locator("[data-testid='resume-offer']")
			.getByRole("button", { name: "Resume Game" })
			.click();
		await expect(review(page)).toBeVisible();
		expect(await pendingTrade(page)).toEqual(before);
		expect(errors).toEqual([]);
	});
});
