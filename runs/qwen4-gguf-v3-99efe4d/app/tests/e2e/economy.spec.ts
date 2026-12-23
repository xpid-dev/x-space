/**
 * Milestone 2 economy E2E: landing prompts, automatic rent, on-landing
 * upgrades, liquidation → bankruptcy → victory, and the activity log.
 *
 * Board facts used here (frozen data, src/lib/engine/board.ts):
 *   0 Earth · 3 Andromeda (galaxy, 200₡) · 5 Mars (140₡, rent 14/56/140/280)
 *   6 Phobos · 10 Whirlpool (galaxy) · 14 Black Hole · 27 The Moon
 *
 * All staging goes through the test seam (injectDice/setCredits/setPosition);
 * every wait is a web-first assertion on settled state — no sleeps.
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	dropAuctionToUnclaimed,
	endTurn,
	roll,
	setCredits,
	setPosition,
	startMatch,
} from "./support";

test.describe("economy", () => {
	test("buy prompt, ownership indicator, log entry, and automatic rent", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		// P0 lands on unowned Mars → the buy prompt appears with the price.
		await roll(page, 0, 1, 4, "5");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await expect(page.getByTestId("buy-price")).toContainText("140");

		await page.getByTestId("buy-button").click();

		// Settled: ownership marker on the tile, credits debited, dialog gone,
		// turn ready to end, and the log recorded both the roll and the purchase.
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "0");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,360");
		await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
		await expect(page.getByTestId("end-turn-button")).toBeVisible();
		await expect(page.getByTestId("activity-log")).toBeVisible();
		await expect(page.getByTestId("log-entry-0")).toContainText("rolled 1 + 4");
		await expect(page.getByTestId("log-entry-1")).toContainText("bought Mars");

		// P1 lands on the same planet: rent is automatic — no prompt, straight
		// transfer (14 base, no pair bonus since P0 owns only Mars).
		await endTurn(page);
		await roll(page, 1, 2, 3, "5");
		await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
		await expect(page.getByTestId("hud-credits-1")).toContainText("1,486");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,374");
		await expect(page.getByTestId("hud-message")).toContainText("rent");

		expect(errors).toEqual([]);
	});

	test("Pass declines the purchase and leaves the planet unowned", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 1, 4, "5");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await page.getByTestId("pass-button").click();

		// M7: the pass routes to the Orbital Auction (the gavel rises)…
		await expect(page.getByTestId("auction-dialog")).toBeVisible();
		// …and with every bidder dropping, Mars goes unclaimed.
		await dropAuctionToUnclaimed(page);

		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,500");
		await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
		await expect(page.getByTestId("end-turn-button")).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("galaxies cost a flat 200 credits", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 1, 2, "3");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await expect(page.getByTestId("buy-dialog-title")).toContainText("Andromeda");
		await expect(page.getByTestId("buy-price")).toContainText("200");

		await page.getByTestId("buy-button").click();
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,300");
		await expect(page.locator('[data-tile-index="3"]')).toHaveAttribute("data-owner", "0");

		expect(errors).toEqual([]);
	});

	test("on-landing upgrade raises the rent tier", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		// P0 buys Mars.
		await roll(page, 0, 1, 4, "5");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await page.getByTestId("buy-button").click();
		await endTurn(page);

		// P1 passes on Venus so the ring stays clean.
		await roll(page, 1, 1, 1, "2");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await page.getByTestId("pass-button").click();
		await endTurn(page);

		// Stage P0 two spaces behind Mars and roll onto their own planet:
		// the upgrade prompt appears with the correct outpost price.
		await setPosition(page, 0, 3);
		await roll(page, 0, 1, 1, "5");
		await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
		await expect(page.getByTestId("upgrade-outpost-cost")).toContainText("70");
		await page.getByTestId("build-outpost-button").click();

		// Settled: the tile shows one Outpost pip and the cost was debited.
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-upgrades", "1");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,290");
		await expect(page.getByTestId("upgrade-dialog")).toHaveCount(0);

		// P1 lands on the upgraded Mars: rent scales to the tier-2 value (56).
		await endTurn(page);
		await roll(page, 1, 1, 2, "5");
		await expect(page.getByTestId("hud-credits-1")).toContainText("1,444");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,346");

		expect(errors).toEqual([]);
	});

	test("unpayable rent forces liquidation; bankruptcy ends the game", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 1, 4, "5");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await page.getByTestId("buy-button").click();
		await endTurn(page);

		// Stage P1 just short of the 14₡ rent.
		await setCredits(page, 1, 5);
		await roll(page, 1, 2, 3, "5");

		// The liquidation prompt names the creditor and the debt.
		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await expect(page.getByTestId("liquidation-owed")).toContainText("14");
		await expect(page.getByTestId("liquidation-assets")).toContainText("No assets");

		await page.getByTestId("bankrupt-button").click();

		// Victory modal, elimination reflected in the HUD, token off the board.
		await expect(page.getByTestId("victory-modal")).toBeVisible();
		await expect(page.getByTestId("victory-name")).toContainText("Nova");
		await expect(page.getByTestId("hud-player-1")).toHaveAttribute("data-eliminated", "true");
		await expect(page.getByTestId("hud-out-1")).toBeVisible();
		await expect(page.getByTestId("token-1")).toHaveCount(0);

		// The victory modal starts a fresh match.
		await page.getByTestId("new-game-button").click();
		await expect(page.getByTestId("crew-2")).toBeVisible();
		await expect(page.getByTestId("board")).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	test("short-credit fuel debt routes through liquidation too", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		// P0 strolls, P1 skips the card space, P0 falls into the black hole.
		await roll(page, 0, 4, 6, "10");
		await endTurn(page);
		await roll(page, 1, 2, 2, "4");
		await endTurn(page);
		await roll(page, 0, 2, 2, "14");
		await endTurn(page);
		// P1 sits on the card space (4); [1,1] carries them to Phobos (6).
		await roll(page, 1, 1, 1, "6");
		await endTurn(page);

		// P0 is trapped with only 50₡ — the 100₡ fuel debt cannot be paid.
		await setCredits(page, 0, 50);
		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();
		await page.getByTestId("pay-fuel-button").click();

		// The same liquidation model covers fuel: the bank is the creditor.
		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await expect(page.getByTestId("liquidation-owed")).toContainText("100");
		await expect(page.getByTestId("liquidation-assets")).toContainText("No assets");

		await page.getByTestId("bankrupt-button").click();

		// With P0 gone, P1 (Orion) is the sole survivor.
		await expect(page.getByTestId("victory-modal")).toBeVisible();
		await expect(page.getByTestId("victory-name")).toContainText("Orion");

		expect(errors).toEqual([]);
	});
});
