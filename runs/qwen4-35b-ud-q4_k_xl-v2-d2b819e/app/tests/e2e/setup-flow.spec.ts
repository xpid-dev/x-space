import { expect, test } from "@playwright/test";
import { expectCredits, openSetup, trackErrors } from "./helpers";

test("setup screen drives a new match: crew size, roster, ships on Earth", async ({ page }) => {
	const errors = trackErrors(page);

	await openSetup(page, false);

	// Roster preview follows the crew selection.
	await expect(page.getByRole("listitem")).toHaveCount(2);
	await page.getByRole("radio", { name: /4\s*4\s*players/i }).click();
	await expect(page.getByRole("listitem")).toHaveCount(4);
	await page.getByRole("radio", { name: /3\s*3\s*players/i }).click();
	await expect(page.getByRole("listitem")).toHaveCount(3);

	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();

	// Three ships docked on Earth, each with starting credits.
	await expect(page.locator('[data-space="0"] [data-player]')).toHaveCount(3);
	await expectCredits(page, 0, "1,500");
	await expectCredits(page, 1, "1,500");
	await expectCredits(page, 2, "1,500");

	// New game returns to setup (no path skips it).
	await page.locator('[data-action="new-game"]').click();
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveCount(0);

	expect(errors).toEqual([]);
});
