import { expect, type Page, test } from "@playwright/test";
import { endTurn, tile, trackErrors } from "./helpers";

/**
 * Property Inspector E2E (Milestone 4): tiles open a read-only survey (full
 * rent table, upgrade cost, mortgage value, owner), dismissible via the close
 * button, Escape, or an outside click; keyboard activation works; the panel
 * never disrupts the active turn.
 */

const inspectorOpen = (page: Page) => page.locator('[data-testid="inspector"][data-state="open"]');

async function launch(page: Page): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("clicking an unclaimed planet opens the full survey", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	// Tile 1 = Mercury: 60 CR, base rent 4 → tiers 4/20/60/100/160.
	await tile(page, 1).click();
	const open = inspectorOpen(page);
	await expect(open).toBeVisible();
	await expect(open).toContainText("Mercury");
	await expect(open).toContainText("Planet / Moon");
	await expect(open).toContainText("Unclaimed");
	await expect(open).toContainText("60 CR");

	const rentTable = open.locator('[data-testid="inspector-rent-table"]');
	await expect(rentTable).toBeVisible();
	await expect(rentTable.locator(".inspector-rent-row")).toHaveCount(5);
	await expect(rentTable).toContainText("Bare land");
	await expect(rentTable).toContainText("Starbase");
	await expect(rentTable).toContainText("4 CR");
	await expect(rentTable).toContainText("160 CR");

	// Upgrade + mortgage economics are half the price.
	await expect(open).toContainText("Outpost cost");
	await expect(open).toContainText("30 CR");
	await expect(open).toContainText("Mortgage");

	// Close button dismisses.
	await page.getByTestId("inspector-close").click();
	await expect(open).toBeHidden();
	expect(errors).toEqual([]);
});

test("Escape and outside clicks dismiss the inspector", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	await tile(page, 2).click();
	await expect(inspectorOpen(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(inspectorOpen(page)).toBeHidden();

	await tile(page, 2).click();
	await expect(inspectorOpen(page)).toBeVisible();
	// The scrim covers the viewport; clicking it closes the panel.
	await page.mouse.click(8, 8);
	await expect(inspectorOpen(page)).toBeHidden();
	expect(errors).toEqual([]);
});

test("keyboard: Enter on a focused tile opens the inspector", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	await tile(page, 5).focus();
	await page.keyboard.press("Enter");
	await expect(inspectorOpen(page)).toBeVisible();
	await expect(inspectorOpen(page)).toContainText("Mars");
	expect(errors).toEqual([]);
});

test("owned property shows owner, tier, and current rent", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto(`/?dice=2,3&setup=${encodeURIComponent(JSON.stringify({ own: [[0, 1]] }))}`);
	await launch(page);

	await tile(page, 1).click();
	const open = inspectorOpen(page);
	await expect(open).toBeVisible();
	await expect(open).toContainText("Player 1");
	await expect(open).toContainText("No upgrades");
	await expect(open).toContainText("Current rent");
	// Bare land, no System Bonus (Mercury's pair is unowned): 4 CR.
	await expect(open.locator(".inspector-rent-now")).toContainText("4 CR");
	expect(errors).toEqual([]);
});

test("corner and card spaces explain themselves", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	await tile(page, 0).click();
	await expect(inspectorOpen(page)).toContainText("Mission Grant");
	await page.keyboard.press("Escape");
	await expect(inspectorOpen(page)).toBeHidden();

	await tile(page, 4).click();
	await expect(inspectorOpen(page)).toContainText("Cosmic Anomaly");
	expect(errors).toEqual([]);
});

test("the inspector never disrupts the active turn", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	// Survey a tile mid-turn, close it, then roll normally.
	await tile(page, 9).click();
	await expect(inspectorOpen(page)).toBeVisible();
	await page.getByTestId("inspector-close").click();
	await expect(inspectorOpen(page)).toBeHidden();

	await page.getByTestId("roll").click();
	await expect(page.getByTestId("dice-sum")).not.toHaveText("—");
	// 2+3=5 → Mars → Buy dialog resolves cleanly afterwards.
	await expect(page.locator('[data-testid="buy-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("pass").click();
	await endTurn(page);
	expect(errors).toEqual([]);
});

test("Sector Pressure surfaces from round 10", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto(`/?dice=2,3&setup=${encodeURIComponent(JSON.stringify({ round: 12 }))}`);
	await launch(page);

	// Round 12 → 1.25^3 ≈ ×1.95 on the HUD badge…
	await expect(page.getByTestId("pressure")).toContainText("Sector ×1.95");
	// …and in the inspector of any owned-or-unowned planet.
	await tile(page, 1).click();
	await expect(page.getByTestId("inspector-pressure")).toContainText("×1.95");
	expect(errors).toEqual([]);
});
