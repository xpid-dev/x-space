import { expect, test } from "@playwright/test";
import {
	openSetup,
	roll,
	setBuildings,
	setOwner,
	snapshotSeam,
	startGameSeam,
	trackErrors,
} from "./helpers";

/**
 * Milestone 4 — Property Inspector E2E: clicking any tile opens a clear,
 * read-only dossier (rent table, upgrade costs, owner) that never disrupts
 * the active turn.
 */
test("clicking an owned planet opens the inspector with rent table, upgrades, and owner", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Stage ownership: Nova holds the full Inner Rock pair with 2 Outposts on
	// Mercury — the System Bonus doubles the ladder, as the UI must show.
	await setOwner(page, 1, 0);
	await setOwner(page, 2, 0);
	await setBuildings(page, 1, 2);
	const before = await snapshotSeam(page);

	await page.locator('[data-space="1"]').click();

	const inspector = page.locator('[data-dialog="inspector"]');
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Mercury");
	await expect(inspector).toContainText("Inner Rock");
	await expect(inspector).toContainText("Nova");
	await expect(inspector).toContainText("Rent table");
	await expect(inspector).toContainText("System Bonus ×2");
	await expect(inspector).toContainText("2 Outposts");
	await expect(inspector).toContainText("current");
	await expect(inspector).toContainText("100 CR"); // Outpost cost
	await expect(inspector).toContainText("500 CR"); // Starbase cost
	await expect(inspector).toContainText("Next build here");

	// Close via the header button — the dossier unmounts.
	await page.locator('[data-action="inspector-close"]').click();
	await expect(inspector).toHaveCount(0);

	// The turn is untouched: identical state, still the roll phase.
	const after = await snapshotSeam(page);
	expect(after).toEqual(before);
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();

	expect(errors).toEqual([]);
});

test("Esc and outside-click dismiss the inspector; corner tiles show their mechanic", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Earth (GO corner): the dossier explains the Mission Grant.
	await page.locator('[data-space="0"]').click();
	const inspector = page.locator('[data-dialog="inspector"]');
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Earth");
	await expect(inspector).toContainText("Mission Grant");
	await expect(inspector).toContainText("+200 CR");

	// Esc dismisses.
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);

	// Outside-click dismisses too.
	await page.locator('[data-space="14"]').click(); // Black Hole
	await expect(inspector).toContainText("Black Hole");
	await expect(inspector).toContainText("Event Horizon");
	await page.mouse.click(10, 10);
	await expect(inspector).toHaveCount(0);

	// Keyboard access: a tile is a real button, so Tab+Enter opens it too.
	await page.locator('[data-space="3"]').focus();
	await page.keyboard.press("Enter");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Andromeda");
	await expect(inspector).toContainText("Warp Gate");

	expect(errors).toEqual([]);
});

test("the inspector works mid-decision without disturbing the pending prompt", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Open a Buy prompt, then inspect a different tile from the board.
	await roll(page, 1, 1);
	await expect(page.locator('[data-dialog="buy"]')).toBeVisible();

	// The decision dialog is modal — its overlay swallows board clicks, so the
	// prompt stays latched and the turn state is preserved.
	await page.locator('[data-action="buy"]').click();
	await expect(page.locator('[data-dialog="buy"]')).toHaveCount(0);

	// Now inspect an unclaimed tile: the dossier shows the list price.
	await page.locator('[data-space="5"]').click(); // Mars
	const inspector = page.locator('[data-dialog="inspector"]');
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Mars");
	await expect(inspector).toContainText("Unclaimed");
	await expect(inspector).toContainText("140 CR");
	await page.locator('[data-action="inspector-done"]').click();
	await expect(inspector).toHaveCount(0);

	// Turn can still end cleanly.
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator("[data-hud]")).toContainText("Vega");

	expect(errors).toEqual([]);
});
