import { expect, test } from "@playwright/test";
import { collectErrors } from "./support";

test("app opens on the Setup screen without console or page errors", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();

	// The Setup screen is the app's first screen: crew choice + launch control.
	await expect(page.getByRole("heading", { name: "Space Monopoly" })).toBeVisible();
	await expect(page.getByTestId("crew-2")).toBeVisible();
	await expect(page.getByTestId("crew-3")).toBeVisible();
	await expect(page.getByTestId("crew-4")).toBeVisible();
	await expect(page.getByTestId("launch-button")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);

	// Launching transitions to the board.
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("roll-button")).toBeVisible();

	expect(errors).toEqual([]);
});
