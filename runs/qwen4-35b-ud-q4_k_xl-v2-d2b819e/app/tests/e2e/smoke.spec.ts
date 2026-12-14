import { expect, test } from "@playwright/test";
import { openSetup, trackErrors } from "./helpers";

test("app opens on the Setup screen with zero console or page errors", async ({ page }) => {
	const errors = trackErrors(page);

	await openSetup(page, false);

	// Setup is the first screen: crew selection is present, the board is not.
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
	await expect(page.getByRole("radio")).toHaveCount(3);
	await expect(page.getByRole("button", { name: /launch mission/i })).toBeEnabled();
	await expect(page.locator("[data-board]")).toHaveCount(0);

	expect(errors).toEqual([]);
});
