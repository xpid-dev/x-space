/**
 * Milestone 3 card E2E: the draw presentation, effect application through
 * the real roll path, keepable Escape Thrusters, and card-debt routing —
 * against the built preview with deterministic staged decks.
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	dropAuctionToUnclaimed,
	endTurn,
	getDialog,
	getState,
	injectDice,
	setCredits,
	setDeck,
	setTrapped,
	startMatch,
} from "./support";

test.describe("cards", () => {
	test("a Cosmic Anomaly draw presents the card, then the jump settles", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await setDeck(page, "cosmicAnomaly", ["hyperjump"]);

		await injectDice(page, 2, 2); // 0 → 4, the card space
		await page.getByTestId("roll-button").click();
		expect(await getDialog(page)).toBe("card");
		await expect(page.getByTestId("card-dialog")).toBeVisible();
		await expect(page.getByTestId("card-dialog-title")).toContainText("Hyperjump");
		await expect(page.getByTestId("card-dialog")).toContainText("Cosmic Anomaly");

		await page.getByTestId("card-continue-button").click();

		// The jump settles on The Moon — an unclaimed property, so the landing
		// resolves like any dice landing: a Buy/Pass prompt (then pass).
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await expect(page.getByTestId("buy-dialog-title")).toContainText("The Moon");
		await page.getByTestId("pass-button").click();

		// M7: the pass opened an Orbital Auction on The Moon — every bidder
		// drops, so it goes unclaimed and the landing settles clean.
		await dropAuctionToUnclaimed(page);

		// Settled on The Moon — no Earth grant, no chain draw.
		await expect(page.getByTestId("token-0")).toHaveAttribute("data-position", "27");
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1500);
		expect(state?.decks.cosmicAnomaly.discardPile).toContain("hyperjump");
		await expect(page.getByTestId("end-turn-button")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Gravity Surge traps the ship and the HUD offers the escape routes", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await setDeck(page, "cosmicAnomaly", ["gravitySurge"]);

		await injectDice(page, 2, 2);
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("card-dialog-title")).toContainText("Gravity Surge");
		await page.getByTestId("card-continue-button").click();

		await expect(page.getByTestId("token-0")).toHaveAttribute("data-position", "14");
		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "true");
		await expect(page.getByTestId("hud-trapped-0")).toBeVisible();
		await expect(page.getByTestId("pay-fuel-button")).toContainText("100");
		await endTurn(page);
		expect(errors).toEqual([]);
	});

	test("Escape Thrusters are kept, badge the HUD, and burn for a free escape", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await setDeck(page, "subspaceTransmission", ["escapeThrusters"]);

		await injectDice(page, 6, 5); // 0 → 11, the Subspace space
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("card-dialog-title")).toContainText("Escape Thrusters");
		await expect(page.getByTestId("card-keepable")).toBeVisible();
		await page.getByTestId("card-continue-button").click();

		// The card rides with the pilot: a HUD badge appears, the discard stays empty.
		await expect(page.getByTestId("hud-thrusters-0")).toBeVisible();
		const held = await getState(page);
		expect(held?.players[0].heldCards).toEqual(["escapeThrusters"]);
		expect(held?.decks.subspaceTransmission.discardPile).toEqual([]);

		// Trap the pilot: the fuel button becomes a free thruster burn.
		await setTrapped(page, 0, true);
		await expect(page.getByTestId("pay-fuel-button")).toContainText("Thrusters");
		await page.getByTestId("pay-fuel-button").click();

		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "false");
		await expect(page.getByTestId("hud-thrusters-0")).toHaveCount(0);
		const freed = await getState(page);
		expect(freed?.players[0].credits).toBe(1500); // no fuel spent
		expect(freed?.decks.subspaceTransmission.discardPile).toContain("escapeThrusters");
		expect(errors).toEqual([]);
	});

	test("an unpayable card cost routes through liquidation to victory", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await setDeck(page, "cosmicAnomaly", ["quasarBeam"]);
		await setCredits(page, 0, 50);

		await injectDice(page, 2, 2);
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("card-dialog-title")).toContainText("Quasar Beam");
		await page.getByTestId("card-continue-button").click();

		// The card presentation closes, then the debt dialog takes over.
		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await expect(page.getByTestId("liquidation-owed")).toContainText("200");
		await page.getByTestId("bankrupt-button").click();

		await expect(page.getByTestId("victory-modal")).toBeVisible();
		await expect(page.getByTestId("victory-name")).toContainText("Orion");
		expect(errors).toEqual([]);
	});
});
