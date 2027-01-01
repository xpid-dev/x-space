import { expect, test } from "@playwright/test";

// No reducedMotion override: the dice tumble + tile-by-tile flight must run
// and still settle on the warp destination well within the 5s assertion cap.
test("animated roll settles on the wormhole destination", async ({ page }) => {
	await page.goto("/?dice=3,4");
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await page.getByRole("button", { name: /roll dice/i }).click();
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "21", {
		timeout: 5000,
	});
});
