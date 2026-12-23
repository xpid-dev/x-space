/**
 * Property Inspector E2E (M4): every tile opens a read-only sector scan —
 * full rent table, upgrade ladder, owner, mortgage — without disrupting the
 * active turn. Runs at both viewports (click + touch).
 */
import { expect, test } from "@playwright/test";
import { collectErrors, getDialog, getState, roll, setOwner, startMatch } from "./support";

test("clicking a tile opens the inspector without disrupting the turn", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);

	// The Moon (27): 700₡, rent ladder 70 / 280 / 700 / 1400, outpost 350₡.
	await page.locator('[data-tile-index="27"]').click();
	const inspector = page.getByTestId("tile-inspector");
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("The Moon");
	await expect(page.getByTestId("inspector-unclaimed")).toBeVisible();
	await expect(page.getByTestId("inspector-rent-0")).toContainText("70₡");
	await expect(page.getByTestId("inspector-rent-1")).toContainText("280₡");
	await expect(page.getByTestId("inspector-rent-2")).toContainText("700₡");
	await expect(page.getByTestId("inspector-rent-3")).toContainText("1400₡");
	await expect(page.getByTestId("inspector-build")).toContainText("350₡");

	// The turn is untouched: no dialog owns it, the roll button is still live.
	expect(await getDialog(page)).toBeNull();
	await expect(page.getByTestId("roll-button")).toBeVisible();
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	// Re-clicking the same tile closes it; Escape closes the next one.
	await page.locator('[data-tile-index="27"]').click();
	await expect(inspector).toHaveCount(0);
	await page.locator('[data-tile-index="5"]').click();
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Mars");
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("the inspector shows owner, upgrades, and mortgage state", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);

	// Jupiter (12) held by Orion with 2 Outposts: tier-2 rent 300₡, next
	// Outpost 3/3 for 150₡ (Jupiter is 300₡; no Jovian pair yet → no ×2).
	await setOwner(page, 12, 1, 2, false);
	await page.locator('[data-tile-index="12"]').click();
	await expect(page.getByTestId("inspector-owner")).toContainText("Orion");
	await expect(page.getByTestId("inspector-rent-2")).toContainText("300₡");
	await expect(page.getByTestId("inspector-current-rent")).toContainText("300₡");
	await expect(page.getByTestId("inspector-build")).toContainText("Next: Outpost 3/3");
	await page.keyboard.press("Escape");

	// Mortgaged: no rent, flagged unmistakably.
	await setOwner(page, 12, 1, 0, true);
	await page.locator('[data-tile-index="12"]').click();
	await expect(page.getByTestId("inspector-mortgaged")).toBeVisible();
	await expect(page.getByTestId("inspector-current-rent")).toContainText("Mortgaged");
	await page.keyboard.press("Escape");

	// Galaxies show their owned-count curve (25 / 50 / 100 / 200).
	await setOwner(page, 3, 0, 0, false);
	await page.locator('[data-tile-index="3"]').click();
	await expect(page.getByTestId("inspector-rent-0")).toContainText("25₡");
	await expect(page.getByTestId("inspector-rent-3")).toContainText("200₡");
	await page.keyboard.press("Escape");

	// Special spaces get their own briefing copy.
	await page.locator('[data-tile-index="14"]').click();
	await expect(page.getByTestId("inspector-name")).toHaveText("Black Hole");
	await expect(page.getByTestId("tile-inspector")).toContainText("Event Horizon");
	await page.keyboard.press("Escape");
	expect(errors).toEqual([]);
});

test("rolling closes the inspector and the turn proceeds normally", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);

	await page.locator('[data-tile-index="27"]').click();
	await expect(page.getByTestId("tile-inspector")).toBeVisible();

	// The roll works with the inspector open — and closes it as the turn moves.
	await roll(page, 0, 1, 2, "3");
	await expect(page.getByTestId("tile-inspector")).toHaveCount(0);
	await expect(page.getByTestId("buy-dialog")).toBeVisible();

	await page.getByTestId("buy-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeVisible();
	const state = await getState(page);
	expect(state?.owners[3]).toBe(0);
	expect(errors).toEqual([]);
});
