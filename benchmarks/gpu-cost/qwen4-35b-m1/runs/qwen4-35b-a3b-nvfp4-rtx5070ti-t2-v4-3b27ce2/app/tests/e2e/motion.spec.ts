import { expect, test } from "@playwright/test";

/**
 * Pacing contract at normal motion: the staged tumble + tile-by-tile flight
 * must actually run (busy beat observable) and settle inside the 3.2s
 * worst-case budget, with the dice locking onto the rolled faces.
 */
test.use({ reducedMotion: "no-preference" });

test("roll choreography runs and settles within the turn budget", async ({ page }) => {
	await page.goto("/?testSeed=11");
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	const board = page.locator("[data-board]");
	await expect(board).toBeVisible();

	const started = Date.now();
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await expect(board).toHaveAttribute("data-resolved-rolls", "1");
	// The choreography beat is genuinely running (not an instant blink).
	await expect(board).toHaveAttribute("data-busy", "true");
	await expect(board).toHaveAttribute("data-busy", "false", { timeout: 4500 });
	const elapsed = Date.now() - started;
	expect(elapsed).toBeLessThanOrEqual(3600);

	// Dice locked onto the rolled faces with the total badge.
	await expect(page.locator("[data-dice]")).not.toHaveAttribute("data-dice", "");
	await expect(page.locator("[data-dice-total]")).toBeVisible();
});
