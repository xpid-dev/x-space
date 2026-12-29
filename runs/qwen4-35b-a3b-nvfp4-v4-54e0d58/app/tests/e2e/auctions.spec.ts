import { expect, test } from "@playwright/test";
import {
	auctionDialog,
	boot,
	creditsOf,
	queueDice,
	rollSettled,
	seamState,
	setCredits,
	setPosition,
	setSeatController,
	startMatch,
	trackErrors,
} from "./helpers";

/**
 * Milestone 7 Orbital Auction E2E: the passBuy trigger path through the UI,
 * human bid/drop rotation with credit bounds, the AI driver on its own
 * cursor, and mid-auction reload persistence. Runs at desktop AND mobile.
 *
 * Board facts: Venus(2) 100 cr → opening bid 10; Mars(5) 140 cr → opening
 * bid 14 (a floor above the 10 cr minimum — pins the engine-derived bid math).
 * Start credits: 1500. Seat names: Nova (p1), Orion (p2).
 */

test.describe("orbital auctions (M7)", () => {
	test("pass → bid rotation → the winner pays their bid", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // Earth → Venus (100 cr, opening bid 10)

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();

		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		expect((await seamState(page))?.auction).toMatchObject({
			spaceIndex: 2,
			order: ["p2", "p1"], // the passer rotates LAST
			cursor: 0,
			currentBid: 0,
		});

		// p2 (cursor) bids 30 through the custom amount input.
		await auc.getByTestId("auction-amount").fill("30");
		await auc.getByTestId("auction-bid").click();
		expect((await seamState(page))?.auction).toMatchObject({
			currentBid: 30,
			highBidderId: "p2",
			cursor: 1,
		});
		await expect(auc.getByTestId("auction-feed")).toContainText("30");

		// p1 (cursor, the passer) drops → p2 wins at 30.
		await auc.getByTestId("auction-drop").click();
		await expect(auc).toHaveCount(0);
		expect((await seamState(page))?.auction).toBeNull();
		expect((await seamState(page))?.ownership["2"]).toMatchObject({ ownerId: "p2" });
		expect(await creditsOf(page, "p2")).toBe(1470);
		expect(await creditsOf(page, "p1")).toBe(1500);
		await expect(page.getByTestId("hud-log")).toContainText("Orion won Venus at auction for 30 cr");
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("an AI seat drives its own auction cursor", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await setSeatController(page, 2, "ai");
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // Earth → Venus; p1 passes → cursor on AI p2

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		// The human side waits while the AI pilot deliberates...
		await expect(auc.getByTestId("auction-ai-waiting")).toBeVisible();
		// ...then bids the floor (conservative Venus willingness = the 10 cr floor).
		await expect
			.poll(async () => (await seamState(page))?.auction?.currentBid ?? 0, {
				timeout: 10_000,
			})
			.toBe(10);
		// The cursor rotates back to the human passer: controls return.
		await expect(auc.getByTestId("auction-ai-waiting")).toBeHidden();
		await expect(auc.getByTestId("auction-drop")).toBeVisible();
		// The human drops → the AI wins at 10.
		await auc.getByTestId("auction-drop").click();
		await expect(auc).toHaveCount(0);
		expect((await seamState(page))?.ownership["2"]).toMatchObject({ ownerId: "p2" });
		expect(await creditsOf(page, "p2")).toBe(1490);
		expect(errors).toEqual([]);
	});

	test("bids are credit-bounded: the Bid button disables past credits", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await setCredits(page, "p2", 25); // below a 30 cr bid, above the 10 cr floor
		await queueDice(page, [[1, 1]]);

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();

		await auc.getByTestId("auction-amount").fill("30");
		await expect(auc.getByTestId("auction-bid")).toBeDisabled();
		await auc.getByTestId("auction-amount").fill("20");
		await expect(auc.getByTestId("auction-bid")).toBeEnabled();
		await auc.getByTestId("auction-bid").click();
		expect((await seamState(page))?.auction?.currentBid).toBe(20);
		expect(await creditsOf(page, "p2")).toBe(25); // the bid is not yet paid
	});

	test("an open auction survives a reload through the resume flow", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		await auc.getByTestId("auction-amount").fill("30");
		await auc.getByTestId("auction-bid").click();
		const before = (await seamState(page))?.auction;
		expect(before).not.toBeNull();

		await page.reload();
		await page
			.locator("[data-testid='resume-offer']")
			.getByRole("button", { name: "Resume Game" })
			.click();
		await expect(auctionDialog(page)).toBeVisible();
		expect((await seamState(page))?.auction).toEqual(before);
		expect(errors).toEqual([]);
	});

	test("the bid floor and increment derive from the space price (Mars: opening 14)", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[2, 3]]); // Earth → Mars (140 cr, opening bid 14)

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		// The quick bid rides the engine's floor — 14, not the 10 cr minimum.
		await expect(auc.getByTestId("auction-amount")).toHaveAttribute("min", "14");
		await expect(auc.getByTestId("auction-bid")).toContainText("14");
		// The bump button steps by the engine increment: 14 → 24.
		await auc.getByTestId("auction-bump").click();
		await expect(auc.getByTestId("auction-amount")).toHaveValue("24");
		await expect(auc.getByTestId("auction-bid")).toContainText("24");
		// The engine accepts exactly this floor: a bid at 14 stands.
		await auc.getByTestId("auction-amount").fill("14");
		await auc.getByTestId("auction-bid").click();
		expect((await seamState(page))?.auction?.currentBid).toBe(14);
		expect(errors).toEqual([]);
	});

	test("a fresh match never inherits the previous match's bid feed", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // Earth → Venus

		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		// Match 1: p2 bids 30, p1 drops → p2 wins Venus at 30 (feed rows exist).
		await auc.getByTestId("auction-amount").fill("30");
		await auc.getByTestId("auction-bid").click();
		await expect(auc.getByTestId("auction-feed")).toContainText("30");
		await auc.getByTestId("auction-drop").click();
		await expect(auc).toHaveCount(0);
		expect((await seamState(page))?.ownership["2"]).toMatchObject({ ownerId: "p2" });

		// New match via the HUD footer (quit → setup → start again).
		await page.getByRole("button", { name: "New Match" }).click();
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);
		await rollSettled(page);
		await page.getByRole("button", { name: "Pass" }).click();
		const auc2 = auctionDialog(page);
		await expect(auc2).toBeVisible();
		// The reopened auction on the SAME space shows no inherited bid rows.
		await expect(auc2.getByTestId("auction-feed")).toHaveCount(0);
		expect((await seamState(page))?.auction).toMatchObject({
			spaceIndex: 2,
			currentBid: 0,
		});
		// A fresh bid is the first (and only) row.
		await auc2.getByTestId("auction-amount").fill("20");
		await auc2.getByTestId("auction-bid").click();
		await expect(auc2.getByTestId("auction-feed")).toContainText("20");
		await expect(auc2.getByTestId("auction-feed")).not.toContainText("30");
		await auc2.getByTestId("auction-drop").click(); // p2 wins at 20
		await expect(auc2).toHaveCount(0);
		expect((await seamState(page))?.ownership["2"]).toMatchObject({ ownerId: "p2" });
		expect(await creditsOf(page, "p2")).toBe(1480);
		expect(errors).toEqual([]);
	});
});
