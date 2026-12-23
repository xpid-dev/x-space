/**
 * Milestone 7 E2E — Orbital Auctions. Passing on an unclaimed Planet/Galaxy no
 * longer leaves the space idle: the gavel rises. These specs drive a two-Human
 * match (fully deterministic — no AI beats, no RNG) through the bid/drop beats,
 * the final-call win, the unclaimed path, and mid-auction reload persistence.
 * Both the desktop and mobile projects run every test.
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	dropAuctionToUnclaimed,
	getAuction,
	getState,
	roll,
	startMatch,
	waitForSaveSlot,
} from "./support";

/** 1+4 pips from Earth lands seat 0 on Mars (index 5), an unowned planet. */
async function openMarsAuction(page: import("@playwright/test").Page): Promise<number> {
	await startMatch(page, 2);
	await roll(page, 0, 1, 4, "5");
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass-button").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	return (await getAuction(page))?.startBid ?? 0;
}

test.describe("Orbital Auctions (M7)", () => {
	test("a pass on an unowned planet raises the gavel with a funded roster", async ({ page }) => {
		const errors = collectErrors(page);
		const startBid = await openMarsAuction(page);

		// The auction opens where the ship landed: no bids yet, a positive
		// opening bid, both funded pilots on the roster, and the passer (seat 0)
		// at the gavel first.
		await expect(page.getByTestId("auction-current-bid")).toHaveText("—");
		const auction = await getAuction(page);
		expect(auction).toMatchObject({ index: 5, currentBid: 0, turnPlayerId: 0 });
		expect(auction?.activeBidders).toEqual([0, 1]);
		expect(startBid).toBeGreaterThan(0);

		// Every bidder's balance is on the board, so nobody overbids in the dark.
		await expect(page.getByTestId("auction-credits-0")).toBeVisible();
		await expect(page.getByTestId("auction-credits-1")).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("a bid raises the standing bid and passes the gavel to the next seat", async ({ page }) => {
		const errors = collectErrors(page);
		const startBid = await openMarsAuction(page);

		// Seat 0 opens at the minimum bid; the gavel rotates to seat 1.
		await page.getByTestId("auction-bid-min").click();
		const afterOpen = await getAuction(page);
		expect(afterOpen?.currentBid).toBe(startBid);
		expect(afterOpen?.turnPlayerId).toBe(1);
		expect(afterOpen?.activeBidders).toEqual([0, 1]);
		await expect(page.getByTestId("auction-current-bid")).toContainText(
			startBid.toLocaleString("en-US"),
		);

		expect(errors).toEqual([]);
	});

	test("the last bidder standing wins at the final call", async ({ page }) => {
		const errors = collectErrors(page);
		const startBid = await openMarsAuction(page);

		// Seat 0 opens, seat 1 drops (final call falls back to seat 0), and seat 0
		// takes the final call — bidding the minimum and winning outright.
		await page.getByTestId("auction-bid-min").click(); // P0 opens at startBid
		await page.getByTestId("auction-drop").click(); // P1 drops → P0 final call
		await expect(page.getByTestId("auction-dialog")).toBeVisible(); // gavel still raised
		await page.getByTestId("auction-bid-min").click(); // P0 wins at startBid + 10

		// The gavel falls: seat 0 owns Mars, the dialog is gone, and only the
		// winning bid ever left the balance (bids themselves are free).
		await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "0");
		const state = await getState(page);
		expect(state?.owners[5]).toBe(0);
		expect(state?.players[0].credits).toBe(1500 - (startBid + 10));
		expect(state?.players[1].credits).toBe(1500); // the dropping pilot paid nothing

		expect(errors).toEqual([]);
	});

	test("every bidder dropping leaves the planet unclaimed", async ({ page }) => {
		const errors = collectErrors(page);
		await openMarsAuction(page);

		// Seat 0 drops → seat 1's final call → seat 1 drops too → unclaimed.
		await dropAuctionToUnclaimed(page);

		await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "");
		const state = await getState(page);
		expect(state?.auction).toBeNull();
		expect(state?.players[0].credits).toBe(1500); // nobody paid
		expect(state?.players[1].credits).toBe(1500);

		expect(errors).toEqual([]);
	});

	test("an open auction survives a mid-auction reload", async ({ page }) => {
		const errors = collectErrors(page);
		const startBid = await openMarsAuction(page);

		// Raise the gavel, then bid once so the restored auction is not pristine.
		await page.getByTestId("auction-bid-min").click();
		await waitForSaveSlot(page, "auction");

		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await page.getByTestId("resume-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// The gavel is exactly where it was left: same space, same standing bid,
		// same actor, and the dialog is still up for the next bidder.
		const auction = await getAuction(page);
		expect(auction).toMatchObject({ index: 5, currentBid: startBid, turnPlayerId: 1 });
		await expect(page.getByTestId("auction-dialog")).toBeVisible();
		await expect(page.getByTestId("auction-current-bid")).toContainText(
			startBid.toLocaleString("en-US"),
		);

		expect(errors).toEqual([]);
	});
});
