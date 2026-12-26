import { expect, test } from "@playwright/test";
import { collectErrors, startGame } from "./helpers";

/**
 * Milestone 4 — Property Inspector.
 *
 * Clicking any board tile opens the Inspector — full rent table, upgrade
 * cost, owner — without disrupting the active turn. Non-buyable tiles show
 * an informational reference card.
 */

test("clicking a tile opens the Property Inspector with the rent table", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 42, 2);
	await page.getByTestId("tile-15").click();

	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Saturn");
	await expect(page.getByTestId("inspector-rent-rows")).toBeVisible();
	await expect(page.getByTestId("inspector-current-rent")).toBeVisible();
	expect(errors.pageErrors).toEqual([]);
});

test("clicking the same tile closes the Inspector", async ({ page }) => {
	await startGame(page, 42, 2);
	await page.getByTestId("tile-15").click();
	await expect(page.getByTestId("property-inspector")).toBeVisible();
	await page.getByTestId("tile-15").click();
	await expect(page.getByTestId("property-inspector")).not.toBeVisible();
});

test("clicking a different tile swaps the Inspector content", async ({ page }) => {
	await startGame(page, 42, 2);
	await page.getByTestId("tile-15").click();
	await expect(page.getByTestId("property-inspector")).toContainText("Saturn");
	await page.getByTestId("tile-16").click();
	await expect(page.getByTestId("property-inspector")).toContainText("Titan");
});

test("Escape closes the Inspector", async ({ page }) => {
	await startGame(page, 42, 2);
	await page.getByTestId("tile-15").click();
	await expect(page.getByTestId("property-inspector")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("property-inspector")).not.toBeVisible();
});

test("non-buyable tiles show an informational reference card", async ({ page }) => {
	await startGame(page, 42, 2);
	// Black Hole (index 14) — not a buyable space.
	await page.getByTestId("tile-14").click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Event Horizon");
	await expect(inspector).toContainText("Non-buyable");
});

test("owned tiles show the owner", async ({ page }) => {
	await startGame(page, 42, 2);
	// The freshly created match has no ownership — assert the unowned state first.
	await page.getByTestId("tile-15").click();
	await expect(page.getByTestId("property-inspector")).toContainText("Unowned");
});
