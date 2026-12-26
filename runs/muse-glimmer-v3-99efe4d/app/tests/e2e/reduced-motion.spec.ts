import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

test("reduced motion settles a roll instantly with no errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	// 1+6 = Wormhole Alpha (7), warping to 21 with no landing offer,
	// so the settled state is directly observable.
	await page.goto("/?dice=1,6");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "2", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	// With reduced motion the ship jumps to the settled space and the
	// controls re-enable without waiting for a step animation.
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "21", {
		timeout: 5000,
	});
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeEnabled();
	await expect(errors).toEqual([]);
});
