/**
 * Milestone 4 E2E — Property Inspector.
 *
 * Coverage: clicking a tile opens the inspector with the full rent table,
 * upgrade costs and owner — and never disrupts the active turn.
 */
import { expect, test } from "@playwright/test";
import { launchNewMatch, seamState, setOwnership } from "./seam-helper";

test.describe("property inspector", () => {
	test("opens the inspector for an unowned property with rent tiers and price", async ({
		page,
	}) => {
		await launchNewMatch(page, 2);

		const before = await seamState(page);
		await page.getByTestId("tile-5").click();

		const inspector = page.getByTestId("property-inspector");
		await expect(inspector).toBeVisible();
		await expect(inspector).toContainText("Mars");
		await expect(inspector).toContainText("Unowned");
		await expect(inspector).toContainText("Buy price");
		await expect(inspector).toContainText("Base");
		await expect(inspector).toContainText("1 Outpost");
		await expect(inspector).toContainText("Starbase");

		// The turn is untouched by inspection.
		const after = await seamState(page);
		expect(after.turnNumber).toBe(before.turnNumber);
		expect(after.players[0].position).toBe(before.players[0].position);
		expect(after.pendingPurchase).toBeNull();
	});

	test("shows the owner and current rent for an owned property", async ({ page }) => {
		await launchNewMatch(page, 2);
		await setOwnership(page, 5, 0);

		await page.getByTestId("tile-5").click();

		const inspector = page.getByTestId("property-inspector");
		await expect(inspector).toBeVisible();
		await expect(inspector).toContainText("Player 1");
		await expect(inspector).toContainText("Rent");
		await expect(inspector).toContainText("Cr");
	});

	test("shows Earth as the home base with the mission grant", async ({ page }) => {
		await launchNewMatch(page, 2);

		await page.getByTestId("tile-0").click();

		const inspector = page.getByTestId("property-inspector");
		await expect(inspector).toBeVisible();
		await expect(inspector).toContainText("Mission Grant");
		await expect(inspector).toContainText("+200 Cr");
	});

	test("closing the inspector does not affect game state", async ({ page }) => {
		await launchNewMatch(page, 2);

		await page.getByTestId("tile-5").click();
		await expect(page.getByTestId("property-inspector")).toBeVisible();

		await page.getByRole("button", { name: "Close the inspector" }).click();
		await expect(page.getByTestId("property-inspector")).toHaveCount(0);

		const state = await seamState(page);
		expect(state.pendingPurchase).toBeNull();
		expect(state.victory).toBeNull();
	});
});
